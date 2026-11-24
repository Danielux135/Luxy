import { z } from 'zod';
import {
  canonicalPublicKey,
  fromBase64Url,
  publicKeyOf,
  sign,
  toBase64Url,
  verify,
} from './identity.js';
import {
  adminEnrollmentChallengeSchema,
  adminEnrollmentResponseSchema,
  verifyAdminEnrollmentChallenge,
  type AdminEnrollmentChallenge,
  type AdminEnrollmentPins,
  type AdminEnrollmentResponse,
} from './admin-enrollment.js';

const offerContext = 'luxy.admin.enroll.transport.v1';
const cipherContext = 'luxy.admin.enroll.response-box.v1';
const maxPlaintextBytes = 16 * 1024;
const p256 = { name: 'ECDH', namedCurve: 'P-256' } as const;
const encoder = new TextEncoder();
const utf8 = new TextDecoder('utf-8', { fatal: true });
const ephemeralKey = z
  .string()
  .length(87)
  .refine((value) => canonicalPublicKey(value) === value);

function base64Bytes(min: number, max: number) {
  const maxChars = Math.ceil((max * 4) / 3);
  return z
    .string()
    .min(Math.ceil((min * 4) / 3))
    .max(maxChars)
    .regex(/^[A-Za-z0-9_-]+$/)
    .refine((text) => {
      if (text.length > maxChars) return false;
      try {
        const bytes = fromBase64Url(text);
        return bytes.length >= min && bytes.length <= max && toBase64Url(bytes) === text;
      } catch {
        return false;
      }
    });
}

export const adminEnrollmentOfferSchema = z
  .object({
    version: z.literal(1),
    challenge: adminEnrollmentChallengeSchema,
    hostEphemeralKey: ephemeralKey,
    signature: base64Bytes(64, 64),
  })
  .strict()
  .refine(
    (value) =>
      value.hostEphemeralKey !== value.challenge.hostKey &&
      value.hostEphemeralKey !== value.challenge.peerKey,
  );
export type AdminEnrollmentOffer = z.infer<typeof adminEnrollmentOfferSchema>;

export const adminEnrollmentEnvelopeSchema = z
  .object({
    version: z.literal(1),
    id: z.string().uuid(),
    peerEphemeralKey: ephemeralKey,
    iv: base64Bytes(12, 12),
    ciphertext: base64Bytes(17, maxPlaintextBytes + 16),
  })
  .strict();
export type AdminEnrollmentEnvelope = z.infer<typeof adminEnrollmentEnvelopeSchema>;

function offerParts(c: AdminEnrollmentChallenge, key: string): string[] {
  return ['1', c.id, c.signature, key];
}

export function verifyAdminEnrollmentOffer(
  raw: unknown,
  expected: AdminEnrollmentPins,
  now = Date.now(),
): AdminEnrollmentOffer | null {
  const parsed = adminEnrollmentOfferSchema.safeParse(raw);
  if (!parsed.success) return null;
  const offer = parsed.data;
  const challenge = verifyAdminEnrollmentChallenge(offer.challenge, expected, now);
  if (!challenge) return null;
  return verify(
    fromBase64Url(expected.hostKey),
    offerContext,
    offerParts(challenge, offer.hostEphemeralKey),
    fromBase64Url(offer.signature),
  )
    ? offer
    : null;
}

async function ephemeralPair() {
  const pair = await crypto.subtle.generateKey(p256, false, ['deriveBits']);
  const wire = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  return { privateKey: pair.privateKey, wire };
}

export async function createAdminEnrollmentOffer(
  challenge: AdminEnrollmentChallenge,
  hostIdentityPrivateKey: Uint8Array,
  now: () => number = Date.now,
): Promise<{ offer: AdminEnrollmentOffer; privateKey: CryptoKey }> {
  const c = verifyAdminEnrollmentChallenge(challenge, challenge, now());
  if (!c || toBase64Url(publicKeyOf(hostIdentityPrivateKey)) !== c.hostKey)
    throw new Error('Reto de alta no válido.');
  const pair = await ephemeralPair();
  const offer = {
    version: 1 as const,
    challenge: c,
    hostEphemeralKey: pair.wire,
    signature: toBase64Url(sign(hostIdentityPrivateKey, offerContext, offerParts(c, pair.wire))),
  };
  if (!verifyAdminEnrollmentOffer(offer, c, now()))
    throw new Error('La oferta de alta ha caducado.');
  return { offer, privateKey: pair.privateKey };
}

