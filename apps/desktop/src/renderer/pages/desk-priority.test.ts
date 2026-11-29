import type { AgentStatus, StudioJob } from '@luxy/shared';
import { describe, expect, it } from 'vitest';
import { groupConversations } from '../conversation.js';
import type { PendingJob } from '../useAgent.js';
import { latestActiveThread, workbenchSpotlight } from './desk-priority.js';

const job: StudioJob = {
  id: '11111111-1111-4111-8111-111111111111', shortId: 'LUX-A',
  origin: 'studio', targetMachineId: null, provider: 'codex', model: null, projectAlias: 'atlas',
  prompt: 'Añadir el desnivel de la etapa', status: 'completed', priority: 0, claimedBy: null,
  startedAt: null, completedAt: null, resultSummary: null, errorMessage: null, metadata: {}, createdAt: '2026-01-01',
};
const diff = { ...job, metadata: { worktreePath: 'carpeta', branch: 'cambios', filesChanged: 2 } };
const pending: PendingJob = {
  jobId: job.id, shortId: job.shortId, projectAlias: job.projectAlias, worktreePath: 'carpeta',
  branch: 'cambios', summary: 'Resumen de la revisión', filesChanged: 2, testsFailed: 0,
  at: '2026-01-01', lastAction: null, committed: false,
};
const active: NonNullable<AgentStatus['activeJob']> = {
  shortId: job.shortId, provider: job.provider, projectAlias: job.projectAlias, startedAt: '2026-01-01',
};
const chat = { ...job, metadata: { studioMode: 'conversation', conversationId: 'hilo', conversationTurnId: 'turno',
  conversationTitle: 'Mapa de enero', conversationUserMessage: 'El mapa', comparisonIndex: 0 } };

describe('prioridad de la mesa de trabajo', () => {
  it('reabre la revisión persistida antes que la tarea activa o la conversación', () => {
    expect(workbenchSpotlight([diff], [], active, { id: 'hilo', title: 'Mapa' }, 'ready')).toMatchObject({
      title: job.prompt, detail: 'atlas · 2 archivos modificados', destination: { page: 'jobs', id: job.id },
    });
  });
  it('dirige a las decisiones locales si el trabajo aún no figura en el historial del gateway', () => {
    expect(workbenchSpotlight([], [pending], active, null, 'loading')).toMatchObject({
      title: pending.summary, destination: { page: 'approvals' },
    });
  });
  it.each(['pending','discarded','applied'])('descarta un aviso antiguo tras una decisión %s', (state) => {
    const decided = { ...diff, metadata: { ...diff.metadata, studioDecision: { action: 'commit', state } } };
    expect(workbenchSpotlight([decided], [pending], null, null, 'ready').label).toBe('Espacio de trabajo');
  });
  it('no repite una decisión ya confirmada aunque el gateway aún ofrezca el diff', () => {
    expect(workbenchSpotlight([diff], [{ ...pending, committed: true }], active, null, 'ready').label).toBe('En curso');
  });
  it('sigue la conversación activa por su identificador y el trabajo por el suyo', () => {
    expect(workbenchSpotlight([chat], [], active, null, 'ready').destination).toEqual({ page: 'chat', id: 'hilo' });
    expect(workbenchSpotlight([job], [], active, null, 'ready').destination).toEqual({ page: 'jobs', id: job.id });
  });
  it('retoma un hilo activo del historial y excluye los archivados incluso tras cambiar su carpeta', () => {
    const archived = { ...chat, createdAt: '2026-01-02', metadata: { ...chat.metadata, conversationArchivedAt: '2026-01-02' } };
    const recent = latestActiveThread(groupConversations([job, chat]));
    expect(recent).toEqual({ id: 'hilo', title: 'Mapa de enero' });
    expect(latestActiveThread(groupConversations([archived, chat]))).toBeNull();
    expect(workbenchSpotlight([], [], null, recent, 'ready').destination).toEqual({ page: 'chat', id: 'hilo' });
  });
  it('distingue espera, fallo y un historial que de verdad está vacío', () => {
    expect(workbenchSpotlight([], [], null, null, 'loading').title).toContain('Consultando');
    expect(workbenchSpotlight([], [], null, null, 'failed').title).toContain('sin actualizar');
    expect(workbenchSpotlight([], [], null, null, 'ready').title).toBe('¿En qué quieres trabajar?');
  });
});
