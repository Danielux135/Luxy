import { z } from 'zod';

export const WORKSITE_LIMITS = { catalog: 180, frames: 100, changes: 20, patch: 4500, bytes: 1048576, path: 512, label: 320 } as const;

const path = z.string().min(1).max(WORKSITE_LIMITS.path).refine(
  (value) => !value.includes('\\') && !value.includes(':') && Array.from(value).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127) &&
    value.split('/').every(part => part !== '' && part !== '.' && part !== '..' && part.toLowerCase() !== '.git'),
  'La ruta de la maqueta debe ser relativa al proyecto.',
);
const count = z.number().int().nonnegative().nullable();
const change = z.object({ path, patch: z.string().max(WORKSITE_LIMITS.patch).nullable(), added: count, removed: count }).strict();
const frame = z.object({
  at: z.string().datetime({ offset: true }),
  kind: z.enum(['start', 'read', 'edit', 'test', 'error', 'phase', 'finish']),
  label: z.string().min(1).max(WORKSITE_LIMITS.label), path: path.optional(),
  changes: z.array(change).max(WORKSITE_LIMITS.changes).optional(),
}).strict();

export const worksiteRecordingSchema = z.object({
  version: z.literal(1), catalog: z.array(path).max(WORKSITE_LIMITS.catalog),
  catalogOmitted: z.number().int().nonnegative(), frames: z.array(frame).max(WORKSITE_LIMITS.frames), limited: z.boolean(),
}).strict();
export type WorksiteFrame = z.infer<typeof frame>;
export type WorksiteRecording = z.infer<typeof worksiteRecordingSchema>;
