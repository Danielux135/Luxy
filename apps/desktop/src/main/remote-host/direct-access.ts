import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { get } from 'node:https';
import { dirname } from 'node:path';
import { DIRECT_UDP_PORT, isPublicDirectIPv4 } from './direct-candidate.js';
import type { MenuItemConstructorOptions } from 'electron';

function httpsOrigin(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.origin === raw.replace(/\/$/, '') ? url.origin : null;
  } catch {
    return null;
  }
}

export async function readTraceAddress(chunks: AsyncIterable<Uint8Array>): Promise<string | null> {
  const buffers: Buffer[] = [];
  let size = 0;
  for await (const chunk of chunks) {
    size += chunk.byteLength;
    if (size > 4096) return null;
    buffers.push(Buffer.from(chunk));
  }
  const addresses = Buffer.concat(buffers).toString('utf8').split(/\r?\n/).filter(line => line.startsWith('ip='));
  const address = addresses[0]?.slice(3);
  return addresses.length === 1 && address && isPublicDirectIPv4(address) ? address : null;
}

/** El gateway configurado observa la salida IPv4. Sólo ICE comprueba la entrada UDP. */
async function observeAddress(origin: string): Promise<string | null> {
  return new Promise(resolve => {
    const request = get(new URL('/cdn-cgi/trace', origin), {
      family: 4,
      signal: AbortSignal.timeout(2500),
      headers: { accept: 'text/plain' },
    }, response => {
      if (response.statusCode !== 200) {
        response.destroy();
        resolve(null);
        return;
      }
      void readTraceAddress(response).then(resolve, () => resolve(null));
    });
    request.on('error', () => resolve(null));
  });
}

export class DirectAccess {
  private chosenOrigin: string | null = null;
  private revision = 0;

  constructor(
    private readonly file: string,
    private readonly gateway: () => string | null,
    private readonly observe = observeAddress,
  ) {
    try {
      this.chosenOrigin = httpsOrigin(readFileSync(file, 'utf8').trim());
    } catch {
      // Primera ejecución o preferencia ilegible. La conexión ordinaria sigue disponible.
    }
  }

  get enabled(): boolean {
    return this.chosenOrigin !== null && this.chosenOrigin === httpsOrigin(this.gateway());
  }

  setEnabled(enabled: boolean): void {
    const origin = enabled ? httpsOrigin(this.gateway()) : null;
    if (enabled && !origin) throw new Error('Se necesita un gateway HTTPS configurado.');
    if (origin) {
      const temp = this.file + '.' + randomUUID() + '.tmp';
      try {
        mkdirSync(dirname(this.file), { recursive: true });
        writeFileSync(temp, origin, { flag: 'wx', mode: 0o600 });
        renameSync(temp, this.file);
      } finally {
        rmSync(temp, { force: true });
      }
    } else {
      rmSync(this.file, { force: true });
    }
    this.chosenOrigin = origin;
    this.revision++;
  }

  async address(): Promise<string | null> {
    const origin = this.chosenOrigin;
    if (!origin || !this.enabled) return null;
    const revision = this.revision;
    const address = await this.observe(origin).catch(() => null);
    if (revision !== this.revision || !this.enabled) return null;
    if (!address || !isPublicDirectIPv4(address)) throw new Error('direct_ipv4_address_unavailable');
    return address;
  }

  menuItem(report: (message: string) => void): MenuItemConstructorOptions {
    return {
      type: 'checkbox',
      label: `Usar puerto UDP fijo de este PC (${DIRECT_UDP_PORT})`,
      enabled: httpsOrigin(this.gateway()) !== null,
      checked: this.enabled,
      click: item => {
        try {
          this.setEnabled(item.checked);
          report(item.checked
            ? `En la próxima sesión aceptada Luxy probará también el puerto UDP ${DIRECT_UDP_PORT}. Para llegar por IPv4 desde Internet hace falta que ese puerto llegue a este PC. Los ajustes del router y del firewall se hacen por separado.`
            : 'Luxy volverá a usar sus puertos habituales en la próxima sesión.');
        } catch {
          report('No se pudo guardar la preferencia de puerto de este PC.');
        }
      },
    };
  }
}
