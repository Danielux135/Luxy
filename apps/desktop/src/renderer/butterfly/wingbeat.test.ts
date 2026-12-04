import { expect, it } from 'vitest';
import { wingbeat, wingProjection } from './wingbeat.js';

it('el lóbulo posterior termina de plegarse después del anterior y el abdomen cede al impulso', () => {
  const frames = Array.from({ length: 320 }, (_, time) => wingbeat(time));
  const peak = (values: number[]): number => values.indexOf(Math.max(...values));
  const fore = peak(frames.map(frame => frame.fold));
  const hind = peak(frames.map(frame => frame.hindFold));
  const lift = peak(frames.map(frame => frame.lift));
  expect(hind - fore).toBeGreaterThan(25);
  expect(hind - fore).toBeLessThan(50);
  expect(lift).toBeGreaterThan(hind);
  expect(frames[fore]!.flex).toBeGreaterThan(0);
  expect(frames[lift]!.flex).toBeLessThan(0);
});

it('en descenso alterna impulsos de distinta amplitud y sigue planeando entre ellos', () => {
  const closures: number[] = [];
  const peaks: number[] = [];
  let open = 0, longestGlide = 0, peak = 0;
  let previous = wingbeat(0,1);
  for (let ms = 5; ms < 3000; ms += 5) {
    const frame = wingbeat(ms,1);
    if (frame.fold > 55 && previous.fold <= 55) closures.push(ms);
    peak = Math.max(peak,frame.fold);
    if (frame.fold <= 55 && previous.fold > 55) { peaks.push(peak); peak = 0; }
    open = frame.fold < 12 && frame.hindFold < 12 ? open+5 : 0;
    longestGlide = Math.max(longestGlide,open);
    previous = frame;
  }
  const intervals = closures.slice(1).map((ms,i) => ms-closures[i]!);
  expect(closures.length).toBeGreaterThan(4);
  expect(Math.max(...intervals)-Math.min(...intervals)).toBeGreaterThan(150);
  expect(Math.max(...peaks)-Math.min(...peaks)).toBeGreaterThan(5);
  expect(longestGlide).toBeGreaterThan(220);
  expect(wingbeat(115,1).advance).toBeGreaterThan(wingbeat(40,1).advance);
});

it('las dos bisagras se proyectan en espejo al volar recto y cambian de profundidad en el viraje', () => {
  const coefficients = (matrix: string): number[] => matrix.substring(7,matrix.length-1).split(',').map(Number);
  const left = coefficients(wingProjection(56,0,-1,.3));
  const right = coefficients(wingProjection(56,0,1,.3));
  expect(left[0]).toBe(right[0]);
  expect(left[1]).toBeCloseTo(-right[1]!);
  expect(left[1]).toBeGreaterThan(.2);
  const banked = coefficients(wingProjection(56,15,1,.3));
  expect(banked[0]).toBeLessThan(right[0]!);
  expect(wingProjection(0,0,-1,.3)).toBe('matrix(1,0,0,1,0,0)');
});

it('al descender se distingue el ala cerrada y abierta y la apertura compensa la caída', () => {
  const frames = Array.from({ length: 60 }, (_,i) => wingbeat(i * 1000/30, 1));
  let folded = 0, open = 0, counteractedGravity = 0;
  for (let i=1; i<frames.length; i++) {
    const frame = frames[i]!, previous = frames[i-1]!;
    if (frame.fold > 69 && previous.fold > 69) folded++;
    if (frame.fold < 10 && previous.fold < 10) open++;
    if (frame.fold < previous.fold && frame.liftTime - previous.liftTime > 1000/30) counteractedGravity++;
  }
  expect(folded).toBeGreaterThan(3);
  expect(open).toBeGreaterThan(3);
  expect(counteractedGravity).toBeGreaterThan(3);
});
