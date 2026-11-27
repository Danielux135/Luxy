import { createHash, randomUUID, type Hash } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import {
  FILE_CHUNK,
  FILE_LIMIT,
  FILE_LIMIT_LABEL,
  FILE_WINDOW,
  fileChunk,
  readFileChunk,
  readFileMessage,
  safeFileName,
  validFileFrame,
  type FileDirection,
  type FileFrame,
  type FileMessage,
  type FileProgress,
} from '../../shared/remote-file-wire.js';

interface FileOptions {
  directory: string;
  allowed(direction: FileDirection): boolean;
  pick(): Promise<string | null>;
  accept(name: string, bytes: number): Promise<boolean>;
  send(raw: FileFrame): void;
  status(progress: FileProgress): void;
}
interface Transfer {
  id: string;
  direction: FileDirection;
  phase: 'request' | 'picking' | 'offer' | 'confirm' | 'data' | 'end';
  name: string;
  size: number;
  bytes: number;
  acknowledged: number;
  fd?: number;
  temp?: string;
  hash: Hash;
}

export class RemoteFileEndpoint {
  private transfer: Transfer | null = null;
  private closed = false;
  private idle: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: FileOptions) {}

  private begin(id: string, direction: FileDirection, phase: Transfer['phase']): Transfer {
    const t: Transfer = {
      id,
      direction,
      phase,
      name: '',
      size: 0,
      bytes: 0,
      acknowledged: 0,
      hash: createHash('sha256'),
    };
    this.transfer = t;
    this.arm(t);
    return t;
  }
  private arm(t: Transfer): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      if (this.transfer === t) this.cancel('Ha caducado la transferencia.');
    }, 120_000);
    this.idle.unref?.();
  }
  private live(t: Transfer): boolean {
    return !this.closed && this.transfer === t && this.options.allowed(t.direction);
  }
  private notice(message: string, t = this.transfer): void {
    this.options.status({
      message,
      busy: this.transfer !== null,
      bytes: t?.bytes ?? 0,
      size: t?.size ?? 0,
    });
  }
  private send(message: FileMessage): void {
    this.options.send(JSON.stringify(message));
  }

  activeId(): string | null {
    return this.transfer?.id ?? null;
  }
  canOffer(): boolean {
    return !this.closed && !this.transfer && this.options.allowed('send');
  }
  offer(): void {
    if (!this.canOffer()) return;
    void this.select(this.begin(randomUUID(), 'send', 'picking'));
  }
  request(): void {
    if (this.closed || this.transfer || !this.options.allowed('receive')) return;
    const t = this.begin(randomUUID(), 'receive', 'request');
    try {
      this.notice('Esperando que el otro equipo elija un archivo…');
      this.send({ type: 'request', id: t.id });
    } catch {
      this.cancel();
    }
  }
  private async select(t: Transfer): Promise<void> {
    try {
      this.notice('Esperando la selección local del archivo…');
      const path = await this.options.pick();
      if (!this.live(t)) return;
      if (!path) {
        this.cancel('Selección cancelada.');
        return;
      }
      t.name = basename(path).normalize('NFC');
      if (!safeFileName(t.name) || !lstatSync(path).isFile()) throw new Error();
      t.fd = openSync(path, 'r');
      const stat = fstatSync(t.fd);
      if (!stat.isFile() || stat.size > FILE_LIMIT) {
        this.cancel(
          'El archivo excede el máximo de ' + FILE_LIMIT_LABEL + ' o no es un archivo normal.',
        );
        return;
      }
      t.size = stat.size;
      t.phase = 'offer';
      this.arm(t);
      this.notice('Esperando que el otro equipo acepte ' + t.name + '…');
      this.send({ type: 'offer', id: t.id, name: t.name, size: t.size });
    } catch {
      if (this.transfer === t) this.cancel('No se pudo preparar el archivo.');
    }
  }

  frame(raw: unknown): void {
    if (this.closed) return;
    try {
      if (!validFileFrame(raw)) {
        this.cancel('Trama de archivo inválida.');
        return;
      }
      if (typeof raw !== 'string') {
        const chunk = readFileChunk(raw);
        const t = this.transfer;
        if (!chunk || !t || chunk.id !== t.id) return;
        if (
          !this.live(t) ||
          t.direction !== 'receive' ||
          t.phase !== 'data' ||
          t.fd === undefined ||
          chunk.offset !== t.bytes ||
          t.bytes + chunk.bytes.length > t.size
        ) {
          this.cancel('Tamaño o secuencia de archivo inválidos.');
          return;
        }
        this.arm(t);
        let written = 0;
        while (written < chunk.bytes.length) {
          const n = writeSync(t.fd, chunk.bytes, written, chunk.bytes.length - written);
          if (!n) throw new Error();
          written += n;
        }
        t.hash.update(chunk.bytes);
        t.bytes += written;
        this.notice('Recibiendo ' + t.name);
        this.send({ type: 'ack', id: t.id, offset: t.bytes });
        return;
      }
      const msg = readFileMessage(raw);
      if (!msg) {
        this.cancel('Mensaje de archivo inválido.');
        return;
      }
      let t = this.transfer;
      if (msg.type === 'request' && !t && this.options.allowed('send')) {
        void this.select(this.begin(msg.id, 'send', 'picking'));
        return;
      }
      if (msg.type === 'offer' && !t && this.options.allowed('receive'))
        t = this.begin(msg.id, 'receive', 'request');
      if (!t || msg.id !== t.id) {
        if (msg.type === 'request' || msg.type === 'offer')
          this.send({ type: 'cancel', id: msg.id });
        return;
      }
      if (msg.type === 'cancel') {
        this.release('Transferencia cancelada por el otro equipo.');
        return;
      }
      if (!this.live(t)) {
        this.cancel();
        return;
      }
      this.arm(t);
      switch (msg.type) {
        case 'offer':
          if (t.direction !== 'receive' || t.phase !== 'request') break;
          t.phase = 'confirm';
          t.name = msg.name;
          t.size = msg.size;
          void this.confirm(t);
          return;
        case 'accept':
          if (t.direction !== 'send' || t.phase !== 'offer') break;
          t.phase = 'data';
          this.pump(t);
          return;
        case 'ack':
          if (
            t.direction !== 'send' ||
            t.phase !== 'data' ||
            msg.offset <= t.acknowledged ||
            msg.offset > t.bytes
          )
            break;
          t.acknowledged = msg.offset;
          this.pump(t);
          return;
        case 'end':
          if (
            t.direction !== 'receive' ||
            t.phase !== 'data' ||
            t.fd === undefined ||
            !t.temp ||
            t.bytes !== t.size ||
            t.hash.digest('hex') !== msg.sha256
          )
            break;
          closeSync(t.fd);
          delete t.fd;
          // Windows aplica las protecciones de Attachment Manager al abrir el archivo recibido.
          if (process.platform === 'win32')
            writeFileSync(t.temp + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n');
          if (!this.live(t)) {
            this.cancel();
            return;
          }
          linkSync(t.temp, join(this.options.directory, t.name));
          this.release('Guardado en Descargas de Luxy: ' + t.name);
          this.send({ type: 'saved', id: t.id });
          return;
        case 'saved':
          if (t.direction !== 'send' || t.phase !== 'end') break;
          this.release('El otro equipo ha verificado y guardado ' + t.name + '.');
          return;
      }
      this.cancel('La transferencia no superó la comprobación de integridad o de estado.');
    } catch {
      this.cancel(
        'No se pudo transferir el archivo. Comprueba el espacio y si ya existe otro con ese nombre.',
      );
    }
  }

  private async confirm(t: Transfer): Promise<void> {
    try {
      this.notice('Pendiente de aceptación local: ' + t.name);
      const accepted = await this.options.accept(t.name, t.size);
      if (!this.live(t)) return;
      if (!accepted) {
        this.cancel('Archivo rechazado.');
        return;
      }
      mkdirSync(this.options.directory, { recursive: true });
      if (!lstatSync(this.options.directory).isDirectory()) throw new Error();
      const temp = join(this.options.directory, '.luxy-' + randomUUID() + '.part');
      t.fd = openSync(temp, 'wx', 0o600);
      t.temp = temp;
      t.phase = 'data';
      this.arm(t);
      this.notice('Recibiendo ' + t.name);
      this.send({ type: 'accept', id: t.id });
    } catch {
      if (this.transfer === t) this.cancel('No se pudo preparar la carpeta de descargas de Luxy.');
    }
  }

  private pump(t: Transfer): void {
    if (t.fd === undefined || !this.live(t)) {
      this.cancel();
      return;
    }
    while (t.bytes < t.size && t.bytes - t.acknowledged < FILE_WINDOW) {
      const buffer = new Uint8Array(
        Math.min(FILE_CHUNK, t.size - t.bytes, FILE_WINDOW - (t.bytes - t.acknowledged)),
      );
      const n = readSync(t.fd, buffer, 0, buffer.length, t.bytes);
      if (!n) throw new Error();
      const part = buffer.subarray(0, n);
      const offset = t.bytes;
      t.hash.update(part);
      t.bytes += n;
      this.options.send(fileChunk(t.id, offset, part));
    }
    this.notice('Enviando ' + t.name);
    if (t.acknowledged === t.size) {
      if (fstatSync(t.fd).size !== t.size) throw new Error();
      t.phase = 'end';
      this.send({ type: 'end', id: t.id, sha256: t.hash.digest('hex') });
    }
  }

  cancel(message = 'Transferencia cancelada.'): void {
    const t = this.transfer;
    if (!t) return;
    this.release(message);
    try {
      this.send({ type: 'cancel', id: t.id });
    } catch {
      /* El canal puede haberse cerrado. */
    }
  }
  private release(message: string): void {
    const t = this.transfer;
    this.transfer = null;
    clearTimeout(this.idle);
    if (t?.fd !== undefined) {
      try {
        closeSync(t.fd);
      } catch {
        /* descriptor ya cerrado */
      }
    }
    if (t?.temp) {
      try {
        unlinkSync(t.temp);
      } catch {
        /* no llegó a crearse */
      }
    }
    this.notice(message, t);
  }
  close(): void {
    this.closed = true;
    if (this.transfer) this.release('La sesión ha terminado.');
  }
}
