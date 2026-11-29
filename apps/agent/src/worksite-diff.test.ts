import { describe, expect, it } from 'vitest';
import { WORKSITE_LIMITS } from '@luxy/shared';
import { worksiteChange } from './worksite-diff.js';
import { absentFile } from './worksite-source.js';

const file = (text: string | null, fingerprint = text ?? 'binario') => ({ stamp: 'prueba', fingerprint, text });

describe('parches de la obra relativos a su estado inicial', () => {
  it('cuenta dos zonas cambiadas, conserva el contexto intermedio y registra una reversión', () => {
    const base = file('cabecera\nuno\nigual\ndos\nfin\n');
    const current = file('cabecera\nA\nigual\nB\nfin\n');
    const change = worksiteChange('src/dibujo.ts', base, current);
    expect(change).toMatchObject({ path: 'src/dibujo.ts', added: 2, removed: 2 });
    expect(change.patch).toContain('-uno\n+A\n igual\n-dos\n+B');
    expect(worksiteChange('src/dibujo.ts', base, base)).toMatchObject({ patch: '', added: 0, removed: 0 });
  });

  it('conserva el parche del tamaño exacto y al superarlo mantiene las cifras sin almacenar fragmentos', () => {
    const example = worksiteChange('pieza', absentFile, file('x\n')).patch;
    if (example === null) throw new Error('Falta el parche de referencia.');
    const overhead = example.length - 1;
    const exact = 'a'.repeat(WORKSITE_LIMITS.patch - overhead);
    expect(worksiteChange('pieza', absentFile, file(exact + '\n')).patch).toHaveLength(WORKSITE_LIMITS.patch);
    expect(worksiteChange('pieza', absentFile, file(exact + 'a\n'))).toEqual({ path: 'pieza', patch: null, added: 1, removed: 0 });
  });

  it('distingue un alta vacía de una reversión y deja sin cifras el contenido no disponible', () => {
    expect(worksiteChange('nuevo', absentFile, file('')).patch).toContain('--- /dev/null');
    expect(worksiteChange('nuevo', file('texto\n'), absentFile).patch).toContain('+++ /dev/null');
    expect(worksiteChange('foto', file(null), file(null, 'cambio'))).toEqual({ path: 'foto', patch: null, added: null, removed: null });
  });
});
