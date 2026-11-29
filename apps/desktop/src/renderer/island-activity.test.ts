import { describe, expect, it, vi } from 'vitest';
import { observeIslandJobs } from './island-activity.js';

const at = '2026-11-29T10:00:00Z';
describe('actividad pública de la isla', () => {
  it('nunca consulta metadatos ni publica actividad de turnos locales', () => {
    const lookup = vi.fn(), publish = vi.fn(), jobs = observeIslandJobs(lookup, publish);
    jobs.event({ type: 'job.phase', jobId: 'private-id', shortId: 'LOCAL-private', at, message: 'dato privado' });
    expect(lookup).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled();
    jobs.dispose();
  });
  it('resuelve el hilo correcto aunque llegue texto antes de los metadatos', async () => {
    const publish = vi.fn(), jobs = observeIslandJobs(async () => 'hilo', publish);
    jobs.event({ type: 'job.claimed', jobId: 'uno', shortId: 'J1', projectAlias: 'demo', provider: 'codex', at });
    jobs.event({ type: 'job.output', jobId: 'uno', shortId: 'J1', message: 'texto del modelo', at });
    await Promise.resolve();
    expect(publish.mock.calls).toEqual([['work'], ['reply']]);
    expect(jobs.location('reply').recordId).toBe('hilo');
    expect(jobs.location('work', 'creado').recordId).toBe('creado');
    jobs.dispose();
  });
  it('ignora la resolución de un hilo anterior tras reclamar otro trabajo', async () => {
    const publish = vi.fn(), jobs = observeIslandJobs(async id => id === 'uno' ? 'hilo' : null, publish);
    const claim = { type: 'job.claimed', shortId: 'J', projectAlias: 'demo', provider: 'codex', at } as const;
    jobs.event({ ...claim, jobId: 'uno' });
    jobs.event({ type: 'job.output', jobId: 'uno', shortId: 'J', message: 'texto', at });
    jobs.event({ ...claim, jobId: 'dos' });
    await Promise.resolve(); expect(publish.mock.calls).toEqual([['work']]);
    expect(jobs.location('work').recordId).toBe('dos');
    jobs.dispose();
  });
});
