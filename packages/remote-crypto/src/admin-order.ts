import { z } from 'zod';
import { fromBase64Url, publicKeyOf, sign, toBase64Url, verify } from './identity.js';
import {
  adminCutGrantSchema,
  adminIdSchema,
  adminNonceSchema,
  adminPinsSchema,
  adminPublicKeySchema,
  adminSignatureSchema,
  adminTimeSchema,
  sameAdminEnrollmentPins,
  type AdminCutGrant,
  type AdminEnrollmentPins,
} from './admin-enrollment.js';
import { localFactorAssertionSchema } from './webauthn-diagnostic.js';
import { AdminAttemptSlot, verifyAdministrativeProof } from './admin-attempt.js';

const hostContext = 'luxy.admin.order.host.v1';
export const ADMIN_ORDER_RESPONSE_CONTEXT = 'luxy.admin.order.peer.v1';
const ttl = 60_000;
const device = adminIdSchema;
const devices = { adminId: device, targetId: device };
export const adminOrderIntentSchema = z
  .discriminatedUnion('action', [
    z.object({ ...devices, action: z.literal('cut'), sessionId: device }).strict(),
    z.object({ ...devices, action: z.literal('revoke'), sessionId: z.null() }).strict(),
  ])
  .refine((i) => i.adminId !== i.targetId);
export type AdminOrderIntent = z.infer<typeof adminOrderIntentSchema>;

const challengeBody = adminPinsSchema.extend({
  version: z.literal(1),
  purpose: z.literal('attended_admin_order'),
  id: device,
  nonce: adminNonceSchema,
  grantId: device,
  targetId: device,
  targetKey: adminPublicKeySchema,
  action: z.enum(['cut', 'revoke']),
  sessionId: device.nullable(),
  issuedAt: adminTimeSchema,
  expiresAt: adminTimeSchema,
});
export const adminOrderChallengeSchema = challengeBody
  .extend({ signature: adminSignatureSchema })
  .strict()
  .refine(
    (c) =>
      new Set([c.hostId, c.peerId, c.targetId]).size === 3 &&
      new Set([c.hostKey, c.peerKey, c.targetKey]).size === 3 &&
      (c.action === 'cut') === (c.sessionId !== null) &&
      c.expiresAt - c.issuedAt === ttl,
  );
export type AdminOrderChallenge = z.infer<typeof adminOrderChallengeSchema>;
const responseBody = z
  .object({ version: z.literal(1), id: device, assertion: localFactorAssertionSchema })
  .strict();
export const adminOrderResponseSchema = responseBody
  .extend({ pairSignature: adminSignatureSchema })
  .strict();
export type AdminOrderResponse = z.infer<typeof adminOrderResponseSchema>;

export interface AdminOrderAuthority {
  grant: AdminCutGrant;
  targetId: string;
  targetKey: string;
  activeSessionId: string | null;
}
type Lookup = (intent: AdminOrderIntent) => AdminOrderAuthority | null;
export interface VerifiedAdminOrder {
  readonly challenge: AdminOrderChallenge;
  /** Llamar en el mismo turno síncrono que el primer efecto de la orden. */
  consume(): boolean;
}

function challengeParts(c: z.infer<typeof challengeBody>): string[] {
  return [
    String(c.version),
    c.purpose,
    c.id,
    c.nonce,
    c.hostId,
    c.hostKey,
    c.peerId,
    c.peerKey,
    c.gatewayOrigin,
    c.controllerOrigin,
    c.grantId,
    c.targetId,
    c.targetKey,
    c.action,
    c.sessionId ?? '',
    String(c.issuedAt),
    String(c.expiresAt),
  ];
}

export function verifyAdminOrderChallenge(
  raw: unknown,
  pins: AdminEnrollmentPins,
  now = Date.now(),
): AdminOrderChallenge | null {
  const parsed = adminOrderChallengeSchema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;
  // Sin margen de reloj: los dos llamadores (admin-order-receipt) pasan now = issuedAt, así
  // que este control nunca compara con el reloj de otro equipo.
  if (!sameAdminEnrollmentPins(c, pins) || !(now >= c.issuedAt && now < c.expiresAt)) return null;
  return verify(
    fromBase64Url(pins.hostKey),
    hostContext,
    challengeParts(c),
    fromBase64Url(c.signature),
  )
    ? c
    : null;
}

