import { z } from 'zod';
import { capabilitySchema } from './capabilities.js';
import { remoteAccessChallengeSchema, remoteAccessProofSchema } from './remote-access.js';
import { SESSION_MODES, sessionRequestSchema } from './session.js';
import { MAX_SIGNALING_BYTES, signalingMessageSchema } from './signaling.js';

const uuid = z.string().uuid();
export const REMOTE_SOCKET_PROTOCOL = 'luxy-remote-v1';
export const REALTIME_TICKET_TTL_MS = 45_000;
const SIGNAL_MAX_AGE_MS = 120_000;
export const remoteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const realtimeTicketRequestSchema = z
  .object({ peerDeviceId: uuid, sessionId: uuid.nullable() })
  .strict();
export const remoteEndpointSchema = realtimeTicketRequestSchema
  .extend({
    self: uuid,
    role: z.enum(['host', 'controller']),
  })
  .strict();
export type RemoteEndpoint = z.infer<typeof remoteEndpointSchema>;
export const realtimeTicketSchema = remoteEndpointSchema
  .extend({
    url: z
      .string()
      .url()
      .refine((value) => {
        const u = new URL(value);
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
        return (
          (u.protocol === 'wss:' || (local && u.protocol === 'ws:')) &&
          /^\/api\/remote\/signaling\/socket\/[a-f0-9]{64}$/.test(u.pathname) &&
          !u.username &&
          !u.password &&
          !u.search &&
          !u.hash
        );
      }),
    token: remoteTokenSchema,
    expiresAt: z.number().int().positive(),
  })
  .strict();
export type RealtimeTicket = z.infer<typeof realtimeTicketSchema>;

export function realtimeTopic(ids: RemoteEndpoint): string {
  const host = ids.role === 'host' ? ids.self : ids.peerDeviceId;
  const controller = ids.role === 'controller' ? ids.self : ids.peerDeviceId;
  return ['luxy-remote-v1', host, controller, ids.sessionId ?? 'invite'].join(':');
}

const sdp = z
  .object({
    role: z.enum(['offer', 'answer']),
    sessionId: uuid,
    sdp: z
      .string()
      .min(1)
      .max(64 * 1024),
    signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
  })
  .strict();
const ice = z
  .object({
    candidate: z.string().max(1024),
    sdpMid: z.string().max(64).nullable(),
    sdpMLineIndex: z.number().int().min(0).max(64).nullable(),
  })
  .strict();
const status = z
  .string()
  .max(64)
  .regex(/^[a-z_]+$/);
const accept = z.object({ granted: z.array(capabilitySchema).min(1).max(8) }).strict();
const deny = z.object({ reason: status }).strict();
const end = z.object({ cause: status }).strict();
// Un visor antiguo podía omitir el modo, pero la optativa de alta requiere declararlo expresamente.
const inboxRequest = sessionRequestSchema.extend({ mode: z.enum(SESSION_MODES).optional() }).strict()
  .refine(request => !request.rememberable || request.mode === 'attended');

export function allowedSignal(raw: unknown, sender: RemoteEndpoint) {
  const parsed = signalingMessageSchema.strict().safeParse(raw);
  if (!parsed.success) return null;
  const msg = parsed.data;
  if (msg.from !== sender.self || Math.abs(Date.now() - msg.ts) > SIGNAL_MAX_AGE_MS)
    return null;
  if (sender.sessionId === null) {
    if (sender.role !== 'controller' || msg.kind !== 'session.request') return null;
    const result = inboxRequest.safeParse(msg.payload);
    return result.success && result.data.deviceId === sender.self
      ? msg
      : null;
  }
  if (msg.sessionId !== sender.sessionId) return null;
  switch (msg.kind) {
    case 'session.challenge': {
      const challenge = remoteAccessChallengeSchema.safeParse(msg.payload);
      return sender.role === 'host' && challenge.success &&
        challenge.data.sessionId === msg.sessionId && challenge.data.hostId === sender.self &&
        challenge.data.peerId === sender.peerDeviceId ? msg : null;
    }
    case 'session.proof': {
      const proof = remoteAccessProofSchema.safeParse(msg.payload);
      return sender.role === 'controller' && proof.success && proof.data.sessionId === msg.sessionId ? msg : null;
    }
    case 'sdp.offer':
    case 'sdp.answer': {
      const role = sender.role === 'host' ? 'offer' : 'answer';
      const result = sdp.safeParse(msg.payload);
      return msg.kind === 'sdp.' + role &&
        result.success &&
        result.data.role === role &&
        result.data.sessionId === msg.sessionId
        ? msg
        : null;
    }
    case 'ice.candidate':
      return ice.safeParse(msg.payload).success ? msg : null;
    case 'session.accept':
      return sender.role === 'host' && accept.safeParse(msg.payload).success ? msg : null;
    case 'session.deny':
      return sender.role === 'host' && deny.safeParse(msg.payload).success ? msg : null;
    case 'session.end':
      return end.safeParse(msg.payload).success ? msg : null;
    default:
      return null;
  }
}

export const remoteFrameSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('refresh'), token: remoteTokenSchema }).strict(),
  z
    .object({
      op: z.literal('signal'),
      ref: z.number().int().positive().safe(),
      message: signalingMessageSchema.strict(),
    })
    .strict(),
]);
export function parseRemoteFrame(raw: unknown): unknown {
  if (
    typeof raw !== 'string' ||
    raw.length > MAX_SIGNALING_BYTES ||
    new TextEncoder().encode(raw).length > MAX_SIGNALING_BYTES
  )
    return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
