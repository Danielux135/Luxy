/** Cuatro octetos decimales canónicos, sin abreviaturas ni ceros a la izquierda. */
export function ipv4Octets(address) {
  if (typeof address !== 'string' || address.length > 15) return null;
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map(Number);
  return octets.every((n, i) => Number.isInteger(n) && n >= 0 && n <= 255 && String(n) === parts[i]) ? octets : null;
}

export function isPublicDirectIPv4(address) {
  const octets = ipv4Octets(address);
  if (!octets) return false;
  const [a, b, c] = octets;
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) &&
    !(a === 192 && b === 0 && (c === 0 || c === 2)) && !(a === 192 && b === 88 && c === 99) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}
