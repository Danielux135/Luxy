import { describe, it, expect } from 'vitest';
import { undoLensQuote } from './lens-quote-undo.js';

describe('deshacer la última cita en el borrador', () => {
  const before = 'Sigo pensando.';
  const after = before + '\n\nTurno 4 · Tú\n> Primera idea.';
  it('conserva un borrador previo, otro vacío y lo que se escribió después de citar', () => {
    expect(undoLensQuote(after, before, after)).toBe(before);
    expect(undoLensQuote(after + '\nNueva idea.', before, after)).toBe(before + '\nNueva idea.');
    expect(undoLensQuote('Cita', '', 'Cita')).toBe('');
  });
  it('rechaza una cita corregida a mano, un prefijo editado y un bloque sin procedencia', () => {
    expect(undoLensQuote(after.replace('Primera', 'Otra'), before, after)).toBeNull();
    expect(undoLensQuote(after.replace('Sigo', 'Siguen'), before, after)).toBeNull();
    expect(undoLensQuote(after, before, before)).toBeNull();
    expect(undoLensQuote(after, 'Otros apuntes', after)).toBeNull();
  });
});
