import { z } from 'zod';
import { fromBase64Url, sign, toBase64Url, verify } from './identity.js';

const context = 'luxy.receipt.local-cut.v1';
const id = z.string().uuid();
const body = z
  .object({
    version: z.literal(1),
    origin: z.literal('local_attended'),
    action: z.literal('cut'),
    hostId: id,
    peerId: id,
    sessionId: id,
    at: z.number().int().min(0).max(8.64e15),
    input: z.enum(['no_control', 'clear', 'pending', 'unknown']),
    capture: z.enum(['closed', 'unknown']),
  })
  .strict();

type Body = z.infer<typeof body>;
export type LocalCutReceiptFields = Omit<Body, 'version' | 'origin' | 'action'>;

function distinctDevices(value: Body): boolean {
  return value.hostId.toLowerCase() !== value.peerId.toLowerCase();
}

// 64 bytes P1363 en base64url canónico sin relleno.
export const localCutReceiptSchema = body
  .extend({
    signature: z
      .string()
      .length(86)
      .regex(/^[A-Za-z0-9_-]{85}[AQgw]$/),
  })
  .strict()
  .refine(distinctDevices);
export type LocalCutReceipt = z.infer<typeof localCutReceiptSchema>;

function parts(value: Body): string[] {
  return [
    String(value.version),
    value.origin,
    value.action,
    value.hostId,
    value.peerId,
    value.sessionId,
    String(value.at),
    value.input,
    value.capture,
  ];
}

export function signLocalCutReceipt(
  fields: LocalCutReceiptFields,
  hostPrivateKey: Uint8Array,
): LocalCutReceipt {
  const value = body.refine(distinctDevices).parse({
    ...fields,
    version: 1,
    origin: 'local_attended',
    action: 'cut',
  });
  return { ...value, signature: toBase64Url(sign(hostPrivateKey, context, parts(value))) };
}

/** El par y la clave se leen del emparejamiento local; un SID conocido se exige literalmente. */
export function verifyLocalCutReceipt(
  raw: unknown,
  expected: { hostId: string; peerId: string; hostKey: Uint8Array; sessionId: string | null },
): LocalCutReceipt | null {
  const parsed = localCutReceiptSchema.safeParse(raw);
  if (!parsed.success) return null;
  const receipt = parsed.data;
  if (
    receipt.hostId !== expected.hostId ||
    receipt.peerId !== expected.peerId ||
    (expected.sessionId !== null && receipt.sessionId !== expected.sessionId)
  )
    return null;
  return verify(expected.hostKey, context, parts(receipt), fromBase64Url(receipt.signature))
    ? receipt
    : null;
}
