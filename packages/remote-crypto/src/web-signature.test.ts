import { describe, expect, it } from 'vitest';
import { p256 } from '@noble/curves/nist.js';
import { canonicalMessage, generateIdentity, sign, verify } from './identity.js';
import { signatureForWire, signWebCrypto } from './web-signature.js';

const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
const hash = { name: 'ECDSA', hash: 'SHA-256' };
const context = 'luxy.pair.claim.v1';
const parts = ['12345678', 'controlador'];

describe('firmas P-256 entre plataformas', () => {
  it('WebCrypto firma sin extraer la privada y Noble verifica solo el mensaje y el dominio originales', async () => {
    const keys = await crypto.subtle.generateKey(algorithm, false, ['sign', 'verify']);
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
    const signature = await signWebCrypto(keys.privateKey, context, parts);
    expect(keys.privateKey.extractable).toBe(false);
    expect(pub).toHaveLength(65);
    expect(signature).toHaveLength(64);
    expect(verify(pub, context, parts, signature)).toBe(true);
    expect(verify(pub, 'luxy.sdp.offer.v1', parts, signature)).toBe(false);
    expect(verify(pub, context, ['87654321', 'controlador'], signature)).toBe(false);
  });

  it('verifica el vector fijo de Luxy con la clave pública P-256 del escalar de prueba 1', async () => {
    const raw = Buffer.from('046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296' +
      '4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5', 'hex');
    const compact = Buffer.from('b50ce012ef67838efeee20be266aa0014a879e0e7770e6ab582682b04808dd27' +
      '595b4171e962e6213b1967ecab088e24d0cd96a5f67dc1c5a84d8ccedfed0fef', 'hex');
    const key = await crypto.subtle.importKey('raw', raw, algorithm, false, ['verify']);
    expect(verify(raw, context, parts, compact)).toBe(true);
    expect(await crypto.subtle.verify(hash, key, compact, Uint8Array.from(canonicalMessage(context, parts)))).toBe(true);
  });

  it('WebCrypto verifica la firma Noble sobre los mismos bytes canónicos', async () => {
    const { privateKey, publicKey } = generateIdentity();
    const key = await crypto.subtle.importKey('raw', Uint8Array.from(publicKey), algorithm, false, ['verify']);
    const signature = sign(privateKey, context, parts);
    expect(await crypto.subtle.verify(hash, key, Uint8Array.from(signature),
      Uint8Array.from(canonicalMessage(context, parts)))).toBe(true);
  });

  it('DER con S alta y P1363 se convierten en la misma firma de 64 bytes', () => {
    const { privateKey, publicKey } = generateIdentity();
    const compact = sign(privateKey, context, parts);
    const low = p256.Signature.fromBytes(compact, 'compact');
    const high = new p256.Signature(low.r, p256.Point.Fn.ORDER - low.s);
    expect(signatureForWire(high.toBytes('der'), 'der')).toEqual(compact);
    expect(signatureForWire(high.toBytes('compact'), 'compact')).toEqual(compact);
    expect(verify(publicKey, context, parts, high.toBytes('der'))).toBe(false);
    expect(() => signatureForWire(Uint8Array.of(0x30, 0x01, 0), 'der')).toThrow();
  });
});
