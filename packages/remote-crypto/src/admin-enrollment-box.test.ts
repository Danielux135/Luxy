import {
  createCipheriv,
  createECDH,
  createHash,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  randomUUID,
  sign as factorSign,
} from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
  AdminEnrollment,
  adminEnrollmentResponseParts,
  type AdminEnrollmentResponse,
} from './admin-enrollment.js';
import {
  adminEnrollmentEnvelopeSchema,
  createAdminEnrollmentOffer,
  sealAdminEnrollmentResponse,
  unsealAdminEnrollmentResponse,
  verifyAdminEnrollmentOffer,
  type AdminEnrollmentOffer,
} from './admin-enrollment-box.js';
import { generateIdentity, sign, toBase64Url } from './identity.js';

const now = () => 1000;
const hash = (s: Buffer | string) => createHash('sha256').update(s).digest();
function flip(value: string): string {
  const bytes = Buffer.from(value, 'base64url');
  bytes[0] = bytes[0]! ^ 1;
  return bytes.toString('base64url');
}

async function fixture() {
  const host = generateIdentity(),
    peer = generateIdentity();
  const pins = {
    hostId: randomUUID(),
    peerId: randomUUID(),
    hostKey: toBase64Url(host.publicKey),
    peerKey: toBase64Url(peer.publicKey),
    gatewayOrigin: 'https://alta.invalid',
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
  };
  const issuer = new AdminEnrollment(now, now);
  const challenge = issuer.issue(pins, host.privateKey);
  const { privateKey, offer } = await createAdminEnrollmentOffer(challenge, host.privateKey, now);
  const factor = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = factor.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url');
  const credentialId = randomBytes(24).toString('base64url');
  const client = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      origin: ADMIN_ENROLLMENT_ORIGIN,
      challenge: challenge.getChallenge,
    }),
  );
  const auth = Buffer.concat([hash('localhost'), Buffer.from([5, 0, 0, 0, 1])]);
  const signature = factorSign(
    'sha256',
    Buffer.concat([auth, hash(client)]),
    factor.privateKey,
  ).toString('base64url');
  const body = {
    id: challenge.id,
    version: 1 as const,
    credentialId,
    spki,
    assertion: {
      credentialId,
      clientDataJSON: client.toString('base64url'),
      authenticatorData: auth.toString('base64url'),
      signature,
    },
  };
  const response: AdminEnrollmentResponse = {
    ...body,
    pairSignature: toBase64Url(
      sign(
        peer.privateKey,
        ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
        adminEnrollmentResponseParts(challenge, body),
      ),
    ),
  };
  return { host, peer, pins, issuer, offer, response, privateKey };
}

/** Vector independiente de WebCrypto: OpenSSL produce ECDH P-256, HKDF-SHA256 y AES-256-GCM. */
function referenceEnvelope(offer: AdminEnrollmentOffer, plaintext: string, senderKey?: Uint8Array) {
  const ecdh = createECDH('prime256v1');
  if (senderKey) ecdh.setPrivateKey(senderKey);
  else ecdh.generateKeys();
  const peerEphemeralKey = ecdh.getPublicKey().toString('base64url'),
    c = offer.challenge;
  const info = Buffer.from(
    JSON.stringify([
      'luxy.admin.enroll.response-box.v1',
      1,
      c.id,
      c.hostId,
      c.peerId,
      c.hostKey,
      c.peerKey,
      c.gatewayOrigin,
      c.controllerOrigin,
      c.signature,
      offer.signature,
      offer.hostEphemeralKey,
      peerEphemeralKey,
    ]),
  );
  const shared = ecdh.computeSecret(Buffer.from(offer.hostEphemeralKey, 'base64url'));
  const key = hkdfSync('sha256', shared, Buffer.from(offer.signature, 'base64url'), info, 32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key), iv);
  cipher.setAAD(info);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return {
    version: 1 as const,
    id: c.id,
    peerEphemeralKey,
    iv: iv.toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
  };
}

