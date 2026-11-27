import { isIPv4 } from 'node:net';

import { DIRECT_UDP_PORT } from '../../shared/remote-udp.js';
export { DIRECT_UDP_PORT };

export function isPublicDirectIPv4(address: string): boolean {
  if (!isIPv4(address)) return false;
  const [a, b, c] = address.split('.').map(Number) as [number, number, number, number];
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) &&
    !(a === 192 && b === 0 && (c === 0 || c === 2)) && !(a === 192 && b === 88 && c === 99) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}

function isLanBase(address: string): boolean {
  // Chromium puede ocultar la interfaz local mediante un nombre mDNS.
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/i.test(address)) return true;
  if (!isIPv4(address)) return false;
  const [a, b] = address.split('.').map(Number) as [number, number, number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** Candidata adicional del host tras una redirección 1:1. Sólo ICE puede confirmar la ruta. */
export function mappedDirectCandidate(local: string, publicAddress: string): string | null {
  if (!isPublicDirectIPv4(publicAddress) || local.length > 1024 || !/^[\x21-\x7e ]+$/.test(local)) return null;
  const [foundation, component, protocol, rawPriority, base, port, typ, type, ...extensions] = local.split(' ');
  if (!foundation || !/^candidate:[a-zA-Z0-9+/]{1,32}$/.test(foundation) || component !== '1' ||
      protocol?.toLowerCase() !== 'udp' || !rawPriority || !/^\d{1,10}$/.test(rawPriority) ||
      !base || !isLanBase(base) || port !== String(DIRECT_UDP_PORT) || typ !== 'typ' || type !== 'host' ||
      extensions.length % 2) return null;
  const hostPriority = Number(rawPriority);
  if (hostPriority < 2 || hostPriority > 0x7fffffff) return null;
  // RFC 8445 §5.1.2: srflx tiene preferencia 100; conservamos interfaz y componente.
  const priority = Math.min(hostPriority - 1, 100 * 2 ** 24 + hostPriority % 2 ** 24);
  let ufrag = '';
  for (let i = 0; i < extensions.length; i += 2) {
    if (extensions[i] !== 'ufrag') continue;
    const value = extensions[i + 1]!;
    if (ufrag || !/^[a-zA-Z0-9+/]{4,256}$/.test(value)) return null;
    ufrag = ' ufrag ' + value;
  }
  // RFC 8839 §5.1: los valores de descarte evitan publicar la dirección base.
  return `candidate:luxy4 1 udp ${priority} ${publicAddress} ${DIRECT_UDP_PORT} typ srflx raddr 0.0.0.0 rport 9${ufrag}`;
}
