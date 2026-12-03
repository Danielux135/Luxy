import { describe, expect, it } from 'vitest';
import { workspaceJob } from '../workspace-job.fixture.js';
import { ButterflyActivity } from './activity.js';

const base = { jobId: 'first', shortId: 'LUX-1', at: '2026-01-01' };
describe('actividad de la mariposa', () => {
  it('conserva la animación durante el streaming y consume el final una sola vez', () => {
    const activity = new ButterflyActivity('local');
    const stream = { ...base, type: 'job.output' as const, message: 'texto' };
    activity.event(stream);
    const working = activity.snapshot();
    activity.event(stream);
    expect(activity.snapshot()).toBe(working);
    const fail = { ...base, type: 'job.failed' as const, errorMessage: 'fallo', worktreePath: null };
    activity.event(fail);
    expect(activity.snapshot()).toEqual({ pose: 'error', key: base.jobId });
    activity.settled(base.jobId);
    activity.event(stream);
    activity.event(fail);
    expect(activity.snapshot().pose).toBe('idle');
  });
  it('alterna tareas, ignora el fondo privado y respeta cancelación y aprobación', () => {
    const activity = new ButterflyActivity(null);
    activity.event({ ...base, shortId: 'LOCAL-fondo', type: 'job.output', message: 'fase' });
    expect(activity.snapshot().pose).toBe('idle');
    const privateId = activity.beginPrivate();
    activity.event({ ...base, type: 'approval.pending', action: 'commit', approvalId: 'one' });
    activity.finishPrivate(privateId, 'success');
    expect(activity.snapshot().pose).toBe('approval');
    activity.event({ ...base, type: 'approval.resolved', ok: true, action: 'commit', message: 'hecho' });
    expect(activity.snapshot().pose).toBe('idle');
    const next = activity.beginPrivate();
    activity.finishPrivate(next, 'cancelled');
    expect(activity.snapshot()).toEqual({ key: next, pose: 'cancelled' });
    const third = activity.beginPrivate();
    activity.settled(next);
    expect(activity.snapshot()).toEqual({ key: third, pose: 'working' });
    activity.finishPrivate(third, null);
    expect(activity.snapshot().pose).toBe('idle');
  });
  it('sigue trabajos remotos conocidos y sólo expresa sus transiciones observadas', () => {
    const activity = new ButterflyActivity('local');
    const job = workspaceJob({ targetMachineId: 'remote' });
    activity.observeJobs([{ ...job, id: 'histórico' }]);
    expect(activity.snapshot().pose).toBe('idle');
    activity.observeJobs([{ ...job, status: 'running' }]);
    expect(activity.remoteIds()).toBe(job.id);
    expect(activity.snapshot().pose).toBe('working');
    activity.observeJobs([{ ...job, status: 'cancelled' }]);
    expect(activity.snapshot().pose).toBe('cancelled');
    expect(activity.remoteIds()).toBe('');
    activity.settled(job.id);
    activity.observeJobs([job]);
    expect(activity.snapshot().pose).toBe('idle');
  });
  it('tras confirmar los cambios, la espera de la máquina retira el signo de pregunta', () => {
    const activity = new ButterflyActivity('local');
    const job = workspaceJob({ targetMachineId: 'remote', metadata: { branch: 'prueba', worktreePath: 'taller', filesChanged: 1 } });
    activity.observeJobs([{ ...job, status: 'running' }]);
    activity.observeJobs([job]);
    expect(activity.snapshot().pose).toBe('approval');
    const decision = { action: 'commit', state: 'pending' };
    activity.observeJobs([{ ...job, status: 'waiting_for_approval', metadata: { ...job.metadata, studioDecision: decision } }]);
    expect(activity.snapshot().pose).toBe('working');
    activity.observeJobs([{ ...job, metadata: { ...job.metadata, studioDecision: { ...decision, state: 'applied' } } }]);
    expect(activity.snapshot().pose).toBe('idle');
  });
});
