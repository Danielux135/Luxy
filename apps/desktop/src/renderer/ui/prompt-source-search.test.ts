import { describe, expect, it } from 'vitest';
import { promptHighlight, searchPromptLayers, selectedPromptLayer, type PromptLayer } from './prompt-source-search.js';

const layers: PromptLayer[] = [
  { id: 'previous', label: 'Historial', text: 'El AZÚL  cobalto vuelve.', included: false, optional: true },
  { id: 'draft', label: 'Mensaje', text: 'Busca azul\ncobalto y azul cobalto.', included: true },
  { id: 'notes', label: 'Notas', text: 'El fondo es rosa.', included: true },
];

describe('searchPromptLayers', () => {
  it('cuenta fuentes incluidas una vez y conserva las coincidencias de las retiradas', () => {
    const result = searchPromptLayers(layers, '  azúl CÓBALTO  ');
    expect(result.includedCount).toBe(2);
    expect(result.includedHits).toBe(1);
    expect([...result.hits.keys()]).toEqual(['previous', 'draft']);
    expect(result.firstHit).toBe('draft');
    const match = result.hits.get('previous');
    expect(match && layers[0]!.text.substring(match.start, match.end)).toBe('AZÚL  cobalto');
  });

  it('al retirar la última fuente que coincide indica cero y conserva el texto consultable', () => {
    const next = layers.map((layer) => ({ ...layer, included: layer.id === 'notes' }));
    const result = searchPromptLayers(next, 'azul cobalto');
    expect(result.includedHits).toBe(0);
    expect(result.hits.size).toBe(2);
    expect(result.firstHit).toBe('previous');
  });

  it('distingue consulta vacía, frase ausente y fuentes vacías', () => {
    expect(searchPromptLayers(layers, '  ').needle).toBe('');
    expect(searchPromptLayers(layers, 'verde').hits.size).toBe(0);
    expect(searchPromptLayers([], 'rosa').includedCount).toBe(0);
  });
});

describe('promptHighlight', () => {
  it('mantiene la tilde combinada y los espacios originales en un pasaje lejano', () => {
    const text = 'antes '.repeat(80) + 'cafÉ  con\nazu\u0301car terminado';
    const match = promptHighlight(text, 'cafe con azucar');
    expect(match && text.substring(match.start, match.end)).toBe('cafÉ  con\nazu\u0301car');
    expect(promptHighlight(text, 'dulce')).toBeNull();
  });
});

describe('selectedPromptLayer', () => {
  it('respeta la elección manual y ante una fuente desaparecida prefiere la coincidencia', () => {
    expect(selectedPromptLayer(layers, 'previous', 'draft')?.id).toBe('previous');
    expect(selectedPromptLayer(layers, 'gone', 'notes')?.id).toBe('notes');
    expect(selectedPromptLayer(layers, undefined, undefined)?.id).toBe('draft');
    expect(selectedPromptLayer([], undefined, undefined)).toBeUndefined();
  });
});
