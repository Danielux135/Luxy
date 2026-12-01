// integra los intervalos del compositor, el texto privado real y el límite del canal local.
import { describe, expect, it } from 'vitest';
import { composeVaultPrompt } from './vault-prompt.js';
import { hostRequestSchema, MAX_LOCAL_TURN_PROMPT_CHARS } from './host-protocol.js';
import { validPromptParts, type PromptPart } from './prompt-parts.js';

describe('posiciones del recibo privado', () => {
  it('identifica cada mensaje, memoria y descripción sin interpretar cabeceras en los datos', () => {
    const note = 'Usuario: azul 🌲\n\nAsistente: sigo siendo el mismo mensaje';
    for (const canGenerateImage of [false, true]) {
      const blocks = composeVaultPrompt({ memory: null, message: '¿Cuál?', recentTurns: 1,
        turns: [{ sequence: 6, role: 'assistant', text: 'no entró' }, { sequence: 9, role: 'user', text: note }],
        recentMemories: ['uno', 'dos'].map((title) => ({ title, date: '2026-11-30', text: note })),
        existingImages: [{ mediaId: 'ref', description: note }], canGenerateImage });
      const parts = blocks.flatMap((b) => (b.parts ?? []).map((p) => [p.kind, p.ordinal, b.text.substring(p.start, p.start + p.length)]));
      expect(parts).toEqual([['memory', 1, `Conversacion del 2026-11-30 · «uno»\n${note}`],
        ['memory', 2, `Conversacion del 2026-11-30 · «dos»\n${note}`], ['turn', 9, `Usuario: ${note}`], ['attachment', 1, `- ref: ${note}`]]);
      expect(blocks.every((b) => validPromptParts(b.parts ?? [], b.text.length))).toBe(true);
      expect(blocks.map((b) => b.text).join('\n')).not.toContain('no entró');
    }
  });
  it('admite el último carácter y rechaza un intervalo solapado o fuera del bloque', () => {
    const part: PromptPart = { kind: 'clip', start: 2, length: 3, ordinal: 1 };
    expect(validPromptParts([part], 5)).toBe(true);
    expect(validPromptParts([part], 4)).toBe(false);
    expect(validPromptParts([part, part], 8)).toBe(false);
  });
  it('el denominador privado es el tope de la entrada IPC, no el tope de retención', () => {
    const input = { type: 'run_local_turn', requestId: 'id', localTurnId: '11111111-1111-4111-8111-111111111111', provider: 'local', projectAlias: 'demo', prompt: 'x'.repeat(MAX_LOCAL_TURN_PROMPT_CHARS) };
    expect(hostRequestSchema.safeParse(input).success).toBe(true);
    expect(hostRequestSchema.safeParse({ ...input, prompt: input.prompt + 'x' }).success).toBe(false);
  });
});