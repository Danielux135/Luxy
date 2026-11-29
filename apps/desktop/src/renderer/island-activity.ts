import type { AgentEvent } from '@luxy/shared';
import type { IslandActivity } from '../shared/island.js';
import type { DesktopLocation } from './desktop-navigation.js';

type PublicActivity = Exclude<IslandActivity, 'remote'>;

/** la isla recibe una categoría. El enlace al hilo y el diagnóstico se quedan en Studio. */
export function observeIslandJobs(
  lookup: (jobId: string) => Promise<string | null>,
  publish: (activity: PublicActivity) => void,
) {
  let current: { id: string; chat: string | null; output: boolean; finished: boolean } | null = null;
  let last: PublicActivity | undefined;
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const show = (activity: PublicActivity): void => {
    if (alive && last !== activity) { last = activity; publish(activity); }
  };
  const reset = (): void => { clearTimeout(timer); current = null; show('idle'); };
  const begin = (id: string): NonNullable<typeof current> => {
    clearTimeout(timer);
    const job = { id, chat: null as string | null, output: false, finished: false };
    current = job;
    show('work');
    void lookup(id).then((chat) => {
      if (!alive || current !== job) return;
      job.chat = chat;
      if (chat && (job.output || job.finished)) show('reply');
    });
    return job;
  };
  return {
    event(event: AgentEvent): void {
      if (!alive) return;
      // los turnos técnicos y los de Privado comparten fases locales. Sus identificadores
      // tampoco pueden salir al gateway, aunque llegue una fase al cerrar la bóveda.
      if ('shortId' in event && event.shortId.startsWith('LOCAL-')) return;
      if (event.type === 'agent.stopped') { reset(); return; }
      if (event.type === 'status.updated' && !current) {
        show(event.status.agent?.activeJob ? 'work' : 'idle'); return;
      }
      if (event.type === 'job.claimed') { begin(event.jobId); return; }
      if (!('jobId' in event) || !event.type.startsWith('job.')) return;
      if (current && current.id !== event.jobId) return;
      const job = current ?? begin(event.jobId);
      if (event.type === 'job.output') { job.output = true; if (job.chat) show('reply'); }
      if (event.type === 'job.completed') {
        job.finished = true; show(job.chat ? 'reply' : 'idle');
        clearTimeout(timer); timer = setTimeout(reset, 8000);
      }
      if (event.type === 'job.cancelled' || event.type === 'job.failed') reset();
    },
    location(activity: IslandActivity, createdId?: string): DesktopLocation {
      const section = ({ idle: 'inicio', work: 'trabajos', remote: 'remoto', reply: 'conversaciones' } as const)[activity];
      return { section, projectScope: null, recordId: activity === 'work' ? createdId ?? current?.id ?? null : activity === 'reply' ? current?.chat ?? null : null };
    },
    dispose(): void { alive = false; clearTimeout(timer); current = null; },
  };
}