function validPeerEphemeral(offer: AdminEnrollmentOffer, peerEphemeralKey: string): boolean {
  return (
    peerEphemeralKey !== offer.hostEphemeralKey &&
    peerEphemeralKey !== offer.challenge.hostKey &&
    peerEphemeralKey !== offer.challenge.peerKey
  );
}

function context(offer: AdminEnrollmentOffer, peerEphemeralKey: string): Uint8Array<ArrayBuffer> {
  const c = offer.challenge;
  return encoder.encode(
    JSON.stringify([
      cipherContext,
      offer.version,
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
}

async function aesKey(
  privateKey: CryptoKey,
  otherPublicKey: string,
  usage: 'encrypt' | 'decrypt',
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  if (
    privateKey.type !== 'private' ||
    privateKey.extractable ||
    privateKey.algorithm.name !== 'ECDH'
  )
    throw new Error('Clave efímera no válida.');
  const remote = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(fromBase64Url(otherPublicKey)),
    p256,
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: remote }, privateKey, 256),
  );
  try {
    const source = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      source,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage],
    );
  } finally {
    shared.fill(0);
  }
}

export async function sealAdminEnrollmentResponse(
  offer: AdminEnrollmentOffer,
  expected: AdminEnrollmentPins,
  rawResponse: AdminEnrollmentResponse,
  now: () => number = Date.now,
): Promise<AdminEnrollmentEnvelope> {
  const checked = verifyAdminEnrollmentOffer(offer, expected, now());
  const response = adminEnrollmentResponseSchema.parse(rawResponse);
  if (!checked || response.id !== checked.challenge.id)
    throw new Error('La respuesta no corresponde a esta oferta.');
  const pair = await ephemeralPair();
  if (!validPeerEphemeral(checked, pair.wire)) throw new Error('Clave efímera no válida.');
  const associatedData = context(checked, pair.wire);
  const key = await aesKey(
    pair.privateKey,
    checked.hostEphemeralKey,
    'encrypt',
    Uint8Array.from(fromBase64Url(checked.signature)),
    associatedData,
  );
  const plaintext = encoder.encode(JSON.stringify(response));
  try {
    if (plaintext.length > maxPlaintextBytes)
      throw new Error('Respuesta de alta demasiado grande.');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: associatedData, tagLength: 128 },
      key,
      plaintext,
    );
    if (!verifyAdminEnrollmentOffer(checked, expected, now()))
      throw new Error('La oferta de alta ha caducado.');
    return {
      version: 1,
      id: checked.challenge.id,
      peerEphemeralKey: pair.wire,
      iv: toBase64Url(iv),
      ciphertext: toBase64Url(new Uint8Array(cipher)),
    };
  } finally {
    plaintext.fill(0);
  }
}

/** Sólo recupera el documento. El host aún debe canjearlo en AdminEnrollment.check y aprobar el alta localmente. */
export async function unsealAdminEnrollmentResponse(
  offer: AdminEnrollmentOffer,
  privateKey: CryptoKey,
  rawEnvelope: unknown,
  expected: AdminEnrollmentPins,
  now: () => number = Date.now,
): Promise<AdminEnrollmentResponse | null> {
  try {
    const checked = verifyAdminEnrollmentOffer(offer, expected, now());
    const parsed = adminEnrollmentEnvelopeSchema.safeParse(rawEnvelope);
    if (!checked || !parsed.success) return null;
    const envelope = parsed.data;
    if (
      envelope.id !== checked.challenge.id ||
      !validPeerEphemeral(checked, envelope.peerEphemeralKey)
    )
      return null;
    const associatedData = context(checked, envelope.peerEphemeralKey);
    const key = await aesKey(
      privateKey,
      envelope.peerEphemeralKey,
      'decrypt',
      Uint8Array.from(fromBase64Url(checked.signature)),
      associatedData,
    );
    const plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: Uint8Array.from(fromBase64Url(envelope.iv)),
          additionalData: associatedData,
          tagLength: 128,
        },
        key,
        Uint8Array.from(fromBase64Url(envelope.ciphertext)),
      ),
    );
    try {
      const response = adminEnrollmentResponseSchema.safeParse(JSON.parse(utf8.decode(plaintext)));
      if (
        !response.success ||
        response.data.id !== checked.challenge.id ||
        !verifyAdminEnrollmentOffer(checked, expected, now())
      )
        return null;
      return response.data;
    } finally {
      plaintext.fill(0);
    }
  } catch {
    return null;
  }
}
