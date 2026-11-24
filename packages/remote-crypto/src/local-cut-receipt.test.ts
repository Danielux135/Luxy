import { describe, expect, it } from 'vitest';
import { fromBase64Url, generateIdentity, sign, toBase64Url } from './identity.js';
import {
  localCutReceiptSchema,
  signLocalCutReceipt,
  verifyLocalCutReceipt,
} from './local-cut-receipt.js';

const host = generateIdentity();
const fields = {
  hostId: crypto.randomUUID(),
  peerId: crypto.randomUUID(),
  sessionId: crypto.randomUUID(),
  at: 1_795_550_000_123,
  input: 'pending',
  capture: 'unknown',
} as const;
const expected = { ...fields, hostKey: host.publicKey };
const original = signLocalCutReceipt(fields, host.privateKey);

describe('comprobante histórico de corte local', () => {
  it('cruza P1363 y el mensaje canónico con WebCrypto independientemente del verificador Luxy', async () => {
    const key = await crypto.subtle.importKey(
      'raw',
      Uint8Array.from(host.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const data = new TextEncoder().encode(
      [
        'luxy.receipt.local-cut.v1',
        '1',
        'local_attended',
        'cut',
        fields.hostId,
        fields.peerId,
        fields.sessionId,
        String(fields.at),
        'pending',
        'unknown',
      ].join(String.fromCharCode(31)),
    );
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        Uint8Array.from(fromBase64Url(original.signature)),
        data,
      ),
    ).toBe(true);
    expect(verifyLocalCutReceipt(original, expected)).toEqual(original);
    expect(verifyLocalCutReceipt(original, { ...expected, sessionId: null })).toEqual(original);
  });

  it.each(['hostId', 'peerId', 'sessionId'] as const)(
    'exige el %s de la expectativa local',
    (field) => {
      expect(
        verifyLocalCutReceipt(original, { ...expected, [field]: crypto.randomUUID() }),
      ).toBeNull();
    },
  );

  it('verifica con la clave pública anclada y rechaza una firma de otro dominio', () => {
    const other = generateIdentity();
    expect(verifyLocalCutReceipt(original, { ...expected, hostKey: other.publicKey })).toBeNull();
    expect(
      verifyLocalCutReceipt(signLocalCutReceipt(fields, other.privateKey), expected),
    ).toBeNull();
    const sig = sign(host.privateKey, 'luxy.sdp.offer.v1', [
      '1',
      'local_attended',
      'cut',
      fields.hostId,
      fields.peerId,
      fields.sessionId,
      String(fields.at),
      'pending',
      'unknown',
    ]);
    expect(
      verifyLocalCutReceipt({ ...original, signature: toBase64Url(sig) }, expected),
    ).toBeNull();
  });

  it.each([
    { sessionId: crypto.randomUUID() },
    { peerId: crypto.randomUUID() },
    { hostId: crypto.randomUUID() },
    { at: fields.at + 1 },
    { input: 'clear' },
    { capture: 'closed' },
  ])('protege con la firma cada resultado y su destino %j', (changes) => {
    const altered = { ...original, ...changes };
    expect(
      verifyLocalCutReceipt(altered, {
        ...expected,
        hostId: altered.hostId,
        peerId: altered.peerId,
        sessionId: altered.sessionId,
      }),
    ).toBeNull();
  });

  it.each([
    { version: 2 },
    { action: 'revoke' },
    { origin: 'remote_admin' },
    { capture: 'ok' },
    { input: 'success' },
    { confirmed: true },
    { at: -1 },
    { at: 8.64e15 + 1 },
    { at: 1.1 },
    { sessionId: 'invalid' },
    { signature: 'A'.repeat(85) + 'B' },
  ])('rechaza campos, firmas o alcances fuera del contrato %j', (changes) => {
    expect(localCutReceiptSchema.safeParse({ ...original, ...changes }).success).toBe(false);
    expect(verifyLocalCutReceipt({ ...original, ...changes }, expected)).toBeNull();
  });

  it('impide firmar un alias del propio host como par', () => {
    expect(() =>
      signLocalCutReceipt({ ...fields, peerId: fields.hostId.toUpperCase() }, host.privateKey),
    ).toThrow();
    expect(
      localCutReceiptSchema.safeParse({ ...original, peerId: fields.hostId.toUpperCase() }).success,
    ).toBe(false);
  });
});
