// integra el resultado validado del Laboratorio con el catálogo guardado y la proyección.
import { describe, expect, it } from 'vitest';
import { buildCatalogSnapshot, buildModelEvaluationPrompt, evaluateModelEvaluationCompletion, type StudioJob } from '@luxy/shared';
import { workspaceJob } from '../workspace-job.fixture.js';
import { catalogDirectory } from './catalog-directory.js';
import { atlasCamera, atlasCoordinates, atlasPoint, atlasScale, atlasSpeeds, speedForAtlasRow } from './model-atlas.js';

const date = '2026-11-21T08:15:00Z';
const readAt = '2026-11-25T10:00:00Z';
function trial(): StudioJob {
  const meta = { studioMode: 'evaluation', evaluationId: 'speed-exact-v1', evaluationVersion: 1, evaluationPromptVersion: 1,
    evaluationFixtureId: null, evaluationValidationMode: 'automatic', evaluationScoring: 'timing', evaluationConfirmed: true };
  const result = evaluateModelEvaluationCompletion({ metadata: meta, output: 'LISTO', responseOutcome: 'completed', model: 'Modelo A', durationMs: 500, usage: { inputTokens: 15, outputTokens: 2 } });
  const prompt = buildModelEvaluationPrompt(meta.evaluationId);
  if (!result || !prompt) throw Error('Falta la prueba de rapidez.');
  return workspaceJob({ provider: 'qwen', targetMachineId: 'local', prompt: prompt.text, resultSummary: 'LISTO',
    metadata: { ...meta, evaluationValidatedAt: date, evaluationResult: result } });
}
function row(detail: Record<string, unknown> = {}) {
  const snapshot = buildCatalogSnapshot({ connectionId: 'qwen', fetchedAt: readAt, modelsPayload: { data: [{ id: 'Modelo A', ...detail }] }, pricingPayload: null });
  return catalogDirectory(snapshot.models, [])[0]!;
}
const declared = row({ context_length: 8192, capabilities: { vision: true, reasoning: true }, reasoning_efforts: ['high'] });

describe('atlas de modelos', () => {
  it('un modelo sólo medido conserva su punto hueco y no toma la velocidad de otro proveedor', () => {
    const job = trial();
    const samples = atlasSpeeds([job, { ...job, provider: 'kimi' }], 'local');
    const entry = catalogDirectory([], [], ['Modelo A'])[0]!;
    const point = atlasPoint(entry, readAt, speedForAtlasRow(entry, ['qwen'], samples));
    expect(point).toMatchObject({ complete: false, catalogDate: null, context: null, capabilities: null, speed: { provider: 'qwen', date } });
    expect(speedForAtlasRow(entry, ['otro'], samples)).toBeNull();
    expect(speedForAtlasRow(entry, ['qwen','kimi'], samples)).toBeNull();
  });
  it('usa la validación fechada más reciente del mismo ejecutor, equipo y nombre exacto', () => {
    const a = trial();
    const b = { ...a, shortId: 'LUX-NEW', createdAt: '2026-10-01T00:00:00Z', metadata: { ...a.metadata, evaluationValidatedAt: '2026-11-21T11:00:00+01:00' } };
    const jobs: StudioJob[] = [a, b, { ...a, provider: 'kimi', shortId: 'LUX-OTRO' }, { ...b, targetMachineId: 'otra', shortId: 'LUX-REMOTO' }];
    for (const list of [jobs, [...jobs].reverse()]) {
      const result = atlasSpeeds(list, 'local');
      expect(result.get('qwen')?.get('Modelo A')).toMatchObject({ rate: 4, shortId: b.shortId, date: b.metadata['evaluationValidatedAt'] });
      expect(result.get('kimi')?.get('Modelo A')?.shortId).toBe('LUX-OTRO');
      expect(result.get('qwen')?.has('modelo a')).toBe(false);
      expect(atlasSpeeds(list, undefined).size).toBe(0);
    }
  });
  it('no usa una tarea normal, una prueba modificada, un alias sustituido ni fechas o métricas sin evidencia', () => {
    const job = trial(), result = job.metadata['evaluationResult'] as Record<string, unknown>;
    const invalid = (patch: Record<string, unknown>) => ({ ...job, metadata: { ...job.metadata, evaluationResult: { ...result, ...patch } } });
    expect(atlasSpeeds([workspaceJob(), { ...job, prompt: 'otro encargo' }, { ...job, model: null },
      { ...job, metadata: { ...job.metadata, executedModel: 'otro' } }, { ...job, metadata: { ...job.metadata, evaluationValidatedAt: 'sin fecha' } },
      invalid({ durationMs: 0 }), invalid({ outputTokens: null }), invalid({ outputTokens: 0 }), invalid({ responseOutcome: 'truncated' }), invalid({ status: 'failed' })], 'local').size).toBe(0);
  });
  it('conserva dos fechas independientes, las banderas crudas sin duplicar y las coordenadas al girar', () => {
    const speed = atlasSpeeds([trial()], 'local').get('qwen')?.get('Modelo A') ?? null;
    const point = atlasPoint(declared, readAt, speed);
    expect(point).toMatchObject({ complete: true, context: 8192, capabilities: ['reasoning','vision'], catalogDate: readAt, speed: { date } });
    const scale = atlasScale([point]);
    expect(atlasCoordinates(point, scale)).toEqual({ x: 1, y: 1, z: 1 });
    expect(atlasCamera(90)(1,1,1).x).not.toBe(atlasCamera(0)(1,1,1).x);
    expect(atlasCamera(360)(1,1,1).x).toBeCloseTo(atlasCamera(0)(1,1,1).x);
    expect(atlasCamera(0,12)(1,1,1).y).not.toBe(atlasCamera(0,40)(1,1,1).y);
    const aliases = atlasPoint(row({capabilities:{ vision:true, multimodal:true, custom:true }}), readAt, speed);
    expect(aliases.capabilityCount).toBe(2);
    expect(aliases.capabilities).toEqual(['custom','multimodal','vision']);
    expect(atlasCoordinates(atlasPoint(row({ context_length: 128, capabilities: { vision: true } }), readAt, speed), scale)?.y).toBeLessThan(1);
  });
  it('la ausencia de cada dato aparta el punto; «no razona» no equivale a cero capacidades', () => {
    const speed = atlasSpeeds([trial()], 'local').get('qwen')?.get('Modelo A') ?? null;
    const unknowns = [atlasPoint(declared, readAt, null), atlasPoint(row({ capabilities: { tools: true } }), readAt, speed),
      atlasPoint(row({ context_length: 4096, capabilities: { reasoning: false } }), readAt, speed), atlasPoint(declared, '2026-02-31T00:00:00Z', speed),
      atlasPoint({ ...declared, served: null }, readAt, speed)];
    expect(unknowns[2]).toMatchObject({ context: 4096, reasoning: false, capabilities: null, catalogDate: readAt });
    expect(unknowns[3]?.catalogDate).toBeNull();
    for (const point of unknowns) { expect(point.complete).toBe(false); expect(atlasCoordinates(point, atlasScale([point]))).toBeNull(); }
  });
  it('el atlas no accede a campos económicos ni para construir las coordenadas', () => {
    const served = declared.served;
    if (!served) throw Error('Falta el catálogo de prueba.');
    const guarded = new Proxy(served, { get(target, key, receiver) {
      if (['modelRatio','completionRatio','billing','perCall'].includes(String(key))) throw Error('Campo económico consultado');
      return Reflect.get(target, key, receiver);
    } });
    expect(atlasPoint({ ...declared, served: guarded }, readAt, null).context).toBe(8192);
  });
});