import { z } from 'zod';
import {
  adminEnrollmentEnvelopeSchema,
  adminEnrollmentOfferSchema,
  adminRequestSchema,
  adminRequestSeenSchema,
} from '@luxy/remote-crypto';
import { clockReached } from '@luxy/remote-protocol';

const pair = z.string().uuid().toLowerCase();
const fields = { peerDeviceId: pair };
export const mailboxRequestSchema = z.discriminatedUnion('op', [
  z.object({ ...fields, op: z.literal('read') }).strict(),
  z
    .object({
      ...fields,
      op: z.literal('publish'),
      id: pair,
      expiresAt: z.number().int(),
      challenge: adminEnrollmentOfferSchema,
    })
    .strict(),
  z
    .object({ ...fields, op: z.literal('reply'), id: pair, reply: adminEnrollmentEnvelopeSchema })
    .strict(),
  z.object({ ...fields, op: z.literal('clear'), id: pair }).strict(),
]);

export const adminRequestBoxSchema = z.discriminatedUnion('op', [
  z.object({ ...fields, op: z.literal('read') }).strict(),
  z.object({ ...fields, op: z.literal('publish'), request: adminRequestSchema }).strict(),
  z.object({ ...fields, op: z.literal('seen'), id: pair, seen: adminRequestSeenSchema }).strict(),
  z.object({ ...fields, op: z.literal('clear'), id: pair }).strict(),
]);

type Operation = z.infer<typeof mailboxRequestSchema>;
type Notice = z.infer<typeof adminRequestBoxSchema>;
type RequestData = z.infer<typeof adminRequestSchema>;
type Seen = z.infer<typeof adminRequestSeenSchema>;
type Publication = Extract<Operation, { op: 'publish' }>;
type Answer = Extract<Operation, { op: 'reply' }>['reply'];
interface MailboxRecord {
  id: string;
  expiresAt: number;
  issuedAt: number;
  challenge: Publication['challenge'] | RequestData | null;
  reply: Answer | Seen | null;
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}
const key = 'enrollment';
const cancelledKey = 'cancelled-request-ids';
type Cancelled = { id: string; until: number };

/** Una sola ceremonia por par. Sólo el Worker autenticado tiene acceso al binding. */
export class RemoteEnrollmentMailbox {
  constructor(private readonly ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST' || (path !== '/exchange' && path !== '/request'))
      return json(null, 404);
    const notice = path === '/request';
    const body: unknown = await request.json();
    const parsed = notice
      ? adminRequestBoxSchema.safeParse(body)
      : mailboxRequestSchema.safeParse(body);
    if (!parsed.success) return json(null, 400);
    const op: Operation | Notice = parsed.data;
    return this.ctx.storage.transaction(async (tx) => {
      const saved = await tx.get<MailboxRecord>(key);
      const now = Date.now();
      const live = saved && saved.expiresAt > now ? saved : null;
      const conflict = () => json({ error: { code: 'conflict' } }, 409);
      if (op.op === 'read') {
        if (!live?.challenge) return json({ packet: null });
        const packet = notice
          ? { request: live.challenge, seen: live.reply }
          : {
              id: live.id,
              expiresAt: live.expiresAt,
              challenge: live.challenge,
              reply: live.reply,
            };
        return json({ packet });
      }
      if (notice && (op.op === 'publish' || op.op === 'clear')) {
        const marks = ((await tx.get<Cancelled[]>(cancelledKey)) ?? []).filter(
          (mark) => mark.until > now,
        );
        if (op.op === 'clear') {
          if (!marks.some((mark) => mark.id === op.id)) {
            if (marks.length >= 16)
              return json({ error: { code: 'too_many_pending_cancellations' } }, 429);
            marks.push({ id: op.id, until: now + 120_000 });
          }
          // Cancelar B durante A debe proteger también frente a un POST de B aún en vuelo.
          await tx.put(cancelledKey, marks);
          if (live?.id === op.id) await tx.delete(key);
          await tx.setAlarm(
            Math.min(live?.expiresAt ?? Infinity, ...marks.map((mark) => mark.until)),
          );
          return json({ ok: true });
        }
        if ('request' in op && marks.some((mark) => mark.id === op.request.id)) return conflict();
      }
      if (op.op === 'publish') {
        const item = 'request' in op ? op.request : op.challenge;
        const { issuedAt, expiresAt, id } = 'challenge' in item ? item.challenge : item;
        if (
          ('id' in op && (op.id !== id || op.expiresAt !== expiresAt)) ||
          !clockReached(now, issuedAt) ||
          now >= expiresAt
        )
          return conflict();
        if (live?.id === id && JSON.stringify(live.challenge) === JSON.stringify(item))
          return json({ ok: true });
        if (live && (live.id === id || live.challenge || live.issuedAt >= issuedAt))
          return conflict();
        await tx.put(key, {
          id,
          issuedAt,
          expiresAt,
          challenge: item,
          reply: null,
        } satisfies MailboxRecord);
        await tx.setAlarm(expiresAt);
        return json({ ok: true });
      }
      if (!live || live.id !== op.id) return conflict();
      if (op.op === 'clear') {
        await tx.put(key, { ...live, challenge: null, reply: null } satisfies MailboxRecord);
      } else {
        if (!live.challenge) return conflict();
        const answer = op.op === 'seen' ? op.seen : op.reply;
        if ('requestId' in answer) {
          if (
            answer.requestId !== live.id ||
            !('purpose' in live.challenge) ||
            answer.requestSignature !== live.challenge.signature ||
            !clockReached(answer.seenAt, live.issuedAt) ||
            !clockReached(now, answer.seenAt)
          )
            return conflict();
        } else if (answer.id !== live.id) return conflict();
        if (live.reply) {
          // Una lectura repetida de la misma petición conserva el primer acuse firmado.
          return op.op === 'seen' || JSON.stringify(live.reply) === JSON.stringify(answer)
            ? json({ ok: true })
            : conflict();
        }
        await tx.put(key, { ...live, reply: answer } satisfies MailboxRecord);
      }
      return json({ ok: true });
    });
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.transaction(async (tx) => {
      const current = await tx.get<MailboxRecord>(key);
      const now = Date.now();
      const storedMarks = await tx.get<Cancelled[]>(cancelledKey);
      const marks = (storedMarks ?? []).filter((mark) => mark.until > now);
      if (storedMarks && marks.length !== storedMarks.length) {
        if (marks.length) await tx.put(cancelledKey, marks);
        else await tx.delete(cancelledKey);
      }
      if (current && current.expiresAt <= now) await tx.delete(key);
      const next = Math.min(
        current && current.expiresAt > now ? current.expiresAt : Infinity,
        ...marks.map((mark) => mark.until),
      );
      if (Number.isFinite(next)) await tx.setAlarm(next);
    });
  }
}
