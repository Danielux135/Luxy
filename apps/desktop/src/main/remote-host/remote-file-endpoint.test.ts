import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { RemoteFileEndpoint } from './remote-file-endpoint.js';
import {
  FILE_LIMIT,
  fileChunk,
  readFileMessage,
  safeFileName,
  type FileFrame,
  type FileProgress,
} from '../../shared/remote-file-wire.js';
import {
  withLocalFileConsent,
  fileConsentVisible,
  registerFileInputGuard,
} from './file-consent.js';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
});
async function settle() {
  await new Promise<void>((resolve) => setImmediate(resolve));
}
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'luxy-files-test-'));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const make = (side: string) => {
    const directory = join(root, side + '-dest');
    const source = join(root, side + '.bin');
    const payload = Buffer.alloc(600_012, side.charCodeAt(0));
    writeFileSync(source, payload);
    const received = join(directory, (side === 'a' ? 'b' : 'a') + '.bin');
    const accept = vi.fn(async () => true);
    const allowed = vi.fn(() => true);
    const pick = vi.fn(async () => source);
    const history: FileProgress[] = [];
    const wire: FileFrame[] = [];
    let route = (_frame: FileFrame) => {};
    const endpoint = new RemoteFileEndpoint({
      directory,
      allowed,
      pick,
      accept,
      send: (raw) => {
        wire.push(raw);
        queueMicrotask(() => route(raw));
      },
      status: (state) => history.push(state),
    });
    cleanup.push(() => endpoint.close());
    return {
      endpoint,
      source,
      received,
      directory,
      wire,
      history,
      accept,
      allowed,
      payload,
      pick,
      route: (f: typeof route) => {
        route = f;
      },
    };
  };
  const a = make('a'),
    b = make('b');
  a.route((frame) => b.endpoint.frame(frame));
  b.route((frame) => a.endpoint.frame(frame));
  return { a, b };
}

