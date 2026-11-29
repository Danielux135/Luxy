import { describe, expect, it } from 'vitest';
import { examplePhrase, examplePromptPlan } from './prompt-source-example.js';

describe('ejemplo de imprenta', () => {
  it('permite retirar las dos menciones por separado, conservar la pregunta y recuperar el envío original', () => {
    const original = examplePromptPlan([]);
    const sources = original.layers.filter((layer) => layer.optional && layer.included && layer.text.includes(examplePhrase));
    expect(sources).toHaveLength(2);
    const first = examplePromptPlan([sources[0]!.id]);
    expect(first.prompt.split(examplePhrase)).toHaveLength(2);
    const last = examplePromptPlan(sources.map((source) => source.id));
    expect(last.prompt).not.toContain(examplePhrase);
    expect(last.prompt).toContain('Escribe a la imprenta');
    expect(examplePromptPlan([]).prompt).toBe(original.prompt);
  });
});
