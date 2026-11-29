import { clipAtWord, type AgentStatus, type JobStatus, type StudioJob } from '@luxy/shared';
import { groupConversationTurns, type ConversationSummary } from '../conversation.js';
import type { PendingJob } from '../useAgent.js';
import { jobTitle, needsDeskReview } from './desk-priority.js';

const MAX_DAYS = 5;
const localDay = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });

type ThreadEntry = { id: string; turnId: string; title: string; preview: string; project: string; day: string | null; at: number };
type ActionTarget = { page: 'jobs'; id?: string } | { page: 'approvals'; id: string };
export type DeskOperation = { key: string; title: string; project: string; state: string; at: string; target: ActionTarget };

export function threadTimeline(threads: ConversationSummary[]) {
  const entries: ThreadEntry[] = [];
  for (const thread of threads) {
    if (thread.archivedAt) continue;
    for (const turn of groupConversationTurns(thread.jobs)) {
      const source = turn.jobs.find((job) => job.resultSummary?.trim()) ?? turn.jobs[0];
      if (!source) continue;
      const at = Date.parse(turn.createdAt);
      const day = Number.isFinite(at) ? localDay.format(at) : null;
      entries.push({ id: thread.id, title: thread.title, turnId: turn.id, project: source.projectAlias,
        preview: clipAtWord((source.resultSummary?.trim() || turn.userMessage).replace(/\s+/g, ' '), 170),
        day, at: Number.isFinite(at) ? at : -Infinity });
    }
  }
  entries.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id) || a.turnId.localeCompare(b.turnId));
  const byDay = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (!entry.day) continue;
    const ids = byDay.get(entry.day) ?? new Set<string>();
    ids.add(entry.id);
    byDay.set(entry.day, ids);
  }
  const days = [...byDay].slice(0, MAX_DAYS).reverse().map(([day, ids]) => ({ day, count: ids.size }));
  return { entries, days };
}

/** al cambiar el historial desaparece la fecha que ya no está entre las consultables */
export function deskThreads(timeline: ReturnType<typeof threadTimeline>, requested: string | null) {
  const day = timeline.days.find((item) => item.day === requested)?.day ?? null;
  const seen = new Set<string>();
  const rows = timeline.entries.filter((entry) => {
    if ((day && day !== entry.day) || seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
  return { day, rows };
}

function workflowState(status: JobStatus): string | null {
  switch (status) {
    case 'queued': return 'En cola';
    case 'waiting_for_machine': return 'Espera equipo';
    case 'claimed': return 'Preparando';
    case 'running': return 'En ejecución';
    case 'waiting_for_approval': return 'Espera aprobación';
    case 'completed': case 'failed': case 'cancelled': case 'interrupted': return null;
  }
}

export function deskOperations(jobs: StudioJob[], pending: PendingJob[], active: AgentStatus['activeJob']) {
  const reviews: DeskOperation[] = [];
  const ongoing: DeskOperation[] = [];
  const byId = new Map(jobs.map((job) => [job.id, job]));
  let matchedActive = false;
  for (const job of byId.values()) {
    const runningHere = active?.shortId === job.shortId && active.projectAlias === job.projectAlias;
    if (runningHere) matchedActive = true;
    if (job.metadata['studioMode'] === 'conversation' || job.metadata['studioMode'] === 'evaluation') continue;
    const base = { key: job.id, title: jobTitle(job.prompt, job.shortId), project: job.projectAlias,
      at: job.startedAt ?? job.createdAt, target: { page: 'jobs' as const, id: job.id } };
    if (needsDeskReview(job, pending)) {
      const local = pending.find((item) => item.jobId === job.id);
      reviews.push({ ...base, state: reviewState(local?.filesChanged ?? job.metadata['filesChanged']), at: local?.at ?? job.completedAt ?? job.createdAt });
    } else {
      const state = runningHere ? 'En este equipo' : workflowState(job.status);
      if (state) ongoing.push({ ...base, state });
    }
  }
  for (const item of pending) {
    if (item.committed || item.filesChanged <= 0 || byId.has(item.jobId)) continue;
    reviews.push({ key: item.jobId, title: jobTitle(item.summary, item.shortId), project: item.projectAlias,
      at: item.at, state: reviewState(item.filesChanged), target: { page: 'approvals', id: item.jobId } });
  }
  if (active && !matchedActive) {
    ongoing.push({ key: active.shortId, title: active.shortId, project: active.projectAlias, state: 'En este equipo',
      at: active.startedAt, target: { page: 'jobs' } });
  }
  const latest = (a: DeskOperation, b: DeskOperation): number => b.at.localeCompare(a.at) || a.key.localeCompare(b.key);
  return { reviews: reviews.sort(latest), ongoing: ongoing.sort(latest) };
}

function reviewState(count: unknown): string {
  return typeof count === 'number' && count > 0 ? count + (count === 1 ? ' archivo' : ' archivos') : 'Cambios pendientes';
}