describe('archivos atendidos', () => {
  it('termina en ambas direcciones, con integridad, confirmación, bytes reales y progreso', async () => {
    const { a, b } = fixture();
    a.endpoint.offer();
    await settle();
    expect(readFileSync(b.received).equals(a.payload)).toBe(true);
    expect(a.history.at(-1)?.message).toContain('verificado');
    expect(b.accept).toHaveBeenCalledOnce();
    a.endpoint.request();
    await settle();
    expect(readFileSync(a.received).equals(b.payload)).toBe(true);
    expect(a.accept).toHaveBeenCalledOnce();
    expect(b.history.some((s) => s.busy && s.bytes > 0 && s.bytes < s.size)).toBe(true);
  });
  it('admite un archivo vacío', async () => {
    const { a, b } = fixture();
    writeFileSync(a.source, '');
    a.endpoint.offer();
    await settle();
    expect(readFileSync(b.received)).toHaveLength(0);
  });
  it('rechazar la oferta impide escribir o enviar datos', async () => {
    const { a, b } = fixture();
    b.accept.mockResolvedValue(false);
    a.endpoint.offer();
    await settle();
    expect(a.wire.some((frame) => typeof frame !== 'string')).toBe(false);
    expect(existsSync(b.directory)).toBe(false);
  });
  it('espera confirmación local incluso tras haberse pedido un archivo', async () => {
    const { a, b } = fixture();
    a.accept.mockResolvedValue(false);
    a.endpoint.request();
    await settle();
    expect(b.pick).toHaveBeenCalledOnce();
    expect(existsSync(a.received)).toBe(false);
  });
  it('exige permiso de la dirección antes de mostrar un diálogo', async () => {
    const { a, b } = fixture();
    b.allowed.mockReturnValue(false);
    a.endpoint.offer();
    await settle();
    a.endpoint.request();
    await settle();
    expect(b.pick).not.toHaveBeenCalled();
    expect(b.accept).not.toHaveBeenCalled();
    expect(existsSync(b.directory)).toBe(false);
  });
  it('impide procesar bytes tras la revocación entre fragmentos', async () => {
    const { a, b } = fixture();
    a.route((frame) => {
      if (typeof frame !== 'string') b.allowed.mockReturnValue(false);
      b.endpoint.frame(frame);
    });
    a.endpoint.offer();
    await settle();
    expect(readdirSync(b.directory)).toEqual([]);
    expect(
      b.wire.some((frame) => typeof frame === 'string' && readFileMessage(frame)?.type === 'ack'),
    ).toBe(false);
  });
  it('limpia un parcial tras un corte y evita publicar tras aceptación tardía', async () => {
    const { a, b } = fixture();
    let first = true;
    a.route((frame) => {
      b.endpoint.frame(frame);
      if (typeof frame !== 'string' && first) {
        first = false;
        expect(readdirSync(b.directory)).toHaveLength(1);
        b.endpoint.close();
      }
    });
    a.endpoint.offer();
    await settle();
    expect(first).toBe(false);
    expect(readdirSync(b.directory)).toEqual([]);
    const next = fixture();
    let yes!: (value: boolean) => void;
    next.b.accept.mockImplementation(
      () =>
        new Promise<boolean>((r) => {
          yes = r;
        }),
    );
    next.a.endpoint.offer();
    await settle();
    next.b.endpoint.close();
    yes(true);
    await settle();
    expect(existsSync(next.b.directory)).toBe(false);
  });
  it('cancelar en la interfaz borra el parcial e ignora los fragmentos que ya estaban en vuelo', async () => {
    const { a, b } = fixture();
    let interrupted = false;
    a.route((frame) => {
      b.endpoint.frame(frame);
      if (!interrupted && typeof frame !== 'string') {
        interrupted = true;
        expect(readdirSync(b.directory)).toHaveLength(1);
        b.endpoint.cancel();
      }
    });
    a.endpoint.offer();
    await settle();
    expect(interrupted).toBe(true);
    expect(readdirSync(b.directory)).toEqual([]);
    expect(a.history.at(-1)?.message).toContain('cancelada');
  });
  it('no sobrescribe el archivo existente', async () => {
    const { a, b } = fixture();
    mkdirSync(b.directory);
    writeFileSync(b.received, 'original');
    a.endpoint.offer();
    await settle();
    expect(readFileSync(b.received, 'utf8')).toBe('original');
    expect(readdirSync(b.directory)).toEqual(['a.bin']);
    expect(a.history.at(-1)?.message).not.toContain('verificado');
  });
  it('un solo bit cambiado impide la publicación y borra el temporal', async () => {
    const { a, b } = fixture();
    a.route((frame) => {
      if (typeof frame !== 'string') {
        frame = new Uint8Array(frame);
        frame[40]! ^= 1;
      }
      b.endpoint.frame(frame);
    });
    a.endpoint.offer();
    await settle();
    expect(readdirSync(b.directory)).toEqual([]);
    expect(a.history.at(-1)?.message).not.toContain('verificado');
  });
  it('acota el tamaño declarado y real, y comprueba el desplazamiento del fragmento', async () => {
    for (const offset of [0, 2]) {
      const { b } = fixture();
      const id = randomUUID();
      b.endpoint.frame(JSON.stringify({ type: 'offer', id, name: 'ok', size: 1 }));
      await settle();
      b.endpoint.frame(fileChunk(id, offset, new Uint8Array(offset ? 1 : 2)));
      expect(readdirSync(b.directory)).toEqual([]);
    }
    const offer = { type: 'offer', id: randomUUID(), name: 'máximo.bin', size: FILE_LIMIT };
    expect(readFileMessage(JSON.stringify(offer))).not.toBeNull();
    expect(readFileMessage(JSON.stringify({ ...offer, size: FILE_LIMIT + 1 }))).toBeNull();
  });
  it.each([
    '../foo',
    'C:\\Temp\\a',
    '\\\\server\\a',
    'a:b',
    'AUX ',
    'com1.txt',
    'LPT¹.f',
    'nul.txt',
    'nul.',
    'foo\u202Ex',
    'a\u0000',
    '.',
    '..',
    '',
  ])('rechaza el nombre %j', (name) => {
    expect(safeFileName(name)).toBe(false);
  });
  it('el diálogo exige liberar las entradas y conserva la protección hasta que termina', async () => {
    let yes!: (result: boolean) => void;
    const release = vi.fn(() => true);
    const unregister = registerFileInputGuard(release);
    try {
      const result = withLocalFileConsent(
        false,
        () =>
          new Promise<boolean>((r) => {
            yes = r;
          }),
      );
      expect(fileConsentVisible()).toBe(true);
      const nested = vi.fn(async () => true);
      expect(await withLocalFileConsent(false, nested)).toBe(false);
      expect(nested).not.toHaveBeenCalled();
      yes(true);
      expect(await result).toBe(true);
      expect(fileConsentVisible()).toBe(false);
      release.mockReturnValue(false);
      expect(await withLocalFileConsent(false, nested)).toBe(false);
      expect(nested).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });
});
