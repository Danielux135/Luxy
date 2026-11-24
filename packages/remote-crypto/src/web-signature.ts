import { p256 } from '@noble/curves/nist.js';
import { canonicalMessage, type SigningContext } from './identity.js';

/** P1363 para WebCrypto y DER para firmantes nativos que devuelven ASN.1. */
export function signatureForWire(signature: Uint8Array, format: 'compact' | 'der'): Uint8Array {
  const parsed = p256.Signature.fromBytes(signature, format);
  const canonical = parsed.hasHighS()
    ? new p256.Signature(parsed.r, p256.Point.Fn.ORDER - parsed.s)
    : parsed;
  return canonical.toBytes('compact');
}

/** WebCrypto aplica SHA-256 una vez al mensaje canónico y conserva la clave en su almacén. */
export async function signWebCrypto(
  privateKey: CryptoKey,
  context: SigningContext,
  parts: readonly string[],
): Promise<Uint8Array> {
  const message = Uint8Array.from(canonicalMessage(context, parts));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, message);
  return signatureForWire(new Uint8Array(signature), 'compact');
}
