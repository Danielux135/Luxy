// ritmo del sondeo del agente contra el gateway
//
// POR QUE EXISTE: el agente solo hace conexiones salientes (decision 2 de
// `docs/decisions/0001-luxy-architecture.md`), asi que preguntar es su unico
// canal. Con una cadencia fija, preguntar lo bastante rapido para que un
// trabajo arranque al momento obliga a preguntar igual de rapido toda la noche:
// medido el 2026-12-01, tres bucles fijos gastaban el 71 % del limite diario
// del plan gratuito de Cloudflare con la maquina encendida y sin hacer nada.
//
// La salida es espaciar las vueltas cuando no pasa nada y volver al suelo en
// cuanto pasa algo, igual que ya hace el sondeo de AI Horde
// (`apps/agent/src/providers/horde.ts`). Aqui vive la parte pura para que la
// compartan el claim y el control, y para que tenga prueba propia.
//
// El techo no es un gusto: es lo que impide que la ventana de presencia caduque
// entre dos contactos con exito. Por eso se deriva de `offlineAfterSeconds`,
// que el gateway anuncia en la respuesta del claim, y no de una constante local.

import { computeBackoffDelay } from './backoff.js';

/**
 * contactos que deben caber en la ventana de presencia.
 *
 * con uno solo, cualquier peticion lenta o perdida marcaria la maquina como
 * desconectada; con este margen hacen falta varios fallos seguidos.
 */
export const PRESENCE_SAFETY_TICKS = 3;

/** renovaciones que deben caber en un lease antes de que caduque */
export const LEASE_SAFETY_TICKS = 8;

/**
 * suelo del sondeo de control mientras un trabajo corre.
 *
 * quien acaba de lanzar un trabajo es quien lo cancela, asi que los primeros
 * segundos se miran rapido y el espaciado llega despues.
 */
export const CONTROL_FLOOR_MS = 3000;

/** limites entre los que se mueve una cadencia */
export interface RhythmBounds {
  floorMs: number;
  ceilingMs: number;
}

/** estado inmutable del ritmo: solo cuenta las vueltas sin novedad */
export interface RhythmState {
  idleTicks: number;
}

export const INITIAL_RHYTHM: RhythmState = { idleTicks: 0 };

/** lo que ha pasado en la ultima vuelta */
export type RhythmSignal = 'activity' | 'quiet';

/**
 * espera maxima que no deja caducar la ventana de presencia.
 *
 * `offlineAfterSeconds` lo decide el gateway, no el agente: asi relajar la
 * ventana en el Worker baja el consumo sin tocar ni una linea del agente.
 */
export function presenceCeilingMs(
  offlineAfterSeconds: number,
  ticks: number = PRESENCE_SAFETY_TICKS,
): number {
  const safeTicks = Math.max(1, Math.floor(ticks));
  return Math.max(1, Math.floor((offlineAfterSeconds * 1000) / safeTicks));
}

/**
 * limites del claim, el unico canal mientras no hay trabajo.
 *
 * el suelo es `pollIntervalMs` tal cual: asi el valor que ya esta escrito en
 * los `config.json` de cada maquina sigue mandando en la respuesta inmediata, y
 * lo unico que cambia es cuanto se espacia cuando no pasa nada.
 */
export function claimBounds(pollIntervalMs: number, offlineAfterSeconds: number): RhythmBounds {
  const ceiling = presenceCeilingMs(offlineAfterSeconds);
  return { floorMs: pollIntervalMs, ceilingMs: Math.max(pollIntervalMs, ceiling) };
}

/**
 * limites del control, el unico canal mientras un trabajo corre.
 *
 * manda el mas corto de los dos plazos que hay que respetar: la ventana de
 * presencia y el lease del trabajo. Con un lease corto el lease gana, y por eso
 * no vale un literal: `leaseSeconds` es configurable por maquina.
 */
export function controlBounds(offlineAfterSeconds: number, leaseSeconds: number): RhythmBounds {
  const byPresence = presenceCeilingMs(offlineAfterSeconds);
  const byLease = Math.max(1, Math.floor((leaseSeconds * 1000) / LEASE_SAFETY_TICKS));
  return {
    floorMs: CONTROL_FLOOR_MS,
    ceilingMs: Math.max(CONTROL_FLOOR_MS, Math.min(byPresence, byLease)),
  };
}

/**
 * avanza el ritmo.
 *
 * la actividad devuelve al suelo en UN paso, no gradualmente: si acaba de
 * llegar un trabajo es probable que venga otro, y hacer esperar al segundo lo
 * que se tardo en espaciar seria el peor momento para ir despacio.
 */
export function advanceRhythm(state: RhythmState, signal: RhythmSignal): RhythmState {
  if (signal === 'activity') return INITIAL_RHYTHM;
  return { idleTicks: state.idleTicks + 1 };
}

/**
 * espera de la siguiente vuelta, dentro de los limites.
 *
 * reutiliza `computeBackoffDelay` en vez de calcular otra progresion: es la
 * misma forma que ya usa toda la red saliente, y su jitter evita que dos
 * maquinas que arrancaron juntas pregunten siempre a la vez.
 */
export function nextRhythmDelay(
  state: RhythmState,
  bounds: RhythmBounds,
  random: () => number = Math.random,
): number {
  const { floorMs, ceilingMs } = bounds;
  const ceiling = Math.max(floorMs, ceilingMs);
  const computed = computeBackoffDelay(
    state.idleTicks,
    { baseDelayMs: floorMs, maxDelayMs: ceiling, jitter: 0.3 },
    random,
  );
  return Math.min(ceiling, Math.max(floorMs, computed));
}
