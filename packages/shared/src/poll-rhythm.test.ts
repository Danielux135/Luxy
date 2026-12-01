import { describe, it, expect } from 'vitest';
import {
  CONTROL_FLOOR_MS,
  INITIAL_RHYTHM,
  advanceRhythm,
  claimBounds,
  controlBounds,
  nextRhythmDelay,
  presenceCeilingMs,
} from './poll-rhythm.js';
import { DEFAULT_JOB_LEASE_SECONDS, DEFAULT_MACHINE_OFFLINE_SECONDS } from './constants.js';
import type { RhythmBounds } from './poll-rhythm.js';

/** anula el jitter: `computeBackoffDelay` centra la desviacion en este valor */
const noJitter = (): number => 0.5;

/** las esperas de las primeras vueltas sin novedad, en orden */
function series(bounds: RhythmBounds, turns: number): number[] {
  const delays: number[] = [];
  let state = INITIAL_RHYTHM;
  for (let turn = 0; turn < turns; turn += 1) {
    delays.push(nextRhythmDelay(state, bounds, noJitter));
    state = advanceRhythm(state, 'quiet');
  }
  return delays;
}

describe('presenceCeilingMs', () => {
  it('deja caber varios contactos en la ventana de presencia', () => {
    expect(presenceCeilingMs(DEFAULT_MACHINE_OFFLINE_SECONDS)).toBe(15_000);
  });

  it('relaja el techo si el gateway anuncia una ventana mayor', () => {
    // es el ajuste que baja el consumo sin tocar ni una linea del agente
    expect(presenceCeilingMs(120)).toBe(40_000);
  });

  it('nunca devuelve cero, ni con una ventana absurda', () => {
    expect(presenceCeilingMs(1)).toBeGreaterThan(0);
    expect(presenceCeilingMs(0)).toBeGreaterThan(0);
  });
});

describe('claimBounds', () => {
  it('espacia desde el suelo hasta el techo y nunca retrocede', () => {
    const delays = series(claimBounds(2000, DEFAULT_MACHINE_OFFLINE_SECONDS), 5);
    expect(delays).toEqual([2000, 4000, 8000, 15_000, 15_000]);
    for (let i = 1; i < delays.length; i += 1) {
      expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]!);
    }
  });

  it('ninguna espera agota la ventana de presencia', () => {
    // si una sola espera pasara de la ventana, la maquina parpadearia a
    // desconectada entre dos contactos con exito
    const bounds = claimBounds(2000, DEFAULT_MACHINE_OFFLINE_SECONDS);
    const techo = presenceCeilingMs(DEFAULT_MACHINE_OFFLINE_SECONDS);
    for (const delay of series(bounds, 12)) expect(delay).toBeLessThanOrEqual(techo);
  });

  it('respeta un suelo mas bajo que el habitual', () => {
    // `pollIntervalMs` admite 500 y hay pruebas del host que lo usan
    expect(claimBounds(500, DEFAULT_MACHINE_OFFLINE_SECONDS).floorMs).toBe(500);
    expect(series(claimBounds(500, DEFAULT_MACHINE_OFFLINE_SECONDS), 1)).toEqual([500]);
  });

  it('no baja del suelo aunque el techo sea menor', () => {
    const bounds = claimBounds(30_000, DEFAULT_MACHINE_OFFLINE_SECONDS);
    expect(bounds.ceilingMs).toBe(30_000);
    expect(series(bounds, 2)).toEqual([30_000, 30_000]);
  });

  it('con el jitter puesto sigue dentro de los limites', () => {
    const bounds = claimBounds(2000, DEFAULT_MACHINE_OFFLINE_SECONDS);
    let state = INITIAL_RHYTHM;
    for (const random of [() => 0, () => 1, () => 0.25, () => 0.75]) {
      const delay = nextRhythmDelay(state, bounds, random);
      expect(delay).toBeGreaterThanOrEqual(bounds.floorMs);
      expect(delay).toBeLessThanOrEqual(bounds.ceilingMs);
      state = advanceRhythm(state, 'quiet');
    }
  });
});

describe('controlBounds', () => {
  it('arranca rapido y se espacia hasta el techo con el lease por defecto', () => {
    const delays = series(
      controlBounds(DEFAULT_MACHINE_OFFLINE_SECONDS, DEFAULT_JOB_LEASE_SECONDS),
      5,
    );
    expect(delays).toEqual([3000, 6000, 12_000, 15_000, 15_000]);
  });

  it('con un lease corto manda el lease, no la presencia', () => {
    // `leaseSeconds` admite 30: un techo fijo dejaria dos renovaciones por lease
    const bounds = controlBounds(DEFAULT_MACHINE_OFFLINE_SECONDS, 30);
    expect(bounds.ceilingMs).toBe(3750);
    expect(bounds.ceilingMs).toBeLessThan(presenceCeilingMs(DEFAULT_MACHINE_OFFLINE_SECONDS));
  });

  it('nunca baja del suelo de control', () => {
    expect(controlBounds(DEFAULT_MACHINE_OFFLINE_SECONDS, 30).floorMs).toBe(CONTROL_FLOOR_MS);
    // con un lease ridiculo el techo se queda en el suelo, no por debajo
    expect(controlBounds(DEFAULT_MACHINE_OFFLINE_SECONDS, 1).ceilingMs).toBe(CONTROL_FLOOR_MS);
  });

  it('deja varias renovaciones dentro del lease', () => {
    const lease = DEFAULT_JOB_LEASE_SECONDS * 1000;
    const bounds = controlBounds(DEFAULT_MACHINE_OFFLINE_SECONDS, DEFAULT_JOB_LEASE_SECONDS);
    expect(lease / bounds.ceilingMs).toBeGreaterThanOrEqual(4);
  });
});

describe('advanceRhythm', () => {
  it('vuelve al suelo en un solo paso desde cualquier espera', () => {
    const bounds = claimBounds(2000, DEFAULT_MACHINE_OFFLINE_SECONDS);
    let state = INITIAL_RHYTHM;
    for (let turn = 0; turn < 10; turn += 1) state = advanceRhythm(state, 'quiet');
    expect(nextRhythmDelay(state, bounds, noJitter)).toBe(bounds.ceilingMs);

    const awake = advanceRhythm(state, 'activity');
    expect(awake).toEqual(INITIAL_RHYTHM);
    expect(nextRhythmDelay(awake, bounds, noJitter)).toBe(bounds.floorMs);
  });

  it('no modifica el estado que recibe', () => {
    const state = { idleTicks: 3 };
    advanceRhythm(state, 'quiet');
    advanceRhythm(state, 'activity');
    expect(state.idleTicks).toBe(3);
  });
});
