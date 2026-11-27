import { Buffer } from 'node:buffer';
import { get } from 'node:https';
import { URL } from 'node:url';
import { isPublicDirectIPv4 } from './ipv4.mjs';
/* global AbortSignal */

export async function readTraceAddress(chunks) {
  const buffers = [];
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
export async function observeAddress(origin) {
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
