import type { AgentEvent, AgentHostStatus, StudioJob } from '@luxy/shared';
import { canDecideStudioJob, parseStudioDecision } from '../studio-decision.js';
import { STUDIO_LIBRARY_LIMIT } from '../conversation.js';

type Outcome = 'success' | 'error' | 'cancelled';
type Phase = 'queued' | 'working' | 'approval' | 'resolving';
interface Task { phase: Phase; remote: boolean; seen: number; short: string }
export interface ButterflySignal { pose: 'idle' | 'working' | 'approval' | Outcome; key: string }
const idle: ButterflySignal = { pose: 'idle', key: '' };

/** el estado visual sólo retiene identificadores y fases, también durante el streaming. */
export class ButterflyActivity {
  private tasks = new Map<string, Task>();
  private finished = new Map<string, string>();
  private listeners = new Set<() => void>();
  private terminal: ButterflySignal | null = null;
  private current = idle;
  private hostShort = '';
  private remote = '';
  constructor(private readonly machine: string | null) {}

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  snapshot = (): ButterflySignal => this.current;
  remoteIds = (): string => this.remote;
  lastObservation(id: string): number | undefined { return this.tasks.get(id)?.seen; }

  private publish(): void {
    let next: ButterflySignal = this.terminal ?? (this.hostShort ? { pose: 'working', key: this.hostShort } : idle);
    const ids: string[] = [];
    for (const [key, task] of this.tasks) {
      if (task.remote) ids.push(key);
      if (task.phase === 'approval' || (task.phase !== 'queued' && !this.terminal && next.pose !== 'approval')) {
        next = { pose: task.phase === 'approval' ? 'approval' : 'working', key };
      }
    }
    const remote = ids.join(',');
    const changed = next.pose !== this.current.pose || next.key !== this.current.key;
    if (!changed && this.remote === remote) return;
    if (changed) this.current = next;
    this.remote = remote;
    for (const listener of this.listeners) listener();
  }

  private mark(id: string, short: string, phase: Phase, remote = false): void {
    const prior = this.tasks.get(id);
    if (prior?.phase === phase && prior.remote === remote) { prior.seen = Date.now(); return; }
    if (this.finished.has(id) || (!prior && this.tasks.size >= STUDIO_LIBRARY_LIMIT)) return;
    this.tasks.set(id, { phase, remote, short, seen: Date.now() });
    if (phase !== 'queued') this.terminal = null;
  }

  private finish(id: string, short: string, pose: Outcome, react = true): void {
    if (this.finished.has(id)) return;
    this.tasks.delete(id);
    if (this.hostShort === short) this.hostShort = '';
    this.finished.set(id, short);
    if (this.finished.size > STUDIO_LIBRARY_LIMIT * 2) {
      const oldest = this.finished.keys().next();
      if (!oldest.done) this.finished.delete(oldest.value);
    }
    if (react && ![...this.tasks.values()].some(task => task.phase === 'approval')) this.terminal = { key: id, pose };
  }

  settled(key: string): void {
    if (this.terminal?.key !== key) return;
    this.terminal = null;
    this.publish();
  }
  beginPrivate(): string {
    const id = 'private/' + crypto.randomUUID();
    this.mark(id, '', 'working');
    this.publish();
    return id;
  }
  finishPrivate(id: string, outcome: Outcome | null): void {
    if (!this.tasks.has(id)) return;
    this.finish(id, '', outcome ?? 'cancelled', outcome !== null);
    this.publish();
  }

  host(status: AgentHostStatus): void {
    const short = status.agent?.activeJob?.shortId;
    this.hostShort = short && !short.startsWith('LOCAL-') && ![...this.finished.values()].includes(short) ? short : '';
    this.publish();
  }
  event(event: AgentEvent): void {
    if (event.type === 'status.updated') { this.host(event.status); return; }
    if (event.type === 'agent.stopped') {
      this.hostShort = '';
      for (const [id, task] of this.tasks) if (!task.remote && task.short && task.phase !== 'approval') this.tasks.delete(id);
    } else {
      if (!('jobId' in event) || event.shortId.startsWith('LOCAL-') || this.finished.has(event.jobId)) return;
      const { jobId, shortId } = event;
      switch (event.type) {
        case 'job.claimed': case 'job.phase': case 'job.output': case 'job.tests':
        case 'job.warning': case 'job.tool.requested': case 'job.tool.completed':
          if (this.tasks.get(jobId)?.phase === 'approval') return;
          this.mark(jobId, shortId, 'working');
          break;
        case 'approval.pending': this.mark(jobId, shortId, 'approval'); break;
        case 'job.completed':
          if (event.worktreePath !== null && event.branch !== null) this.mark(jobId, shortId, 'approval');
          else this.finish(jobId, shortId, 'success');
          break;
        case 'job.failed': this.finish(jobId, shortId, 'error'); break;
        case 'job.cancelled': this.finish(jobId, shortId, 'cancelled'); break;
        case 'approval.resolved':
          if (event.ok) this.finish(jobId, shortId, 'success', false);
          break;
      }
    }
    this.publish();
  }
  observeJobs(jobs: readonly StudioJob[]): void {
    for (const job of [...jobs].reverse()) {
      if (this.finished.has(job.id)) continue;
      const prior = this.tasks.get(job.id);
      const remote = (job.claimedBy ?? job.targetMachineId) !== this.machine;
      switch (job.status) {
        case 'queued': case 'waiting_for_machine':
          if (!prior || prior.phase === 'queued') this.mark(job.id, job.shortId, 'queued', remote);
          break;
        case 'claimed': case 'running':
          if (prior?.phase !== 'approval') this.mark(job.id, job.shortId, 'working', remote);
          break;
        case 'waiting_for_approval':
          this.mark(job.id, job.shortId, parseStudioDecision(job.metadata)?.state === 'pending' ? 'resolving' : 'approval', remote);
          break;
        case 'completed': case 'failed': case 'interrupted': case 'cancelled':
          if (canDecideStudioJob(job)) {
            // una revisión histórica se expresa en su aviso visible, sin ocupar otras páginas.
            if (prior || this.hostShort === job.shortId) this.mark(job.id, job.shortId, 'approval', remote);
          } else this.finish(job.id, job.shortId,
            job.status === 'completed' ? 'success' : job.status === 'cancelled' ? 'cancelled' : 'error',
            Boolean(prior || this.hostShort === job.shortId) && prior?.phase !== 'approval' && prior?.phase !== 'resolving');
          break;
      }
    }
    this.publish();
  }
}
