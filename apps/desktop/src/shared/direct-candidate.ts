import { ipv4Octets, isPublicDirectIPv4 } from '../../remote-web/ipv4.mjs';

export { isPublicDirectIPv4 };

function isLanBase(address: string): boolean {
  // Chromium puede ocultar la interfaz local mediante un nombre mDNS.
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/i.test(address)) return true;
  const octets = ipv4Octets(address);
  if (!octets) return false;
  const [a, b] = octets;
  return a === 10 || (a === 100 && b >= 64 && b <= 127) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function localEndpoint(local: string) {
  if (local.length > 1024 || !/^[\x21-\x7e ]+$/.test(local)) return null;
  const [foundation, component, protocol, rawPriority, base, port, typ, type, ...extensions] = local.split(' ');
  if (!foundation || !/^candidate:[a-zA-Z0-9+/]{1,32}$/.test(foundation) || component !== '1' ||
      protocol?.toLowerCase() !== 'udp' || !rawPriority || !/^\d{1,10}$/.test(rawPriority) ||
      !base || !isLanBase(base) || !port || !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535 || typ !== 'typ' || type !== 'host' ||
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
  return { port, priority, ufrag };
}

type Endpoint = NonNullable<ReturnType<typeof localEndpoint>>;

function toCandidate(endpoint: Endpoint, address: string): string {
  // El puerto es una hipótesis. RFC 8839 §5.1 permite ocultar la dirección base.
  return `candidate:luxy4${endpoint.port} 1 udp ${endpoint.priority} ${address} ${endpoint.port} typ srflx raddr 0.0.0.0 rport 9${endpoint.ufrag}`;
}

export function mappedDirectCandidate(local: string, publicAddress: string): string | null {
  const endpoint = localEndpoint(local);
  return endpoint && isPublicDirectIPv4(publicAddress) ? toCandidate(endpoint, publicAddress) : null;
}

/** Una instancia por negociación ICE; la observación HTTPS y los candidatos pueden llegar en cualquier orden. */
export class DirectCandidateHints {
  private address: string | null | undefined;
  private readonly pending: { endpoint: Endpoint; mid: string | null; index: number | null }[] = [];
  private readonly seen = new Set<string>();

  constructor(private readonly publish: (candidate: string, mid: string | null, index: number | null) => void) {}

  add(local: string, mid: string | null, index: number | null = null): void {
    if (this.address === null || this.seen.size >= 8) return;
    const endpoint = localEndpoint(local);
    if (!endpoint || (mid === null && index === null)) return;
    const key = JSON.stringify([mid, index, endpoint.port, endpoint.ufrag]);
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.address) this.publish(toCandidate(endpoint, this.address), mid, index);
    else this.pending.push({ endpoint, mid, index });
  }

  setAddress(address: string | null): void {
    if (this.address !== undefined) return;
    this.address = address && isPublicDirectIPv4(address) ? address : null;
    if (this.address) {
      for (const { endpoint, mid, index } of this.pending) {
        this.publish(toCandidate(endpoint, this.address), mid, index);
      }
    }
    this.pending.length = 0;
  }
}
