import { z } from 'zod';
import {
  canonicalPublicKey,
  fromBase64Url,
  publicKeyOf,
  sign,
  toBase64Url,
  verify,
} from './identity.js';
import { localFactorAssertionSchema, verifyLocalFactorAssertion } from './webauthn-diagnostic.js';

export const ADMIN_ENROLLMENT_ORIGIN = 'http://localhost:47831';
export const ADMIN_ENROLLMENT_RESPONSE_CONTEXT = 'luxy.admin.enroll.peer.v1';
const hostContext = 'luxy.admin.enroll.host.v1';
const ttl = 120_000;
const role = z.literal('cut_revoke');
const id = z
  .string()
  .uuid()
  .refine((value) => value === value.toLowerCase());
const time = z.number().int().min(0).max(8.64e15);
const encoded = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/)
    .refine((value) => {
      try {
        return toBase64Url(fromBase64Url(value)) === value;
      } catch {
        return false;
      }
    });
const nonce = encoded(43).refine((value) => value.length === 43);
const signature = encoded(86).refine((value) => value.length === 86);
const publicKey = z
  .string()
  .length(87)
  .refine((value) => canonicalPublicKey(value) === value);
const canonicalGateway = z
  .string()
  .max(512)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value;
    } catch {
      return false;
    }
  });
const pins = z
  .object({
    hostId: id,
    peerId: id,
    hostKey: publicKey,
    peerKey: publicKey,
    gatewayOrigin: canonicalGateway,
    controllerOrigin: z.literal(ADMIN_ENROLLMENT_ORIGIN),
  })
  .strict();

export {
  pins as adminPinsSchema,
  id as adminIdSchema,
  nonce as adminNonceSchema,
  signature as adminSignatureSchema,
  time as adminTimeSchema,
  publicKey as adminPublicKeySchema,
};

export interface AdminEnrollmentPins {
  hostId: string;
  peerId: string;
  hostKey: string;
  peerKey: string;
  gatewayOrigin: string;
  controllerOrigin: string;
}
const distinct = (p: AdminEnrollmentPins) => p.hostId !== p.peerId && p.hostKey !== p.peerKey;
function pinParts(p: AdminEnrollmentPins): string[] {
  return [p.hostId, p.peerId, p.hostKey, p.peerKey, p.gatewayOrigin, p.controllerOrigin];
}
export function sameAdminEnrollmentPins(a: AdminEnrollmentPins, b: AdminEnrollmentPins): boolean {
  const actual = pinParts(a);
  return pinParts(b).every((part, i) => part === actual[i]);
}

const challengeBody = pins.extend({
  version: z.literal(1),
  role,
  id,
  issuedAt: time,
  expiresAt: time,
  createChallenge: nonce,
  getChallenge: nonce,
});
export const adminEnrollmentChallengeSchema = challengeBody
  .extend({ signature })
  .strict()
  .refine(
    (value) =>
      distinct(value) &&
      value.expiresAt - value.issuedAt === ttl &&
      value.createChallenge !== value.getChallenge,
  );
export type AdminEnrollmentChallenge = z.infer<typeof adminEnrollmentChallengeSchema>;
export type AdminEnrollmentAssertion = z.infer<typeof localFactorAssertionSchema>;
const responseBody = z
  .object({
    version: z.literal(1),
    id,
    credentialId: encoded(1364),
    spki: encoded(256),
    assertion: localFactorAssertionSchema,
  })
  .strict();
export const adminEnrollmentResponseSchema = responseBody
  .extend({ pairSignature: signature })
  .strict();
export type AdminEnrollmentResponse = z.infer<typeof adminEnrollmentResponseSchema>;

