import { afterEach, expect, it, vi } from 'vitest';
import {
  evaluationOriginScope,
  readEvaluationOrigins,
  rememberEvaluationOrigin,
} from './evaluation-origin-index.js';

afterEach(() => vi.unstubAllGlobals());
const id = (n: number) => '11111111-1111-4111-8111-' + String(n).padStart(12, '0');
const origin = { id: 'models', source: 'http' as const, displayName: 'Prueba', family: 'models' };

it('reconoce el mismo par invertido y distingue equipo y clase de origen', () => {
  const pair = { origin, names: ['A', 'B'] as const };
  const scope = evaluationOriginScope(pair, 'local');
  expect(evaluationOriginScope({ origin, names: ['B', 'A'] }, 'local')).toBe(scope);
  expect(evaluationOriginScope(pair, 'remote')).not.toBe(scope);
  expect(
    evaluationOriginScope({ ...pair, origin: { ...origin, source: 'connection' } }, 'local'),
  ).not.toBe(scope);
});

it('conserva los cien grupos más recientes y recupera las entradas legibles junto a una dañada', () => {
  let stored = JSON.stringify([[id(0), 'first'], [false]]);
  vi.stubGlobal('window', {
    localStorage: {
      getItem: () => stored,
      setItem: (_key: string, value: string) => {
        stored = value;
      },
    },
  });
  expect(readEvaluationOrigins()).toEqual({
    entries: new Map([[id(0), 'first']]),
    warning: expect.any(String),
  });
  for (let n = 1; n <= 100; n++) rememberEvaluationOrigin(id(n), 'next');
  const { entries, warning } = readEvaluationOrigins();
  expect(warning).toBeNull();
  expect(entries.size).toBe(100);
  expect(entries.has(id(0))).toBe(false);
  expect(entries.get(id(100))).toBe('next');
});

it('explica el fallo de almacenamiento y mantiene el par de esta sesión', () => {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: () => '{',
      setItem: () => {
        throw Error('sin espacio');
      },
    },
  });
  expect(readEvaluationOrigins().warning).toContain('leer');
  const result = rememberEvaluationOrigin(id(1), 'scope');
  expect(result.entries.get(id(1))).toBe('scope');
  expect(result.warning).toContain('panel');
  const next = rememberEvaluationOrigin(id(2), 'other', result.entries);
  expect([...next.entries]).toEqual([
    [id(1), 'scope'],
    [id(2), 'other'],
  ]);
});
