import { describe, expect, it } from 'vitest';
import type { StudioJob } from '@luxy/shared';
import { groupConversations } from '../conversation.js';
import type { PendingJob } from '../useAgent.js';
import { deskOperations, deskThreads, threadTimeline } from './daily-desk.js';

const base: StudioJob = { id: 'job', shortId: 'LUX-A', origin: 'studio', targetMachineId: null,
  provider: 'codex', model: null, projectAlias: 'libro', prompt: 'Ordenar los capítulos', status: 'completed', priority: 0,
  claimedBy: null, startedAt: null, completedAt: null, resultSummary: null, errorMessage: null, metadata: {},
  createdAt: '2026-11-19T12:00:00' };
const review = { ...base, metadata: { worktreePath: 'mesa', branch: 'cambio', filesChanged: 4 } };
const local: PendingJob = { jobId: base.id, shortId: base.shortId, projectAlias: base.projectAlias, worktreePath: 'mesa',
  branch: 'cambio', summary: 'Ordenar el índice', filesChanged: 2, testsFailed: 0, at: base.createdAt, lastAction: null, committed: false };
const active = { shortId: base.shortId, projectAlias: base.projectAlias, provider: base.provider, startedAt: base.createdAt };
function chat(id: string, turn: string, at: string): StudioJob {
  return { ...base, id: id + turn, createdAt: at, metadata: { studioMode: 'conversation', conversationId: id,
    conversationTurnId: turn, conversationTitle: 'Hilo ' + id, conversationUserMessage: 'Pregunta ' + turn, comparisonIndex: 0 } };
}

describe('fechas de la mesa diaria', () => {
  it('abre el último turno de la fecha y cuenta una sola vez el hilo y el turno comparado', () => {
    const first = chat('a', '1', '2026-11-18T09:30:00');
    const second = chat('a', '2', '2026-11-18T15:00:00');
    const comparison = { ...second, id: 'comparison', resultSummary: 'Una respuesta visible', metadata: { ...second.metadata, comparisonIndex: 1 } };
    const last = chat('a', '3', '2026-11-19T09:30:00');
    const other = chat('b', '4', '2026-11-19T08:30:00');
    const timeline = threadTimeline(groupConversations([last, first, comparison, second, other]));
    expect(timeline.days).toEqual([{ day: '2026-11-18', count: 1 }, { day: '2026-11-19', count: 2 }]);
    expect(deskThreads(timeline, '2026-11-18').rows).toMatchObject([{ id: 'a', turnId: '2', preview: 'Una respuesta visible' }]);
    expect(deskThreads(timeline, null).rows).toMatchObject([{ id: 'a', turnId: '3', preview: 'Pregunta 3' }, { id: 'b', turnId: '4' }]);
  });
  it('conserva los registros antiguos y sin fecha en Todas y excluye archivados o metadatos ilegibles', () => {
    const archived = chat('archived', 'a', base.createdAt);
    archived.metadata['conversationArchivedAt'] = base.createdAt;
    const invalid = { ...base, metadata: { studioMode: 'conversation' } };
    const dated = Array.from({ length: 6 }, (_, i) => chat(String(i), 't', '2026-11-' + (10 + i) + 'T12:00:00'));
    const timeline = threadTimeline(groupConversations([archived, invalid, ...dated, chat('undated', 't', 'sin fecha')]));
    expect(timeline.days.map((item) => item.day)).toEqual(['2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']);
    const fallback = deskThreads(timeline, '2026-11-10');
    expect(fallback.day).toBeNull();
    expect(fallback.rows).toHaveLength(7);
    expect(fallback.rows.at(-1)?.day).toBeNull();
  });
});

describe('operaciones de la mesa diaria', () => {
  it('deduplica el historial y las revisiones del agente, con destino por id o aprobación local', () => {
    const onlyHere = { ...local, jobId: 'local', at: '2026-11-20T13:00:00' };
    expect(deskOperations([review, review], [local, onlyHere], null).reviews).toMatchObject([
      { key: 'local', state: '2 archivos', target: { page: 'approvals', id: 'local' } },
      { key: base.id, state: '2 archivos', target: { page: 'jobs', id: base.id } },
    ]);
    expect(deskOperations([review], [{ ...local, committed: true }], null).reviews).toEqual([]);
  });
  it('conserva los estados no terminales y separa un hilo activo de la cola de tareas', () => {
    const queued: StudioJob = { ...base, id: 'q', shortId: 'LUX-Q', status: 'queued' };
    const running: StudioJob = { ...base, status: 'running' };
    const activity = deskOperations([base, queued, running], [], active);
    expect(activity.ongoing).toHaveLength(2);
    expect(activity.ongoing.map((item) => item.state)).toEqual(expect.arrayContaining(['En cola', 'En este equipo']));
    expect(deskOperations([chat('a', 't', base.createdAt), queued], [], active).ongoing.map((item) => item.key)).toEqual(['q']);
    expect(deskOperations([], [], active).ongoing[0]?.target).toEqual({ page: 'jobs' });
  });
  it('respeta decisiones ya aplicadas y no interpreta un turno de conversación dañado como tarea', () => {
    const decided = { ...review, metadata: { ...review.metadata, studioDecision: { action: 'commit', state: 'applied' } } };
    const sessions: StudioJob[] = ['conversation', 'evaluation'].map((mode) => ({ ...base, id: mode, status: 'running', metadata: { studioMode: mode } }));
    expect(deskOperations([decided, ...sessions], [local], null)).toEqual({ reviews: [], ongoing: [] });
  });
});
