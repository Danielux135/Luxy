import { canonicalPublicKey, fromBase64Url, toBase64Url } from './identity.js';

// DER SubjectPublicKeyInfo para id-ecPublicKey + prime256v1 y punto sin comprimir de 65 bytes.
const spkiPrefix = [
  48, 89, 48, 19, 6, 7, 42, 134, 72, 206, 61, 2, 1, 6, 8, 42, 134, 72, 206, 61, 3, 1, 7, 3, 66, 0,
];
export function factorPublicKey(spki: string): string | null {
  try {
    const bytes = fromBase64Url(spki);
    if (
      bytes.length !== spkiPrefix.length + 65 ||
      !spkiPrefix.every((byte, i) => bytes[i] === byte)
    )
      return null;
    return canonicalPublicKey(toBase64Url(bytes.subarray(spkiPrefix.length)));
  } catch {
    return null;
  }
}
