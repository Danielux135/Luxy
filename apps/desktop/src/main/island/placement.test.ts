import { describe, expect, it } from 'vitest';
import { islandBounds } from './placement.js';

describe('posición de la isla', () => {
  it('se centra en el área útil del monitor, incluso a la izquierda de la pantalla principal', () => {
    const area = { x: -1920, y: -240, width: 1920, height: 1080 };
    expect(islandBounds('compose', area, 'work')).toEqual({ x: -1220, y: -233, width: 520, height: 570 });
    for (const activity of ['idle', 'work', 'remote', 'reply'] as const) {
      const pill = islandBounds('compact', area, activity);
      expect(pill.x * 2 + pill.width).toBe(area.x * 2 + area.width);
    }
    expect(islandBounds('compact', area, 'work').width).toBeGreaterThan(islandBounds('compact', area, 'idle').width);
  });

  it('la superficie interactiva cabe completa en un escritorio pequeño', () => {
    const area = { x: 20, y: 10, width: 226, height: 320 };
    for (const mode of ['compact', 'peek', 'compose'] as const) {
      const bounds = islandBounds(mode, area, 'remote');
      expect(bounds.x).toBeGreaterThanOrEqual(area.x);
      expect(bounds.y).toBeGreaterThanOrEqual(area.y);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(area.x + area.width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height);
    }
  });
});