const grantBody = pins.extend({
  role,
  grantId: id,
  credentialId: encoded(1364),
  spki: encoded(256),
});
// DER SubjectPublicKeyInfo para id-ecPublicKey + prime256v1 y punto sin comprimir de 65 bytes.
const spkiPrefix = [
  48, 89, 48, 19, 6, 7, 42, 134, 72, 206, 61, 2, 1, 6, 8, 42, 134, 72, 206, 61, 3, 1, 7, 3, 66, 0,
];
function factorKey(spki: string): string | null {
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
export const adminCutGrantSchema = grantBody.strict().refine((value) => {
  const factor = factorKey(value.spki);
  return distinct(value) && factor !== null && factor !== value.hostKey && factor !== value.peerKey;
});
export type AdminCutGrant = z.infer<typeof adminCutGrantSchema>;

function challengeParts(value: z.infer<typeof challengeBody>): string[] {
  return [
    String(value.version),
    value.role,
    value.id,
    ...pinParts(value),
    String(value.issuedAt),
    String(value.expiresAt),
    value.createChallenge,
    value.getChallenge,
  ];
}

export function verifyAdminEnrollmentChallenge(
  raw: unknown,
  expected: AdminEnrollmentPins,
  now = Date.now(),
): AdminEnrollmentChallenge | null {
  const parsed = adminEnrollmentChallengeSchema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;
  if (!sameAdminEnrollmentPins(c, expected) || !(now >= c.issuedAt && now < c.expiresAt))
    return null;
  return verify(
    fromBase64Url(expected.hostKey),
    hostContext,
    challengeParts(c),
    fromBase64Url(c.signature),
  )
    ? c
    : null;
}

/** La firma del par respalda la credencial pública y los bytes exactos de la aserción. */
export function adminEnrollmentResponseParts(
  challenge: AdminEnrollmentChallenge,
  proof: z.infer<typeof responseBody>,
): string[] {
  const a = proof.assertion;
  return [
    challenge.signature,
    String(proof.version),
    proof.id,
    proof.credentialId,
    proof.spki,
    a.credentialId,
    a.clientDataJSON,
    a.authenticatorData,
    a.signature,
  ];
}

type Attempt = { challenge: AdminEnrollmentChallenge; monotonicDeadline: number };

/** Alta manual por un host atendido. El rol sólo permite verificar futuras órdenes de corte o revocación. */
export class AdminEnrollment {
  private pending: Attempt | null = null;
  private generation = 0;
  constructor(
    private readonly wallNow: () => number = Date.now,
    private readonly monotonicNow: () => number = () => performance.now(),
  ) {}

  cancel(): void {
    this.pending = null;
    this.generation++;
  }

  issue(scope: AdminEnrollmentPins, hostPrivateKey: Uint8Array): AdminEnrollmentChallenge {
    this.cancel();
    const bound = pins.refine(distinct).parse(scope);
    if (toBase64Url(publicKeyOf(hostPrivateKey)) !== bound.hostKey)
      throw new Error('Identidad del host incoherente.');
    const issuedAt = this.wallNow(),
      monotonicDeadline = this.monotonicNow() + ttl;
    const random = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const body = {
      ...bound,
      version: 1 as const,
      role: 'cut_revoke' as const,
      id: crypto.randomUUID(),
      issuedAt,
      expiresAt: issuedAt + ttl,
      createChallenge: random(),
      getChallenge: random(),
    };
    const challenge = adminEnrollmentChallengeSchema.parse({
      ...body,
      signature: toBase64Url(sign(hostPrivateKey, hostContext, challengeParts(body))),
    });
    this.pending = { challenge: { ...challenge }, monotonicDeadline };
    return challenge;
  }

  async check(
    raw: unknown,
    current: () => AdminEnrollmentPins | null,
  ): Promise<AdminCutGrant | null> {
    const attempt = this.pending,
      generation = this.generation;
    this.pending = null;
    if (!attempt) return null;
    const c = attempt.challenge;
    const valid = () => {
      const now = this.wallNow(),
        present = current();
      return (
        this.generation === generation &&
        now >= c.issuedAt &&
        now < c.expiresAt &&
        this.monotonicNow() < attempt.monotonicDeadline &&
        present !== null &&
        sameAdminEnrollmentPins(c, present)
      );
    };
    try {
      const parsed = adminEnrollmentResponseSchema.safeParse(raw);
      if (!parsed.success || !valid()) return null;
      const response = parsed.data;
      if (response.id !== c.id) return null;
      if (
        !verify(
          fromBase64Url(c.peerKey),
          ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
          adminEnrollmentResponseParts(c, response),
          fromBase64Url(response.pairSignature),
        )
      )
        return null;
      const grant = adminCutGrantSchema.safeParse({
        role: c.role,
        grantId: c.id,
        hostId: c.hostId,
        peerId: c.peerId,
        hostKey: c.hostKey,
        peerKey: c.peerKey,
        gatewayOrigin: c.gatewayOrigin,
        controllerOrigin: c.controllerOrigin,
        credentialId: response.credentialId,
        spki: response.spki,
      });
      if (!grant.success) return null;
      // Sólo se acredita posesión con UP/UV bajo este reto. El instante de creación y el hardware
      // del autenticador no se acreditan. Las órdenes deberán usar el mismo credentialId y SPKI.
      const verified = await verifyLocalFactorAssertion(
        c.controllerOrigin,
        c.getChallenge,
        grant.data,
        response.assertion,
      );
      return verified && valid() ? grant.data : null;
    } catch {
      return null;
    }
  }
}
