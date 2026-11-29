import { clipAtWord, type AgentStatus, type StudioJob } from '@luxy/shared';
import { parseConversationMetadata, type ConversationSummary } from '../conversation.js';
import { canDecideStudioJob, parseStudioDecision } from '../studio-decision.js';
import type { PendingJob } from '../useAgent.js';

export type RecentThread = { id: string; title: string };
type Destination = { page: 'jobs' | 'chat' | 'approvals'; id?: string };

/** los títulos de Inicio salen de la misma biblioteca de Studio; Privado tiene su propio almacén */
export function latestActiveThread(threads: ConversationSummary[]): RecentThread | null {
  const thread = threads.find((item) => item.archivedAt === null);
  return thread ? { id: thread.id, title: thread.title } : null;
}

export function jobTitle(text: string, shortId: string): string {
  const title = text.trim().replace(/\s+/g, ' ');
  return clipAtWord(title, 88) || shortId;
}

type Spotlight = {
  label: string; title: string; detail: string; button: string; destination: Destination;
};

/** una decisión del equipo ya confirmada gana mientras llega al historial */
export function needsDeskReview(job: StudioJob, pending: PendingJob[]): boolean {
  const local = pending.find((item) => item.jobId === job.id);
  if (local?.committed) return false;
  if (!local || local.filesChanged <= 0) return canDecideStudioJob(job);
  const state = parseStudioDecision(job.metadata)?.state;
  return state === undefined || state === 'failed';
}

export function workbenchSpotlight(
  jobs: StudioJob[], pending: PendingJob[], active: AgentStatus['activeJob'], thread: RecentThread | null,
  historyState: 'loading' | 'failed' | 'ready',
): Spotlight {
  const local = pending.find((item) => {
    if (item.committed || item.filesChanged <= 0) return false;
    const row = jobs.find((job) => job.id === item.jobId);
    return !row || needsDeskReview(row, pending);
  });
  const persisted = jobs.find((job) => needsDeskReview(job, pending));
  const item = local ?? persisted;
  if (item) {
    const matching = local ? jobs.find((row) => row.id === local.jobId) : persisted;
    const count = local?.filesChanged ?? matching?.metadata['filesChanged'];
    const fileCount = typeof count === 'number' ? ' · ' + count + (count === 1 ? ' archivo modificado' : ' archivos modificados') : '';
    return { label: 'Pendiente de revisión', title: jobTitle(matching?.prompt ?? local?.summary ?? '', item.shortId),
      detail: item.projectAlias + fileCount, button: 'Revisar cambios',
      destination: matching ? { page: 'jobs', id: matching.id } : { page: 'approvals' } };
  }
  if (active) {
    const row = jobs.find((job) => job.shortId === active.shortId && job.projectAlias === active.projectAlias);
    const chat = row ? parseConversationMetadata(row) : null;
    return { label: 'En curso', title: chat?.title ?? jobTitle(row?.prompt ?? '', active.shortId),
      detail: active.projectAlias + ' · ' + active.provider, button: chat ? 'Ver conversación' : 'Ver trabajos',
      destination: chat ? { page: 'chat', id: chat.conversationId } : { page: 'jobs', id: row?.id } };
  }
  if (thread) return { label: 'Conversación reciente', title: thread.title,
    detail: 'Guardada en Conversaciones › Activas', button: 'Retomar conversación',
    destination: { page: 'chat', id: thread.id } };
  if (historyState === 'loading') return { label: 'Historial de Studio', title: 'Consultando tu actividad…',
    detail: 'Puedes abrir Conversaciones mientras se carga.', button: 'Abrir conversaciones', destination: { page: 'chat' } };
  if (historyState === 'failed') return { label: 'Historial de Studio', title: 'Historial sin actualizar',
    detail: 'Puedes volver a consultarlo desde Conversaciones.', button: 'Abrir conversaciones', destination: { page: 'chat' } };
  return { label: 'Espacio de trabajo', title: '¿En qué quieres trabajar?',
    detail: 'Abre una conversación o prepara un trabajo en uno de tus proyectos.',
    button: 'Abrir conversaciones', destination: { page: 'chat' } };
}
