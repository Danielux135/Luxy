import { z } from 'zod';
import { sealedEnvelopeSchema } from './vault.js';
import { studioTrashListRequestSchema } from './studio-trash.js';

export const APP_TRASH_CHUNK_BYTES = 4 * 1024 * 1024 + 32;
export const APP_TRASH_MAX_CHUNKS = 65_536;
export const APP_TRASH_MANIFEST_MAX = 11_184_832;
const trashUuid = z.string().uuid();
const date = z.string().datetime({ offset: true });
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const envelope = (purpose: string, max: number) =>
  sealedEnvelopeSchema
    .extend({
      version: z.literal(1),
      purpose: z.literal(purpose),
      ciphertext: z
        .string()
        .min(22)
        .max(max)
        .regex(/^[A-Za-z0-9_-]+$/),
    })
    .strict();
export const appTrashLabelSchema = envelope('app.trash.label', 16_384);
export const appTrashManifestSchema = envelope('app.trash.manifest', APP_TRASH_MANIFEST_MAX);
export const appTrashChunkSchema = z
  .object({
    size: z.number().int().min(1).max(APP_TRASH_CHUNK_BYTES),
    sha256,
  })
  .strict();
const chunkDescriptors = z.array(appTrashChunkSchema).max(APP_TRASH_MAX_CHUNKS);
export const appTrashItemRequestSchema = z.object({ itemId: trashUuid }).strict();
export const appTrashBeginRequestSchema = appTrashItemRequestSchema.extend({
  label: appTrashLabelSchema,
  manifest: appTrashManifestSchema,
  chunks: chunkDescriptors,
  restoreHash: sha256,
  sourceBinding: sha256.optional(),
});
const dates = z.object({ itemId: trashUuid, deletedAt: date, expiresAt: date });
export const appTrashCommitResponseSchema = dates.extend({ status: z.literal('ready') });
export const appTrashBeginResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('staging'), itemId: trashUuid }),
  appTrashCommitResponseSchema,
]);
export const appTrashListRequestSchema = studioTrashListRequestSchema;
export const appTrashListResponseSchema = z.object({
  status: z.literal('ok'),
  nextCursor: trashUuid.nullable(),
  items: z.array(dates.extend({ label: appTrashLabelSchema })).max(40),
});
export const appTrashReadResponseSchema = appTrashCommitResponseSchema.extend({
  label: appTrashLabelSchema,
  manifest: appTrashManifestSchema,
  chunks: chunkDescriptors,
});
export const appTrashRestoredRequestSchema = appTrashItemRequestSchema.extend({
  restoreProof: sha256,
});
export const appTrashRestoredResponseSchema = z.object({
  status: z.literal('restored'),
  itemId: trashUuid,
});

const vaultSource = z.object({
  kind: z.enum(['conversation', 'media']),
  sourceId: trashUuid,
  conversationId: trashUuid,
});
const memoryTurnNumber = z.number().int().nonnegative().max(999_999_999);
const memorySource = vaultSource.extend({
  kind: z.literal('memory'),
  throughSequence: memoryTurnNumber,
});
export const appTrashHideSourceRequestSchema = z
  .union([
    vaultSource.merge(appTrashItemRequestSchema).strict(),
    memorySource.merge(appTrashItemRequestSchema).strict(),
  ])
  .refine((b) => b.kind === 'media' || b.sourceId === b.conversationId);
export const appTrashHideSourceResponseSchema = z.object({
  status: z.literal('hidden'),
  itemId: trashUuid,
});
const trashSequence = z.number().int().nonnegative().safe();
export const appTrashVaultFeedRequestSchema = z
  .object({
    after: trashSequence.optional(),
    limit: z.number().int().min(1).max(100).optional(),
    includeMemory: z.boolean().optional(),
  })
  .strict();
const sourceChange = z.object({
  sequence: trashSequence,
  state: z.enum(['hidden', 'restored', 'purged']),
});
export const appTrashVaultFeedResponseSchema = z.object({
  status: z.literal('ok'),
  nextCursor: trashSequence.nullable(),
  changes: z
    .array(
      z.union([
        vaultSource.merge(sourceChange),
        memorySource.merge(sourceChange).extend({
          itemId: trashUuid,
          ranges: z.array(
            z.tuple([memoryTurnNumber, memoryTurnNumber]).refine(([first, last]) => first <= last),
          ),
        }),
      ]),
    )
    .max(100),
});
