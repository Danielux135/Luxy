import { describe, expect, it } from 'vitest';
import { PRIVATE_RECEIPT_CHARS, privatePromptReceipt, privatePromptReceiptSchema } from './private-prompt-receipt.js';

const thread = '1bfd5e97-b7ad-472a-b55c-d1de357a47ce';

describe('recibo en memoria del envío privado', () => {
  it('conserva todo el texto hasta el límite y dice que lo perdió cuando se excede', () => {
    const boundary = { label: 'x', text: 'a'.repeat(PRIVATE_RECEIPT_CHARS - 1) };
    const receipt = privatePromptReceipt(thread, 4, [boundary]);
    expect(receipt.blocks).toEqual([boundary]);
    expect(privatePromptReceiptSchema.safeParse(receipt).success).toBe(true);
    const oversize = [{ ...boundary, text: boundary.text + 'b' }];
    expect(privatePromptReceipt(thread, 4, oversize)).toEqual({ conversationId: thread, sequence: 4, blocks: null });
    expect(privatePromptReceiptSchema.safeParse({ ...receipt, blocks: oversize }).success).toBe(false);
  });

  it('valida el objetivo y descarta una cantidad excesiva de bloques aunque estén vacíos', () => {
    const receipt = privatePromptReceipt(thread, 9, Array.from({ length: 80 }, () => ({ label: 'x', text: '' })));
    expect(receipt.blocks).toBeNull();
    expect(privatePromptReceiptSchema.safeParse({ ...receipt, sequence: -1 }).success).toBe(false);
    expect(privatePromptReceiptSchema.safeParse({ ...receipt, conversationId: '' }).success).toBe(false);
  });
});
