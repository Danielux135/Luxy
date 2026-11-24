import { z } from 'zod';
import { adminEnrollmentEnvelopeSchema, adminEnrollmentOfferSchema } from '@luxy/remote-crypto';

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

type Operation = z.infer<typeof mailboxRequestSchema>;
type Publication = Extract<Operation, { op: 'publish' }>;
type Answer = Extract<Operation, { op: 'reply' }>['reply'];
interface MailboxRecord {
  id: string;
  expiresAt: number;
  issuedAt: number;
  challenge: Publication['challenge'] | null;
  reply: Answer | null;
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}
const key = 'enrollment';

/** Una sola ceremonia por par. Sólo el Worker autenticado tiene acceso al binding. */
export class RemoteEnrollmentMailbox {
  constructor(private readonly ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/exchange')
      return json(null, 404);
    const parsed = mailboxRequestSchema.safeParse(await request.json());
    if (!parsed.success) return json(null, 400);
    const op = parsed.data;
    return this.ctx.storage.transaction(async (tx) => {
      const saved = await tx.get<MailboxRecord>(key);
      const now = Date.now();
      const live = saved && saved.expiresAt > now ? saved : null;
      if (op.op === 'read') {
        const packet = live?.challenge
          ? { id: live.id, expiresAt: live.expiresAt, challenge: live.challenge, reply: live.reply }
          : null;
        return json({ packet });
      }
      const conflict = () => json({ error: { code: 'conflict' } }, 409);
      if (op.op === 'publish') {
        const { issuedAt, expiresAt, id } = op.challenge.challenge;
        if (op.id !== id || expiresAt !== op.expiresAt || now < issuedAt || now >= expiresAt)
          return conflict();
        if (live?.id === id && JSON.stringify(live.challenge) === JSON.stringify(op.challenge))
          return json({ ok: true });
        if (live && (live.challenge || live.issuedAt >= issuedAt)) return conflict();
        await tx.put(key, {
          id,
          issuedAt,
          expiresAt,
          challenge: op.challenge,
          reply: null,
        } satisfies MailboxRecord);
        await tx.setAlarm(expiresAt);
        return json({ ok: true });
      }
      if (!live || live.id !== op.id) return conflict();
      if (op.op === 'clear') {
        // Conservar sólo el identificador y el plazo impide resucitar una publicación cancelada.
        await tx.put(key, { ...live, challenge: null, reply: null } satisfies MailboxRecord);
      } else {
        if (op.reply.id !== live.id || !live.challenge) return conflict();
        if (live.reply)
          return JSON.stringify(live.reply) === JSON.stringify(op.reply)
            ? json({ ok: true })
            : conflict();
        await tx.put(key, { ...live, reply: op.reply } satisfies MailboxRecord);
      }
      return json({ ok: true });
    });
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.transaction(async (tx) => {
      const current = await tx.get<MailboxRecord>(key);
      if (!current) return;
      if (current.expiresAt <= Date.now()) await tx.delete(key);
      else await tx.setAlarm(current.expiresAt);
    });
  }
}
