import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from 'react';
import type { StudioJob } from '@luxy/shared';
import { conversationPollDelayMs } from '../conversation.js';
import { callBridge } from '../bridge-call.js';
import type { ButterflyActivity } from './activity.js';

export const ButterflyJobs = createContext<ButterflyActivity | null>(null);

/** sólo se usa para la operación que pidió la persona. Las lecturas automáticas no despiertan la mascota. */
export function useButterflyRequest() {
  const activity = useContext(ButterflyJobs);
  return useCallback(async <T extends { ok:boolean }>(read: () => Promise<T>): Promise<T> => {
    if (!activity) return read();
    const key = activity.beginLocal();
    let ok = false;
    try {
      const result = await read();
      ok = result.ok;
      return result;
    } finally { activity.finishLocal(key, ok ? 'success' : 'error'); }
  }, [activity]);
}

export function useButterflyJobs(jobs: readonly StudioJob[]): void {
  const activity = useContext(ButterflyJobs);
  useEffect(() => { activity?.observeJobs(jobs); }, [activity, jobs]);
}

/** las lecturas normales de las páginas tienen preferencia. Al salir sólo se siguen
 * los trabajos remotos ya conocidos, con el mismo IPC y ritmo que el lector. */
export function useRemoteFlightActivity(activity: ButterflyActivity): void {
  const ids = useSyncExternalStore(activity.subscribe, activity.remoteIds);
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    let timer = 0;
    let reading = false;
    const attempts = new Map<string, number>();
    const schedule = (): void => {
      if (!alive || document.hidden || reading) return;
      window.clearTimeout(timer);
      const delay = conversationPollDelayMs({ hasActiveJob: true, hidden: false, awaitingPerson: activity.snapshot().pose === 'approval' });
      timer = window.setTimeout(() => { void refresh(delay); }, delay);
    };
    const refresh = async (delay: number): Promise<void> => {
      if (!alive || document.hidden) return;
      // cada vuelta sigue como máximo un trabajo, empezando por el menos reciente.
      const oldest = ids.split(',').map(id => ({ id, seen: activity.lastObservation(id) }))
        .filter(row => row.seen !== undefined)
        .map(row => ({ ...row, attempted: Math.max(row.seen ?? 0, attempts.get(row.id) ?? 0) }))
        .sort((a, b) => a.attempted - b.attempted)[0];
      if (oldest && Date.now() - oldest.attempted >= delay) {
        reading = true;
        attempts.set(oldest.id, Date.now());
        const result = await callBridge(() => window.luxy.getStudioJob(oldest.id));
        reading = false;
        if (alive && activity.lastObservation(oldest.id) === oldest.seen) {
          if (result.ok) activity.observeJobs([result.value.job]);
          else console.warn('La mariposa no pudo actualizar la actividad remota.');
        }
      }
      schedule();
    };
    const visible = (): void => { window.clearTimeout(timer); schedule(); };
    schedule();
    document.addEventListener('visibilitychange', visible);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [activity, ids]);
}
