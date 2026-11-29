import { z } from 'zod';

const agentClock = z.object({ firstOutputMs: z.number().int().nonnegative(), durationMs: z.number().int().nonnegative() });

/** el resultado y el primer texto deben venir del mismo reloj del agente */
export function measuredFirstText(metadata: Record<string, unknown>, duration: number): number | null {
  const clock = agentClock.safeParse(metadata);
  return clock.success && clock.data.durationMs === duration && clock.data.firstOutputMs <= duration
    ? clock.data.firstOutputMs : null;
}

export interface ReplayTrack {
  slot: 'A' | 'B';
  model: string;
  first: number | null;
  end: number | null;
}

export function replayStops(tracks: readonly ReplayTrack[]): number[] {
  const times = new Set<number>([0]);
  for (const track of tracks) {
    if (track.first !== null) times.add(track.first);
    if (track.end !== null) times.add(track.end);
  }
  return [...times].sort((a,b) => a-b);
}

const seconds = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 });
export function replayTime(value: number | null): string {
  return value === null ? 'Sin dato' : value < 1000 ? value + ' ms' : seconds.format(value / 1000) + ' s';
}

export function compareReplay(tracks: readonly ReplayTrack[], field: 'first' | 'end'): string | null {
  const [a,b] = tracks;
  if (!a || !b || a[field] === null || b[field] === null) return null;
  const diff = a[field] - b[field];
  const action = field === 'first' ? 'mostrar el primer texto' : 'terminar';
  if (diff === 0) return 'Ambos tardaron lo mismo en ' + action + '.';
  return (diff < 0 ? a.slot : b.slot) + ' tardó ' + replayTime(Math.abs(diff)) + ' menos en ' + action + '.';
}
