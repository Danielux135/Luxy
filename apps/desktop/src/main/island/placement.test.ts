import { describe, expect, it } from 'vitest';
import { islandBounds, islandCorner, islandPosition, islandPositionCorner } from './placement.js';

describe('posición de la isla', () => {
  it('conserva el punto tras arrastrar y la esquina al cambiar tamaño o resolución', () => {
    const area = { x: -1440, y: -120, width: 1440, height: 920 };
    const moved = { ...islandBounds('compose', area, 'idle'), x: -1300, y: 118 };
    const position = islandPosition(moved, area, 8);
    expect(position.displayId).toBe(8);
    expect(islandPositionCorner(position)).toBeNull();
    expect(islandBounds('compose', area, 'idle', position)).toEqual(moved);
    for (const key of ['top-left','top-right','bottom-left','bottom-right'] as const) {
      const preset = islandCorner(key, 8);
      expect(islandPositionCorner(preset)).toBe(key);
      const restored = islandBounds('compact', area, 'work', preset);
      expect(islandPosition(restored, area, 8)).toEqual(preset);
    }
    expect(islandPositionCorner(null)).toBeNull();
    expect(islandPosition({ ...moved, x: 5000, y: -5000 }, area, 8)).toEqual(islandCorner('top-right', 8));
    const tiny = { x: 0, y: 0, width: 1, height: 1 };
    expect(islandBounds('compose', tiny, 'idle', position)).toEqual(tiny);
    expect(islandPosition(tiny, tiny, 1)).toMatchObject({ x: 0.5, y: 0 });
  });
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
