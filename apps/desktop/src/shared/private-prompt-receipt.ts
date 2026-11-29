import type { VaultPromptBlock } from '@luxy/shared';
import { z } from 'zod';

// se conserva un solo envío mientras su hilo sigue abierto.
export const PRIVATE_RECEIPT_CHARS = 300_000;
const MAX_BLOCKS = 64;

function fits(blocks: readonly VaultPromptBlock[]): boolean {
  return blocks.length <= MAX_BLOCKS && blocks.reduce(
    (size, block) => size + block.label.length + block.text.length, 0,
  ) <= PRIVATE_RECEIPT_CHARS;
}

export const privatePromptReceiptSchema = z.object({
  conversationId: z.string().uuid(),
  sequence: z.number().int().nonnegative(),
  blocks: z.array(z.object({ label: z.string(), text: z.string() })).max(MAX_BLOCKS).refine(fits).nullable(),
});
export type PrivatePromptReceipt = z.infer<typeof privatePromptReceiptSchema>;

export function privatePromptReceipt(
  conversationId: string, sequence: number, blocks: VaultPromptBlock[],
): PrivatePromptReceipt {
  return { conversationId, sequence, blocks: fits(blocks) ? blocks : null };
}
