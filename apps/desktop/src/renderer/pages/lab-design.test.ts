import { describe, expect, it } from 'vitest';
import { resultStation } from './lab-design.js';

describe('colección que abre el Laboratorio', () => {
  it('muestra los resultados individuales si sólo hay ensayos individuales', () => {
    expect(resultStation(null,0,3)).toBe('history');
    expect(resultStation(null,1,3)).toBe('pairs');
    expect(resultStation(null,0,0)).toBe('pairs');
  });
  it('respeta la colección elegida al volver del diseño', () => {
    expect(resultStation('history',2,0)).toBe('history');
    expect(resultStation('pairs',0,5)).toBe('pairs');
  });
});
