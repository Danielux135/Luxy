import type { StoredModelEvaluationResult } from '@luxy/shared';
import type { Tone } from '../ui/primitives.js';

export const RESULT_LABELS: Record<StoredModelEvaluationResult['status'], string> = {
  passed: 'Validada',
  failed: 'No supera los checks',
  not_scored: 'Sin puntuar',
};

export function resultTone(status: StoredModelEvaluationResult['status']): Tone {
  if (status === 'passed') return 'ok';
  if (status === 'failed') return 'fault';
  return 'warn';
}

export function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('es-ES', { hour12: false });
}

export function responseTime(milliseconds: number): string {
  if (milliseconds < 1000) return `${milliseconds.toLocaleString()} ms`;
  if (milliseconds < 60_000)
    return `${(milliseconds / 1000).toFixed(1)} s (${milliseconds.toLocaleString()} ms)`;
  return `${(milliseconds / 60_000).toFixed(1)} min (${milliseconds.toLocaleString()} ms)`;
}

export function durationLabel(result: StoredModelEvaluationResult): string {
  if (result.responseOutcome === 'failed') return 'Duracion hasta el fallo';
  if (result.responseOutcome === 'cancelled') return 'Duracion hasta la cancelacion';
  if (result.responseOutcome === 'timed_out') return 'Duracion hasta agotar el tiempo';
  return 'Tiempo de respuesta';
}
