import { describe, expect, it } from 'vitest';
import type { StudioJob, StudioJobEvent } from '@luxy/shared';
import { recordedEvents } from './recorded-events.js';

const job: StudioJob = {
  id: 'job', shortId: 'LUX-10', origin: 'studio', projectAlias: 'tinta', provider: 'codex', model: null,
  status: 'completed', priority: 0, targetMachineId: null, claimedBy: null, prompt: 'Revisar', resultSummary: null,
  startedAt: null, errorMessage: null, createdAt: '2026-11-29T10:00:00Z', completedAt: '2026-11-29T10:01:00Z',
  metadata: { diffStat: ' src/tinta.ts | 4 ++--\n ../exterior | 1 +' },
};
const event: StudioJobEvent = { sequence: 21, type: 'phase', message: 'Preparando el encargo', metadata: {}, createdAt: '2026-11-29T10:00:03Z' };
describe('reconstrucción de un trabajo sin grabación local', () => {
  it('retira los archivos de un trabajo enviado a Privado aunque el registro todavía contenga sus estadísticas', () => {
    const discarded = { ...job, metadata:{ ...job.metadata, studioDecision:{ action:'discard', state:'discarded' } } };
    expect(recordedEvents({ job:discarded, events:[event] }).frames).toEqual([]);
  });
  it('sólo coloca el resumen en el cierre, señala el historial parcial y descarta rutas ajenas', () => {
    const result = recordedEvents({ job, events: [event, { ...event, type: 'provider_output', message: 'Respuesta al usuario' }] });
    expect(result.frames.map(f => [f.kind, f.changes?.length])).toEqual([['start',undefined],['phase',undefined],['finish',1]]);
    expect(result.catalog).toEqual([]);
    expect(result.frames.at(-1)?.changes?.[0]).toEqual({ path: 'src/tinta.ts', added: null, removed: null, patch: null });
    expect(result.limited).toBe(true);
  });
  it('conserva un fallo sin atribuirlo a un archivo que el registro no identifica', () => {
    const result = recordedEvents({ job: { ...job, completedAt: null, status: 'running' }, events: [{ ...event, type: 'test_result', message: 'npm test -> fallo (1s, codigo 1)' }] });
    expect(result.frames.at(-1)).toMatchObject({ kind:'error' });
    expect(result.frames.at(-1)?.path).toBeUndefined();
    expect(result.catalog).toEqual([]);
  });
});
