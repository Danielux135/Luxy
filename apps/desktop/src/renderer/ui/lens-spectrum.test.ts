import { describe, expect, it } from 'vitest';
import { lensPassages, type LensMessage } from '../thread-lens.js';
import { nearestSpectrumTurn, spectrumData } from './lens-spectrum.js';

function message(turn: number, role: LensMessage['role'], text: string, suffix = ''): LensMessage {
  return { turnId: String(turn), turnNumber: turn, id: turn + role + suffix, role, text, label: role };
}

describe('lectura del espectro por turno', () => {
  it('suma dos respuestas del mismo turno y conserva los orígenes de la búsqueda', () => {
    const messages = [message(1, 'user', 'Cobre'), message(1, 'assistant', 'Cobre claro', 'a'), message(1, 'assistant', 'Azul', 'b'),
      message(2, 'user', 'Otra pregunta')];
    const {turns, columns, maximum} = spectrumData(messages, lensPassages(messages, 'cobre'));
    expect(turns).toHaveLength(2);
    expect(turns[0]?.hits).toEqual(['1user', '1assistanta']);
    expect(columns).toEqual([{user: 5, assistant: 15, userMatch: true, assistantMatch: true},
      {user: 13, assistant: 0, userMatch: false, assistantMatch: false}]);
    expect(maximum).toBe(15);
  });
  it.each([[0, 0], [1, 1], [56, 56], [57, 56], [600, 56]])(
    'acota los prismas de %i turnos en %i columnas sin perder una coincidencia final', (size, expected) => {
      const messages = Array.from({length: size}, (_,i) => message(i + 1, 'user', i === size - 1 ? 'última' : 'otra'));
      const {turns, columns} = spectrumData(messages, lensPassages(messages, 'última'));
      expect(turns).toHaveLength(size);
      expect(columns).toHaveLength(expected);
      expect(columns.filter(col => col.userMatch)).toHaveLength(size ? 1 : 0);
      if (size) expect(columns.at(-1)).toEqual({user: 6, assistant: 0, userMatch: true, assistantMatch: false});
    });
  it('encuentra la fuente más próxima, conserva los extremos y admite una búsqueda vacía de resultados', () => {
    const messages = ['inicio', 'otra', 'otra', 'fin'].map((text, i) => message(i + 1, 'user', text));
    const {turns} = spectrumData(messages, [messages[0]!, messages[3]!].map(item => ({
      message:item, excerpt:item.text, matchStart:0, matchEnd:item.text.length,
    })));
    expect([-10,1,2,12].map(n => nearestSpectrumTurn(turns,n)?.number)).toEqual([1,1,4,4]);
    expect(nearestSpectrumTurn(spectrumData(messages,[]).turns,2)).toBeUndefined();
  });
});
