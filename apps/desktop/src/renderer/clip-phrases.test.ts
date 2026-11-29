import { describe, expect, it } from 'vitest';
import { clipPhraseRanges, MAX_CLIP_PHRASES, sharedClipPhrases } from './clip-phrases.js';

const sample = (jobId: string, text: string) => ({ jobId, text });
const two = (text: string) => [sample('a', text), sample('b', text)];

describe('expresiones compartidas en la mesa', () => {
  it('exige dos fuentes distintas aunque el mismo recorte o la misma respuesta repitan el texto', () => {
    const source = sample('a', 'Luz verde. Luz verde.');
    expect(sharedClipPhrases([source, sample('a', 'Luz verde')]).phrases).toEqual([]);
    const result = sharedClipPhrases([source, sample('b', 'LUZ VERDE'), sample('a', 'Luz verde')]);
    expect(result.phrases).toEqual([{ key: 'luz verde', label: 'Luz verde', sources: 2 }]);
  });
  it('reconoce de dos a cuatro palabras, con preposiciones interiores y dos términos informativos', () => {
    expect(sharedClipPhrases(two('La base de datos local.')).phrases.map((p) => p.key)).toEqual(['base de datos local']);
    expect(sharedClipPhrases(two('En este caso. De una forma. Para que. The same. Y en cada caso. Solo.')).phrases).toEqual([]);
    const many = sharedClipPhrases(two('Energía solar térmica limpia urbana')).phrases;
    expect(many.every((p) => p.key.split(' ').length <= 4)).toBe(true);
    expect(many).toHaveLength(2);
  });
  it('sólo conserva una expresión contenida si aporta otras apariciones', () => {
    const result = sharedClipPhrases([sample('a','Luz verde viva. Luz verde.'),sample('b','Luz verde viva.')]);
    expect(result.phrases.map((p) => p.key)).toEqual(['luz verde viva','luz verde']);
  });
  it('no une palabras de distintas frases o párrafos ni confunde la ñ con la n', () => {
    expect(sharedClipPhrases([sample('a','Caña verde. Luces\n\nrojas.'),sample('b','Cana verde. Luces rojas.')]).phrases).toEqual([]);
    expect(clipPhraseRanges('Luz. Verde / luz, verde', 'luz verde')).toEqual([]);
  });
  it('advierte al superar el límite, con orden estable en empates', () => {
    const samples = Array.from({length: MAX_CLIP_PHRASES + 1}, (_, i) => `Tema${i} lunar`);
    const full = sharedClipPhrases(two(samples.join('. ')));
    expect(full.phrases).toHaveLength(MAX_CLIP_PHRASES);
    expect(full.limited).toBe(true);
    const exact = sharedClipPhrases(two(samples.slice(0,MAX_CLIP_PHRASES).join('. ')));
    expect(exact.limited).toBe(false);
    expect(full.phrases).toEqual(exact.phrases);
  });
  it('resalta todas las apariciones y conserva espacios, mayúsculas, emoji y tildes combinadas', () => {
    const text = '🌿 ÁRBOL\tverde, árbol  VERDE y A\u0301rbol\nverde.';
    const hits = clipPhraseRanges(text, 'arbol verde');
    expect(hits.map(({ start, end }) => text.slice(start, end))).toEqual(['ÁRBOL\tverde', 'árbol  VERDE', 'A\u0301rbol\nverde']);
    expect(clipPhraseRanges('Sol mar sol mar sol.', 'sol mar sol')).toEqual([{start:0,end:19}]);
    expect(clipPhraseRanges(text,'arbol')).toEqual([]);
    expect(clipPhraseRanges(text,'a b c d e')).toEqual([]);
  });
});
