import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { PatternMeasurement, patternArea, readPhysicalPattern } from './pattern-code.js';

function marker(id: number, signature = 0xa6) {
  const rgba = new Uint8ClampedArray(8 * 6 * 4);
  for (let bit = 0; bit < 8; bit++) {
    for (const [row, value] of [[1, id], [3, ~id], [4, signature], [5, ~signature]] as const) {
      rgba[(row * 8 + bit) * 4] = (value >> bit & 1) ? 226 : 23;
    }
  }
  return rgba;
}

describe('patrón físico', () => {
  it('la página que abre el anfitrión pinta exactamente las marcas que lee el visor', () => {
    const bytes = new Uint8ClampedArray(8 * 8 * 4);
    const [markerX, markerY, markerWidth, markerHeight] = patternArea(1920, 1080);
    const ctx = {
      fillStyle: '', fillText: () => {},
      fillRect(left: number, top: number, width: number, height: number) {
        const colour = this.fillStyle === '#fff' ? 255 : 16;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
          if (markerX + (x + .5) * markerWidth / 8 >= left && markerX + (x + .5) * markerWidth / 8 < left + width &&
                markerY + (y + .5) * markerHeight / 8 >= top && markerY + (y + .5) * markerHeight / 8 < top + height)
            bytes[(y * 8 + x) * 4] = colour;
      },
    };
    let paint!: (time: number) => void;
    const source = readFileSync(new URL('../public/patron-luxy/paint.js', import.meta.url), 'utf8');
    runInNewContext(source, {
      document: { querySelector: () => ({ getContext: () => ctx }), getElementById: () => ({}) },
      innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, performance: { now: () => 0 },
      requestAnimationFrame: (callback: typeof paint) => { paint = callback; },
    });
    for (let i = 1; i < 258; i++) { paint(i * 16); expect(readPhysicalPattern(bytes)).toBe(i % 256); }
  });

  it('lee los 256 contadores y rechaza una firma distinta o el complemento incorrecto', () => {
    for (let id = 0; id < 256; id++) expect(readPhysicalPattern(marker(id))).toBe(id);
    expect(readPhysicalPattern(marker(15, 0xa4))).toBeNull();
    expect(readPhysicalPattern(marker(15, 0xa7))).toBe('source-too-small');
    for (const row of [3, 5]) {
      const rgba = marker(221);
      rgba[row * 32] = rgba[(row === 3 ? 1 : 4) * 32]!;
      expect(readPhysicalPattern(rgba)).toBeNull();
    }
  });

  it('cuenta 60 fotogramas distintos en cada segundo, con vuelta 255 → 0 y límite de 10 segundos', () => {
    const run = new PatternMeasurement(30);
    for (let i = 0; i <= 600; i++) run.sample(30 + i * 1000 / 60, i % 256, 1920, 1080);
    expect(run.result()).toEqual({ mean: 60, worst: 60, percentage: 100, width: 1920, height: 1080, invalid: 0, passed: true });
  });

  it('un segundo a 59 no se redondea a 60, incluso si el total medio alcanza 60', () => {
    const run = new PatternMeasurement(0);
    let id = 0;
    for (let second = 0; second < 10; second++) {
      const count = second === 0 ? 59 : second === 1 ? 61 : 60;
      for (let frame = 0; frame < count; frame++) run.sample(second * 1000 + frame * 1000 / count, id++ % 256, 2560, 1440);
    }
    expect(run.result()).toMatchObject({ mean: 60, worst: 59, percentage: 90, passed: false });
  });

  it('detecta repetidos, congelaciones, una sola caída a 720p y marcas ilegibles', () => {
    const run = new PatternMeasurement(0);
    for (let i = 0; i < 600; i++) {
      const corrupt = i === 522;
      run.sample(i * 1000 / 60, corrupt ? null : Math.floor(i / 2) % 256, i === 1 ? 1280 : 1920, i === 1 ? 720 : 1080);
    }
    expect(run.result()).toMatchObject({ mean: 30, worst: 30, width: 1280, height: 720, percentage: 0, invalid: 1, passed: false });
    const frozen = new PatternMeasurement(0);
    frozen.sample(0, 8, 1920, 1080);
    frozen.sample(5000, 8, 1920, 1080);
    expect(frozen.result()).toMatchObject({ mean: .1, worst: 0, percentage: 0 });
  });
});
