import { TERMINAL_JOB_STATUSES, type StudioJob } from '@luxy/shared';
import { normalizedSearchText } from '../conversation.js';
import { canDecideStudioJob, parseStudioDecision } from '../studio-decision.js';

export const QUEUE_STAGES = [
  { id: 'active', title: 'En curso' },
  { id: 'review', title: 'Necesitan decisión' },
  { id: 'closed', title: 'Finalizados' },
] as const;
export type QueueStage = (typeof QUEUE_STAGES)[number]['id'];

export function queueStage(job: StudioJob): QueueStage {
  if (canDecideStudioJob(job) || job.status === 'waiting_for_approval') return 'review';
  if (parseStudioDecision(job.metadata)?.state === 'pending') return 'active';
  return (TERMINAL_JOB_STATUSES as readonly string[]).includes(job.status) ? 'closed' : 'active';
}

export function queueIndex(jobs: readonly StudioJob[]) {
  return jobs.map((job) => ({ job, stage: queueStage(job), search: normalizedSearchText(
    [job.prompt, job.shortId, job.projectAlias, job.provider, job.model].join(' ')) }));
}

export function filteredQueue(rows: ReturnType<typeof queueIndex>, stage: QueueStage | 'all', query: string) {
  const words = normalizedSearchText(query.trim()).split(/\s+/u).filter(Boolean);
  return rows.filter((row) => (stage === 'all' || stage === row.stage) && words.every((word) => row.search.includes(word)));
}
