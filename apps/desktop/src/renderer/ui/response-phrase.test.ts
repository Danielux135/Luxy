import { describe, expect, it } from 'vitest';
import { responsePhraseAt } from './response-phrase.js';

describe('frase que ocupa la posición pulsada', () => {
  it('respeta signos de apertura, decimales, emoji y párrafos sin punto', () => {
    const text = 'Un 🌲 cuesta 3.50 euros. ¿De qué color es?\nAzul cobalto\nVerde';
    expect(responsePhraseAt(text, text.indexOf('50'))).toBe('Un 🌲 cuesta 3.50 euros.');
    expect(responsePhraseAt(text, text.indexOf('color'))).toBe('¿De qué color es?');
    expect(responsePhraseAt(text, text.indexOf('cobalto'))).toBe('Azul cobalto');
    expect(responsePhraseAt(text, -1)).toBe('');
    expect(responsePhraseAt(text, text.length)).toBe('');
    expect(responsePhraseAt('', 0)).toBe('');
  });
});