import { describe, expect, it } from 'vitest';
import { currentTarget, islandActivityCopy } from './island-controls.js';

describe('destino de la petición de la isla', () => {
  it('conserva el proveedor al reordenar y exige elegir otro si desaparece', () => {
    expect(currentTarget([], '')).toBe('');
    expect(currentTarget(['primero','elegido'], '')).toBe('primero');
    expect(currentTarget(['elegido','primero'], 'elegido')).toBe('elegido');
    expect(currentTarget(['primero'], 'elegido')).toBe('');
  });
  it('distingue una respuesta de un trabajo en curso y de un visor remoto', () => {
    expect(islandActivityCopy('work').action).toBe('Ver trabajo');
    expect(islandActivityCopy('remote').action).toBe('Ver sesión');
    expect(islandActivityCopy('reply').action).toBe('Ver respuesta');
    expect(islandActivityCopy('idle').title).toBe('Isla de Luxy');
  });
});
