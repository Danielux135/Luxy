import { describe, expect, it } from 'vitest';
import { CLOCK_SKEW_TOLERANCE_MS, clockReached } from './clock.js';

describe('clockReached', () => {
  it('acepta que `now` vaya hasta el margen por detrás de la marca, y no más', () => {
    const mark = 1_000_000;
    expect(clockReached(mark, mark)).toBe(true);
    expect(clockReached(mark + 5_000, mark)).toBe(true);
    // El límite inferior es inclusivo: justo en el borde del margen todavía vale.
    expect(clockReached(mark - CLOCK_SKEW_TOLERANCE_MS, mark)).toBe(true);
    // Un milisegundo más allá del margen ya no.
    expect(clockReached(mark - CLOCK_SKEW_TOLERANCE_MS - 1, mark)).toBe(false);
  });
});
