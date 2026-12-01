import { z } from 'zod';

// sólo posiciones: ni el índice de Studio ni el de adjuntos necesitan otra copia del texto.
export const promptPartSchema = z.object({
  kind: z.enum(['clip', 'turn', 'memory', 'attachment']),
  start: z.number().int().nonnegative(), length: z.number().int().positive(),
  ordinal: z.number().int().nonnegative(), shortened: z.literal(true).optional(),
}).strict();
export type PromptPart = z.infer<typeof promptPartSchema>;

export function validPromptParts(parts: readonly PromptPart[], length: number): boolean {
  let end = 0;
  return parts.every((part) => {
    if (part.start < end) return false;
    end = part.start + part.length;
    return end <= length;
  });
}