describe('sobre para el buzón de alta administrativa', () => {
  it('abre sólo con la efímera privada del host y canjea en la ceremonia normal una única vez', async () => {
    const f = await fixture();
    expect(verifyAdminEnrollmentOffer(f.offer, f.pins, now())).toEqual(f.offer);
    expect(f.privateKey).toMatchObject({
      type: 'private',
      extractable: false,
      algorithm: { name: 'ECDH', namedCurve: 'P-256' },
    });
    await expect(crypto.subtle.exportKey('pkcs8', f.privateKey)).rejects.toThrow();
    const box = await sealAdminEnrollmentResponse(f.offer, f.pins, f.response, now);
    expect(Object.keys(box).sort()).toEqual([
      'ciphertext',
      'id',
      'iv',
      'peerEphemeralKey',
      'version',
    ]);
    const wire = JSON.stringify([f.offer, box]);
    for (const field of [
      f.response.credentialId,
      f.response.spki,
      f.response.assertion.signature,
      f.response.assertion.clientDataJSON,
      f.response.pairSignature,
    ])
      expect(wire).not.toContain(field);
    const plain = await unsealAdminEnrollmentResponse(f.offer, f.privateKey, box, f.pins, now);
    expect(plain).toEqual(f.response);
    expect(await f.issuer.check(plain, () => f.pins)).toMatchObject({
      role: 'cut_revoke',
      credentialId: f.response.credentialId,
    });
    expect(await f.issuer.check(plain, () => f.pins)).toBeNull();
    const second = await sealAdminEnrollmentResponse(f.offer, f.pins, f.response, now);
    expect(second.peerEphemeralKey).not.toBe(box.peerEphemeralKey);
    expect(second.iv).not.toBe(box.iv);
    expect(second.ciphertext).not.toBe(box.ciphertext);
  });
  it('interopera con OpenSSL usando contexto, algoritmo, salt y datos asociados especificados', async () => {
    const f = await fixture();
    const box = referenceEnvelope(f.offer, JSON.stringify(f.response));
    expect(await unsealAdminEnrollmentResponse(f.offer, f.privateKey, box, f.pins, now)).toEqual(
      f.response,
    );
  });
  it.each([
    'firma',
    'efímera',
    'reto',
    'pin',
    'caducidad',
    'clave del par',
    'clave del host',
  ] as const)('descarta la oferta antes de generar la respuesta por %s', async (kind) => {
    const f = await fixture(),
      other = await fixture();
    let offer = f.offer,
      pins = f.pins;
    if (kind === 'firma') offer = { ...offer, signature: flip(offer.signature) };
    if (kind === 'efímera') offer = { ...offer, hostEphemeralKey: other.offer.hostEphemeralKey };
    if (kind === 'reto') offer = { ...offer, challenge: other.offer.challenge };
    if (kind === 'pin') pins = { ...pins, gatewayOrigin: 'https://otro.invalid' };
    if (kind === 'clave del par' || kind === 'clave del host') {
      const key = kind === 'clave del par' ? pins.peerKey : pins.hostKey;
      offer = {
        ...offer,
        hostEphemeralKey: key,
        signature: toBase64Url(
          sign(f.host.privateKey, 'luxy.admin.enroll.transport.v1', [
            '1',
            f.offer.challenge.id,
            f.offer.challenge.signature,
            key,
          ]),
        ),
      };
    }
    const clock = kind === 'caducidad' ? () => f.offer.challenge.expiresAt : now;
    expect(verifyAdminEnrollmentOffer(offer, pins, clock())).toBeNull();
    await expect(sealAdminEnrollmentResponse(offer, pins, f.response, clock)).rejects.toThrow();
  });
  it.each(['iv', 'ciphertext', 'id', 'efímera', 'clave', 'reencaminado', 'meta'] as const)(
    'rechaza un sobre modificado en %s',
    async (kind) => {
      const f = await fixture(),
        other = await fixture();
      const box = await sealAdminEnrollmentResponse(f.offer, f.pins, f.response, now);
      const patches = {
        iv: { iv: flip(box.iv) },
        ciphertext: { ciphertext: flip(box.ciphertext) },
        id: { id: randomUUID() },
        efímera: { peerEphemeralKey: other.offer.hostEphemeralKey },
        meta: { credentialId: f.response.credentialId },
        clave: {},
        reencaminado: { id: other.offer.challenge.id },
      };
      const context = kind === 'reencaminado' ? other : f;
      expect(
        await unsealAdminEnrollmentResponse(
          context.offer,
          kind === 'clave' ? other.privateKey : context.privateKey,
          { ...box, ...patches[kind] },
          context.pins,
          now,
        ),
      ).toBeNull();
    },
  );
  it('rechaza un documento cifrado válido que corresponde a otro reto, supera el límite o carece de esquema', async () => {
    const f = await fixture();
    for (const value of [
      { ...f.response, id: randomUUID() },
      { ...f.response, role: 'control' },
      null,
    ]) {
      expect(
        await unsealAdminEnrollmentResponse(
          f.offer,
          f.privateKey,
          referenceEnvelope(f.offer, JSON.stringify(value)),
          f.pins,
          now,
        ),
      ).toBeNull();
    }
    const huge = referenceEnvelope(f.offer, ' '.repeat(16 * 1024 + 1));
    expect(adminEnrollmentEnvelopeSchema.safeParse(huge).success).toBe(false);
    await expect(
      sealAdminEnrollmentResponse(f.offer, f.pins, { ...f.response, id: randomUUID() }, now),
    ).rejects.toThrow();
  });
  it('comprueba la caducidad nuevamente al devolver cada operación asíncrona', async () => {
    const f = await fixture();
    const change = () => {
      let n = 0;
      return () => (++n === 1 ? now() : f.offer.challenge.expiresAt);
    };
    await expect(
      createAdminEnrollmentOffer(f.offer.challenge, f.host.privateKey, change()),
    ).rejects.toThrow();
    await expect(
      sealAdminEnrollmentResponse(f.offer, f.pins, f.response, change()),
    ).rejects.toThrow();
    const box = await sealAdminEnrollmentResponse(f.offer, f.pins, f.response, now);
    expect(
      await unsealAdminEnrollmentResponse(f.offer, f.privateKey, box, f.pins, change()),
    ).toBeNull();
  });
  it.each(['host', 'peer'] as const)(
    'deniega el uso de la identidad de firma %s como efímera aunque el GCM sea válido',
    async (source) => {
      const f = await fixture();
      const envelope = referenceEnvelope(f.offer, JSON.stringify(f.response), f[source].privateKey);
      expect(
        await unsealAdminEnrollmentResponse(f.offer, f.privateKey, envelope, f.pins, now),
      ).toBeNull();
    },
  );
  it('una privada ECDH exportable no se admite para abrir el sobre', async () => {
    const f = await fixture();
    const p = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ]);
    const wire = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey)));
    const offer = {
      ...f.offer,
      hostEphemeralKey: wire,
      signature: toBase64Url(
        sign(f.host.privateKey, 'luxy.admin.enroll.transport.v1', [
          '1',
          f.offer.challenge.id,
          f.offer.challenge.signature,
          wire,
        ]),
      ),
    };
    const envelope = referenceEnvelope(offer, JSON.stringify(f.response));
    expect(
      await unsealAdminEnrollmentResponse(offer, p.privateKey, envelope, f.pins, now),
    ).toBeNull();
  });
  it('el descifrado no otorga ningún rol si la firma de la respuesta no es auténtica', async () => {
    const f = await fixture();
    const wrong = { ...f.response, pairSignature: flip(f.response.pairSignature) };
    const box = await sealAdminEnrollmentResponse(f.offer, f.pins, wrong, now);
    const plain = await unsealAdminEnrollmentResponse(f.offer, f.privateKey, box, f.pins, now);
    expect(plain).toEqual(wrong);
    expect(await f.issuer.check(plain, () => f.pins)).toBeNull();
  });
});
