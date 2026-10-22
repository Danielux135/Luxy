import { describe, expect, it } from 'vitest';
import type { StudioJob, StudioJobEvent } from '@luxy/shared';
import { callMetricsOf, visibleStudioEvents } from './studio-detail.js';

function job(metadata: Record<string, unknown>): StudioJob {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    shortId: 'LUX-TEST',
    origin: 'studio',
    targetMachineId: null,
    provider: 'deepseek',
    model: null,
    projectAlias: 'demo',
    prompt: 'prueba',
    status: 'completed',
    priority: 0,
    claimedBy: null,
    startedAt: null,
    completedAt: null,
    resultSummary: null,
    errorMessage: null,
    metadata,
    createdAt: '2026-08-20T08:00:00.000Z',
  };
}

describe('callMetricsOf', () => {
  it('lee las llamadas efectivas al modelo y las herramientas', () => {
    expect(callMetricsOf(job({ callMetrics: { modelCalls: 4, toolCalls: 7 } }))).toEqual({
      modelCalls: 4,
      toolCalls: 7,
    });
  });

  it('no inventa datos para trabajos anteriores o metadatos manipulados', () => {
    expect(callMetricsOf(job({}))).toBeNull();
    expect(callMetricsOf(job({ callMetrics: { modelCalls: -1, toolCalls: 2 } }))).toBeNull();
    expect(callMetricsOf(job({ callMetrics: { modelCalls: 2.5, toolCalls: 2 } }))).toBeNull();
  });
});

// LUX-GKED (2026-10-22): la respuesta final salia dos veces en la lista,
// primero cortada (el aviso de las 400 letras) y despues entera
describe('visibleStudioEvents', () => {
  let secuencia = 0;
  function evento(type: StudioJobEvent['type'], message: string): StudioJobEvent {
    secuencia += 1;
    return { sequence: secuencia, type, message, metadata: {}, createdAt: '2026-10-22T06:35:00Z' };
  }

  it('deja solo el aviso mas completo de una misma respuesta', () => {
    const corta = 'No hay comandos de comprobación configurados en el proyecto';
    const entera = `${corta} (tests, lint y build no están definidos). Contenido final: hola, adiós, fin.`;
    const eventos = [
      evento('phase', 'run_lint: hecho'),
      evento('provider_output', corta),
      evento('provider_output', entera),
      evento('log', 'el proyecto no tiene comandos de comprobacion configurados'),
    ];
    expect(visibleStudioEvents(eventos).map((item) => item.message)).toEqual([
      'run_lint: hecho',
      entera,
      'el proyecto no tiene comandos de comprobacion configurados',
    ]);
  });

  it('una cadena de avisos que crecen se queda en el ultimo, aunque haya otro evento en medio', () => {
    const eventos = [
      evento('provider_output', 'a'.repeat(400)),
      evento('phase', 'Ollama Cloud sigue pensando'),
      evento('provider_output', 'a'.repeat(800)),
      evento('provider_output', 'a'.repeat(900)),
    ];
    expect(visibleStudioEvents(eventos).map((item) => item.message.length)).toEqual([
      'Ollama Cloud sigue pensando'.length,
      900,
    ]);
  });

  it('no esconde el texto de vueltas distintas ni el de un aviso que no se continua', () => {
    const eventos = [
      evento('provider_output', 'I will start by checking the current state of the worktree.'),
      evento('phase', 'git_status: hecho'),
      evento('provider_output', 'El archivo hola.txt ya existe con dos líneas.'),
      evento('provider_output', 'Resumen final distinto.'),
    ];
    expect(visibleStudioEvents(eventos)).toEqual(eventos);
  });

  it('no cambia el orden ni toca una lista sin avisos de salida', () => {
    const eventos = [evento('phase', 'uno'), evento('warning', 'dos'), evento('log', 'tres')];
    expect(visibleStudioEvents(eventos)).toEqual(eventos);
    expect(visibleStudioEvents([])).toEqual([]);
  });
});
