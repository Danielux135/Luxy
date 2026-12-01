import { promptPartSchema, validPromptParts, type VaultPromptBlock } from '@luxy/shared';
import { z } from 'zod';

// se conserva un solo envío mientras su hilo sigue abierto.
export const PRIVATE_RECEIPT_CHARS = 300_000;
const MAX_BLOCKS = 64;
const MAX_PARTS = 512;

function fits(blocks: readonly VaultPromptBlock[]): boolean {
  return blocks.length <= MAX_BLOCKS && blocks.every((block) => !block.parts || (block.parts.length <= MAX_PARTS && validPromptParts(block.parts, block.text.length))) && blocks.reduce(
    (size, block) => size + block.label.length + block.text.length, 0,
  ) <= PRIVATE_RECEIPT_CHARS;
}

export const privatePromptReceiptSchema = z.object({
  conversationId: z.string().uuid(),
  sequence: z.number().int().nonnegative(),
  blocks: z.array(z.object({ label: z.string(), text: z.string(), parts: z.array(promptPartSchema).max(MAX_PARTS).optional() })).max(MAX_BLOCKS).refine((blocks) => fits(blocks)).nullable(),
  history: z.object({ total: z.number().int().nonnegative(), limit: z.number().int().nonnegative() }).strict().optional(),
});
export type PrivatePromptReceipt = z.infer<typeof privatePromptReceiptSchema>;

export function privatePromptReceipt(
  conversationId: string, sequence: number, blocks: VaultPromptBlock[],
  history?: NonNullable<PrivatePromptReceipt['history']>,
): PrivatePromptReceipt {
  return { conversationId, sequence, blocks: fits(blocks) ? blocks : null, ...(history ? { history } : {}) };
}
