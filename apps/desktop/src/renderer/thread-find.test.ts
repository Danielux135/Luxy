import { expect, it } from 'vitest';
import { matchingPassage } from './thread-find.js';

it('encuentra una frase con saltos y conserva las tildes del mensaje original', () => {
  expect(matchingPassage('Una canción\n   terminó aquí', 'cancion termino')).toBe('Una canción terminó aquí');
  expect(matchingPassage('Texto', '')).toBeNull();
  expect(matchingPassage('Texto', 'distinto')).toBeNull();
});
it('sitúa una coincidencia lejana dentro del fragmento', () => {
  const text = 'contexto '.repeat(80) + 'La solución está aquí. ' + 'otro '.repeat(70);
  const excerpt = matchingPassage(text, 'solucion');
  expect(excerpt).toMatch(/^… .*La solución está aquí/);
  expect(excerpt!.length).toBeLessThan(170);
});
