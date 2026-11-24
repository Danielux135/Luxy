import { z } from 'zod';
import { fromBase64Url, publicKeyOf, sign, toBase64Url, verify } from './identity.js';
import {
  adminIdSchema,
  adminSignatureSchema,
  adminTimeSchema,
  type AdminEnrollmentPins,
} from './admin-enrollment.js';
import { verifyAdminOrderChallenge, type AdminOrderChallenge } from './admin-order.js';

const context = 'luxy.admin.order.receipt.v1';
const resultSchema = z
  .object({
    sessionId: adminIdSchema.nullable(),
    veto: z.literal('applied'),
    input: z.enum(['no_control', 'clear', 'pending', 'unknown', 'not_applicable']),
    capture: z.enum(['closed', 'unknown', 'not_applicable']),
    localRevocation: z.enum(['saved', 'pending', 'not_applicable']),
    gatewayRevocation: z.enum(['confirmed', 'pending', 'not_applicable']),
  })
  .strict();
export type AdminOrderResult = z.infer<typeof resultSchema>;
const body = z
  .object({
    version: z.literal(1),
    purpose: z.literal('attended_admin_result'),
    orderId: adminIdSchema,
    challengeSignature: adminSignatureSchema,
    grantId: adminIdSchema,
    hostId: adminIdSchema,
    adminId: adminIdSchema,
    targetId: adminIdSchema,
    action: z.enum(['cut', 'revoke']),
    sessionId: adminIdSchema.nullable(),
    at: adminTimeSchema,
    result: resultSchema,
  })
  .strict();
type Body = z.infer<typeof body>;

function consistent(b: Body): boolean {
  const r = b.result;
  if (new Set([b.adminId, b.hostId, b.targetId]).size !== 3) return false;
  if (
    (r.sessionId === null) !== (r.input === 'not_applicable') ||
    (r.sessionId === null) !== (r.capture === 'not_applicable')
  )
    return false;
  if (b.action === 'cut')
    return (
      b.sessionId !== null &&
      r.sessionId === b.sessionId &&
      r.localRevocation === 'not_applicable' &&
      r.gatewayRevocation === 'not_applicable'
    );
  return (
    b.sessionId === null &&
    r.localRevocation !== 'not_applicable' &&
    r.gatewayRevocation !== 'not_applicable'
  );
}
export const adminOrderReceiptSchema = body
  .extend({ signature: adminSignatureSchema })
  .strict()
  .refine(consistent);
export type AdminOrderReceipt = z.infer<typeof adminOrderReceiptSchema>;
function parts(b: Body): string[] {
  const r = b.result;
  return [
    String(b.version),
    b.purpose,
    b.orderId,
    b.challengeSignature,
    b.grantId,
    b.hostId,
    b.adminId,
    b.targetId,
    b.action,
    b.sessionId ?? '',
    String(b.at),
    r.sessionId ?? '',
    r.veto,
    r.input,
    r.capture,
    r.localRevocation,
    r.gatewayRevocation,
  ];
}
function fields(c: AdminOrderChallenge) {
  return {
    version: 1 as const,
    purpose: 'attended_admin_result' as const,
    orderId: c.id,
    challengeSignature: c.signature,
    grantId: c.grantId,
    hostId: c.hostId,
    adminId: c.peerId,
    targetId: c.targetId,
    action: c.action,
    sessionId: c.sessionId,
  };
}

/** Sólo el ejecutor local llama al firmante, tras observar el veto y los resultados efectivos. */
export function signAdminOrderReceipt(
  challenge: AdminOrderChallenge,
  result: AdminOrderResult,
  hostPrivateKey: Uint8Array,
  at = Date.now(),
): AdminOrderReceipt {
  const c = verifyAdminOrderChallenge(challenge, challenge, challenge.issuedAt);
  if (!c || toBase64Url(publicKeyOf(hostPrivateKey)) !== c.hostKey || at < c.issuedAt)
    throw new Error('El resultado no corresponde a la orden de este host.');
  const record = body.refine(consistent).parse({ ...fields(c), result, at });
  return { ...record, signature: toBase64Url(sign(hostPrivateKey, context, parts(record))) };
}

export function verifyAdminOrderReceipt(
  raw: unknown,
  challenge: AdminOrderChallenge,
  pins: AdminEnrollmentPins,
): AdminOrderReceipt | null {
  const c = verifyAdminOrderChallenge(challenge, pins, challenge.issuedAt);
  const parsed = adminOrderReceiptSchema.safeParse(raw);
  if (!c || !parsed.success) return null;
  const receipt = parsed.data;
  if (
    receipt.at < c.issuedAt ||
    receipt.orderId !== c.id ||
    receipt.challengeSignature !== c.signature ||
    receipt.hostId !== c.hostId ||
    receipt.adminId !== c.peerId ||
    receipt.targetId !== c.targetId ||
    receipt.grantId !== c.grantId ||
    receipt.action !== c.action ||
    receipt.sessionId !== c.sessionId
  )
    return null;
  return verify(
    fromBase64Url(pins.hostKey),
    context,
    parts(receipt),
    fromBase64Url(receipt.signature),
  )
    ? receipt
    : null;
}
