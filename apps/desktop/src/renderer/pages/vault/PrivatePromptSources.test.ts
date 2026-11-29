import { composeVaultPrompt, VAULT_RECENT_TURNS } from '@luxy/shared';
import { describe, expect, it } from 'vitest';
import { privateDraftLayers } from './PrivatePromptSources.js';

describe('fuentes verificables del borrador privado', () => {
  it('reproduce el mensaje y la ventana real de historial con sus delimitadores y sin inventar memoria', () => {
    const turns = Array.from({ length: VAULT_RECENT_TURNS + 1 }, (_, sequence) => ({
      sequence, role: 'user' as const, text: `Testigo[${sequence}]`, createdAt: '',
    }));
    const message = '  🕰️\n¿Cuándo?  ';
    const layers = privateDraftLayers(turns, message, true);
    const sent = composeVaultPrompt({ memory: null, turns, message: message.trim(), character: 'ficha de prueba' });
    for (const entry of layers) expect(entry.text).toBe(sent.find((block) => block.label === entry.id)?.text);
    expect(layers.map((entry) => [entry.id, entry.included])).toEqual([['turnos-recientes', false], ['mensaje-nuevo', true]]);
    expect(layers[0]?.text).not.toContain('Testigo[0]');
    expect(privateDraftLayers([], message, false).map((entry) => entry.id)).toEqual(['mensaje-nuevo']);
  });
});