export function adminOrderResponseParts(
  c: AdminOrderChallenge,
  response: z.infer<typeof responseBody>,
): string[] {
  const a = response.assertion;
  return [
    c.signature,
    String(response.version),
    response.id,
    a.credentialId,
    a.clientDataJSON,
    a.authenticatorData,
    a.signature,
  ];
}

interface Attempt {
  challenge: AdminOrderChallenge;
  intent: AdminOrderIntent;
  grant: AdminCutGrant;
}
export class AdminOrderVerifier {
  private readonly attempts: AdminAttemptSlot<Attempt>;
  constructor(
    private readonly lookup: Lookup,
    private readonly wallNow: () => number = Date.now,
    monotonicNow: () => number = () => performance.now(),
  ) {
    this.attempts = new AdminAttemptSlot(wallNow, monotonicNow);
  }
  cancel(): void {
    this.attempts.cancel();
  }

  private authority(intent: AdminOrderIntent): AdminOrderAuthority | null {
    const a = this.lookup({ ...intent });
    if (
      !a ||
      a.targetId !== intent.targetId ||
      !adminPublicKeySchema.safeParse(a.targetKey).success ||
      (intent.action === 'cut' && a.activeSessionId !== intent.sessionId)
    )
      return null;
    const parsed = adminCutGrantSchema.safeParse(a.grant);
    if (!parsed.success) return null;
    const grant = parsed.data;
    if (
      grant.peerId !== intent.adminId ||
      new Set([grant.peerId, grant.hostId, intent.targetId]).size !== 3 ||
      new Set([grant.peerKey, grant.hostKey, a.targetKey]).size !== 3
    )
      return null;
    return { ...a, grant };
  }

  issue(raw: AdminOrderIntent, hostPrivateKey: Uint8Array): AdminOrderChallenge {
    this.cancel();
    const intent = adminOrderIntentSchema.parse(raw),
      a = this.authority(intent);
    if (!a || toBase64Url(publicKeyOf(hostPrivateKey)) !== a.grant.hostKey)
      throw new Error('Este host no autoriza la orden indicada.');
    const g = a.grant,
      issuedAt = this.wallNow();
    const body = {
      version: 1 as const,
      purpose: 'attended_admin_order' as const,
      id: crypto.randomUUID(),
      nonce: toBase64Url(crypto.getRandomValues(new Uint8Array(32))),
      issuedAt,
      expiresAt: issuedAt + ttl,
      hostId: g.hostId,
      hostKey: g.hostKey,
      peerId: g.peerId,
      peerKey: g.peerKey,
      gatewayOrigin: g.gatewayOrigin,
      controllerOrigin: g.controllerOrigin,
      grantId: g.grantId,
      targetId: a.targetId,
      targetKey: a.targetKey,
      action: intent.action,
      sessionId: intent.sessionId,
    };
    const challenge = adminOrderChallengeSchema.parse({
      ...body,
      signature: toBase64Url(sign(hostPrivateKey, hostContext, challengeParts(body))),
    });
    this.attempts.issue(
      challenge.id,
      { challenge: { ...challenge }, intent, grant: g },
      issuedAt,
      ttl,
    );
    return challenge;
  }

  async check(raw: unknown): Promise<VerifiedAdminOrder | null> {
    const ref = z.object({ id: device }).safeParse(raw);
    if (!ref.success) return null;
    const entry = this.attempts.take(ref.data.id);
    if (!entry) return null;
    const parsed = adminOrderResponseSchema.safeParse(raw);
    if (!parsed.success) return null;
    const response = parsed.data;
    const { challenge: c, intent, grant } = entry.value;
    const valid = () => {
      try {
        if (!entry.live()) return false;
        const a = this.authority(intent);
        return (
          !!a &&
          a.targetKey === c.targetKey &&
          sameAdminEnrollmentPins(c, a.grant) &&
          grant.grantId === a.grant.grantId &&
          grant.credentialId === a.grant.credentialId &&
          grant.spki === a.grant.spki &&
          entry.live()
        );
      } catch {
        return false;
      }
    };
    if (!valid()) return null;
    const proved = await verifyAdministrativeProof(
      ADMIN_ORDER_RESPONSE_CONTEXT,
      adminOrderResponseParts(c, response),
      c.peerKey,
      response.pairSignature,
      c.controllerOrigin,
      c.nonce,
      grant,
      response.assertion,
    );
    if (!proved || !valid()) return null;
    let unused = true;
    return {
      challenge: { ...c },
      consume() {
        if (!unused) return false;
        unused = false;
        return valid();
      },
    };
  }
}
