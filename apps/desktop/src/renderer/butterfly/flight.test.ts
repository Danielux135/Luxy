import { expect, it } from 'vitest';
import { flightFrame, planFlight, samePoint } from './flight.js';

const start = { x: 60, y: 120, size: 78 };
const end = { x: 350, y: 520, size: 34 };
it.each([[390,600],[1440,900]])('encuadra el arco y conserva la posición al redirigir en %i × %i', (width,height) => {
  const flight = planFlight(start, end, width, height, 0, false);
  expect(flight.duration).toBeGreaterThanOrEqual(300);
  expect(flight.duration).toBeLessThanOrEqual(500);
  const mid = flightFrame(flight, flight.duration / 2);
  expect(mid.y).toBeLessThan(start.y);
  expect(mid.y - mid.size / 2).toBeGreaterThan(0);
  expect(mid.size).toBeGreaterThan(end.size);
  expect(mid.size).toBeLessThan(start.size);
  const redirected = planFlight(mid, start, width, height, 200, false);
  expect(samePoint(flightFrame(redirected, 200), mid)).toBe(true);
  expect(flightFrame(redirected, 800)).toMatchObject({ ...start, done: true });
});
it('un cambio de ventana sólo pinta los extremos y hace el cambio con opacidad cero', () => {
  const flight = planFlight(start,end,1024,720,0,true);
  expect(flightFrame(flight, flight.duration * .49)).toMatchObject(start);
  expect(flightFrame(flight, flight.duration / 2)).toMatchObject({ ...end, opacity: 0 });
  expect(flightFrame(flight, flight.duration)).toMatchObject({ ...end, opacity: 1 });
});
