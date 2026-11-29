import { z } from 'zod';
import { projectAliasSchema } from './schemas.js';
import { sealedEnvelopeSchema } from './vault.js';

export const STUDIO_TRASH_SNAPSHOT_BYTES = 8 * 1024 * 1024;
export const STUDIO_TRASH_CIPHERTEXT_MAX = 11_184_832;
const uuid = z.string().uuid();
const date = z.string().datetime({ offset: true });
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const snapshot = z
  .string()
  .min(1)
  .max(STUDIO_TRASH_SNAPSHOT_BYTES)
  .refine((text) => new TextEncoder().encode(text).length <= STUDIO_TRASH_SNAPSHOT_BYTES);
const cipher = (max: number) =>
  z
    .string()
    .min(22)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/);

export const studioTrashLabelSchema = sealedEnvelopeSchema
  .extend({
    version: z.literal(1),
    purpose: z.literal('studio.trash.label'),
    ciphertext: cipher(16_384),
  })
  .strict();
export const studioTrashEnvelopeSchema = sealedEnvelopeSchema
  .extend({
    version: z.literal(1),
    purpose: z.literal('studio.trash.snapshot'),
    ciphertext: cipher(STUDIO_TRASH_CIPHERTEXT_MAX),
  })
  .strict();

const entry = z.object({ trashId: uuid, conversationId: uuid, deletedAt: date, expiresAt: date });
export const studioTrashItemSchema = entry.extend({ label: studioTrashLabelSchema });
export const studioTrashPrepareRequestSchema = z
  .object({
    conversationId: uuid,
    projectAlias: projectAliasSchema.nullable(),
  })
  .strict();
export const studioTrashMoveRequestSchema = studioTrashPrepareRequestSchema
  .extend({
    trashId: uuid,
    digest,
    envelope: studioTrashEnvelopeSchema,
    label: studioTrashLabelSchema,
    confirmed: z.literal(true),
  })
  .strict();
export const studioTrashMoveResponseSchema = entry.extend({ status: z.literal('moved') });
export const studioTrashPrepareResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ready'), snapshot, digest }),
  studioTrashMoveResponseSchema,
]);
export const studioTrashListRequestSchema = z
  .object({
    cursor: uuid.nullable().optional(),
    limit: z.number().int().min(1).max(40).optional(),
  })
  .strict();
export const studioTrashListResponseSchema = z.object({
  status: z.literal('ok'),
  items: z.array(studioTrashItemSchema).max(40),
  nextCursor: uuid.nullable(),
});
export const studioTrashReadRequestSchema = z.object({ trashId: uuid }).strict();
export const studioTrashReadResponseSchema = studioTrashItemSchema.extend({
  status: z.literal('ready'),
  envelope: studioTrashEnvelopeSchema,
});
export const studioTrashRestoreRequestSchema = studioTrashReadRequestSchema
  .extend({ snapshot })
  .strict();
export const studioTrashRestoreResponseSchema = z.object({
  status: z.literal('restored'),
  conversationId: uuid,
});
