import type { StudioJob } from '@luxy/shared';

export function workspaceJob(overrides: Partial<StudioJob> = {}): StudioJob {
  return {
    id: 'source-one', shortId: 'LUX-1', origin: 'studio', targetMachineId: null, provider: 'codex',
    model: 'Modelo A', projectAlias: 'norte', prompt: '¿Qué cambiarías?', status: 'completed',
    priority: 0, claimedBy: null, startedAt: null, completedAt: null,
    resultSummary: 'La prueba de tipografía mejora la lectura.', errorMessage: null,
    createdAt: '2026-10-01T10:00:00Z', metadata: {
      studioMode: 'conversation', conversationId: 'thread', conversationTurnId: 'turn',
      conversationTitle: 'Notas de diseño', conversationUserMessage: '¿Qué cambiarías?', comparisonIndex: 0,
    },
    ...overrides,
  };
}
