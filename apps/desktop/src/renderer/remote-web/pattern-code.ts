// Los ocho bloques son los del banco de captura nativo. El patrón físico añade una firma.
export function decodeMotionByte(rgba: Uint8ClampedArray, row: number, inverseRow: number): number | null {
  let value = 0;
  for (let bit = 0; bit < 8; bit++) {
    const cell = rgba[(row * 8 + bit) * 4];
    const inverse = rgba[(inverseRow * 8 + bit) * 4];
    if (cell === undefined || inverse === undefined || Math.abs(cell - inverse) < 100) return null;
    if (cell > inverse) value |= 1 << bit;
  }
  return value;
}

export function readPhysicalPattern(rgba: Uint8ClampedArray): number | 'source-too-small' | null {
  const signature = decodeMotionByte(rgba, 4, 5);
  const id = decodeMotionByte(rgba, 1, 3);
  if (id !== null && signature === 0xa7) return 'source-too-small';
  return signature === 0xa6 ? id : null;
}

// Banda central libre del indicador de sesión. paint.js usa las mismas proporciones.
export function patternArea(width: number, height: number): [number, number, number, number] {
  return [width / 8, height * .42, width * .75, height * .28];
}

export const patternSeconds = 10;

export class PatternMeasurement {
  private bins: number[] = Array<number>(patternSeconds).fill(0);
  private observations: number[] = Array<number>(patternSeconds).fill(0);
  private previous: number | null = null;
  private lastTime = -Infinity;
  private minWidth = Infinity;
  private minHeight = Infinity;
  private invalid = 0;

  constructor(readonly start: number) {}

  sample(time: number, id: number | null, width: number, height: number): void {
    const second = Math.floor((time - this.start) / 1000);
    if (time <= this.lastTime || second < 0 || second >= this.bins.length) return;
    this.lastTime = time;
    this.observations[second]!++;
    this.minWidth = Math.min(this.minWidth, width);
    this.minHeight = Math.min(this.minHeight, height);
    if (id === null) { this.invalid++; return; }
    // Los saltos cuentan como un dibujo observado, incluso cuando faltan muchos en la red.
    if (id !== this.previous) this.bins[second]!++;
    this.previous = id;
  }

  sampleCounts() {
    return `Muestras de imagen   ${this.observations.join(' ')}\nMarcas distintas   ${this.bins.join(' ')}`;
  }

  result() {
    const complete = this.bins.filter(count => count >= 60).length;
    const total = this.bins.reduce((sum, count) => sum + count, 0);
    const width = Number.isFinite(this.minWidth) ? this.minWidth : 0;
    const height = Number.isFinite(this.minHeight) ? this.minHeight : 0;
    return {
      mean: total / patternSeconds, worst: Math.min(...this.bins),
      percentage: complete * 100 / patternSeconds, width, height, invalid: this.invalid,
      passed: complete === patternSeconds && width >= 1920 && height >= 1080 && this.invalid === 0,
    };
  }
}
