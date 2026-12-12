import { z } from 'zod';
import { clockReached } from '@luxy/remote-protocol';
import { canonicalPublicKey, fromBase64Url, sign, toBase64Url, verify } from './identity.js';
import { signWebCrypto } from './web-signature.js';
import { ADMIN_ENROLLMENT_ORIGIN, type AdminEnrollmentPins } from './admin-enrollment.js';

const announce = 'luxy.admin.request.announce.v1';
const seen = 'luxy.admin.request.seen.v1';
const lifetime = 120_000;
const uuid = z
  .string()
  .uuid()
  .refine((value) => value === value.toLowerCase());
const time = z.number().int().positive().safe();
const signature = z
  .string()
  .length(86)
  .regex(/^[A-Za-z0-9_-]+$/)
  .refine((value) => {
    try {
      return toBase64Url(fromBase64Url(value)) === value;
    } catch {
      return false;
    }
  });
const requestBody = z.object({
  version: z.literal(1),
  purpose: z.literal('ask_admin_challenge'),
  id: uuid,
  hostId: uuid,
  adminId: uuid,
  gatewayOrigin: z
    .string()
    .url()
    .max(512)
    .refine((value) => {
      try {
        const u = new URL(value);
        return u.protocol === 'https:' && u.origin === value;
      } catch {
        return false;
      }
    }),
  targetId: uuid,
  action: z.enum(['cut', 'revoke']),
  issuedAt: time,
  expiresAt: time,
});
export const adminRequestSchema = requestBody
  .extend({ signature })
  .strict()
  .refine(
    (r) =>
      r.expiresAt - r.issuedAt === lifetime &&
      new Set([r.hostId, r.adminId, r.targetId]).size === 3,
  );
export type AdminRequest = z.infer<typeof adminRequestSchema>;
export const adminRequestSeenSchema = z
  .object({
    version: z.literal(1),
    purpose: z.literal('admin_request_seen'),
    requestId: uuid,
    requestSignature: signature,
    seenAt: time,
    signature,
  })
  .strict();
export type AdminRequestSeen = z.infer<typeof adminRequestSeenSchema>;

function parts(r: z.infer<typeof requestBody>, p: AdminEnrollmentPins): string[] {
  return [
    r.id,
    r.hostId,
    r.adminId,
    r.gatewayOrigin,
    r.targetId,
    r.action,
    String(r.issuedAt),
    String(r.expiresAt),
    p.hostKey,
    p.peerKey,
    p.controllerOrigin,
  ];
}
function ackParts(r: AdminRequest, p: AdminEnrollmentPins, at: number): string[] {
  return [...parts(r, p), r.signature, String(at)];
}
function matches(r: AdminRequest, p: AdminEnrollmentPins): boolean {
  return (
    r.hostId === p.hostId &&
    r.adminId === p.peerId &&
    r.gatewayOrigin === p.gatewayOrigin &&
    p.controllerOrigin === ADMIN_ENROLLMENT_ORIGIN &&
    p.hostKey !== p.peerKey &&
    canonicalPublicKey(p.hostKey) === p.hostKey &&
    canonicalPublicKey(p.peerKey) === p.peerKey
  );
}

export function verifyAdminRequest(
  raw: unknown,
  pins: AdminEnrollmentPins,
  now = Date.now(),
): AdminRequest | null {
  const value = adminRequestSchema.safeParse(raw);
  if (!value.success) return null;
  const r = value.data;
  return matches(r, pins) &&
    clockReached(now, r.issuedAt) &&
    now < r.expiresAt &&
    verify(fromBase64Url(pins.peerKey), announce, parts(r, pins), fromBase64Url(r.signature))
    ? r
    : null;
}

export async function createAdminRequest(
  pins: AdminEnrollmentPins,
  targetId: string,
  action: AdminRequest['action'],
  privateKey: CryptoKey,
): Promise<AdminRequest> {
  const issuedAt = Date.now();
  const r = requestBody.parse({
    version: 1,
    purpose: 'ask_admin_challenge',
    id: crypto.randomUUID(),
    hostId: pins.hostId,
    adminId: pins.peerId,
    gatewayOrigin: pins.gatewayOrigin,
    targetId,
    action,
    issuedAt,
    expiresAt: issuedAt + lifetime,
  });
  const result = verifyAdminRequest(
    { ...r, signature: toBase64Url(await signWebCrypto(privateKey, announce, parts(r, pins))) },
    pins,
  );
  if (!result) throw new Error('No se pudo preparar la petición para ese aparato.');
  return result;
}

/** Acuse de lectura. Ni la solicitud ni su acuse autorizan una operación. */
export function signAdminRequestSeen(
  request: AdminRequest,
  pins: AdminEnrollmentPins,
  hostPrivateKey: Uint8Array,
): AdminRequestSeen {
  const seenAt = Date.now();
  if (!verifyAdminRequest(request, pins, seenAt))
    throw new Error('Petición caducada o ajena al par.');
  const ack = {
    version: 1 as const,
    purpose: 'admin_request_seen' as const,
    requestId: request.id,
    requestSignature: request.signature,
    seenAt,
    signature: toBase64Url(sign(hostPrivateKey, seen, ackParts(request, pins, seenAt))),
  };
  if (!verifyAdminRequestSeen(ack, request, pins, seenAt))
    throw new Error('La clave del host ha cambiado.');
  return ack;
}

export function verifyAdminRequestSeen(
  raw: unknown,
  request: AdminRequest,
  pins: AdminEnrollmentPins,
  now = Date.now(),
): boolean {
  const value = adminRequestSeenSchema.safeParse(raw);
  if (!value.success || !verifyAdminRequest(request, pins, now)) return false;
  const ack = value.data;
  return (
    ack.requestId === request.id &&
    ack.requestSignature === request.signature &&
    clockReached(ack.seenAt, request.issuedAt) &&
    clockReached(now, ack.seenAt) &&
    ack.seenAt < request.expiresAt &&
    verify(
      fromBase64Url(pins.hostKey),
      seen,
      ackParts(request, pins, ack.seenAt),
      fromBase64Url(ack.signature),
    )
  );
}
