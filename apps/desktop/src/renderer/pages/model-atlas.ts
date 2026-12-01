import { mapDeclaredCapabilities, MODEL_EVALUATIONS, type StudioJob } from '@luxy/shared';
import { z } from 'zod';
import { collectModelEvaluationHistory } from '../evaluation-history.js';
import { projection } from '../worksite/worksite-geometry.js';
import { providerForModel } from '../../shared/model-selection.js';
import type { DirectoryRow } from './catalog-directory.js';

const dated = z.string().datetime({ offset: true });
const speedTrial = MODEL_EVALUATIONS.find(trial => trial.category === 'speed');

function hasDate(value: string | null | undefined): value is string {
  return typeof value === 'string' && dated.safeParse(value).success && Number.isFinite(Date.parse(value));
}

interface SpeedSample {
  rate: number;
  date: string;
  provider: string;
  shortId: string;
  tokens: number;
  durationMs: number;
}

/** conserva sólo medidas de rapidez comparables y fechadas; no guarda prompts ni respuestas. */
export function atlasSpeeds(jobs: readonly StudioJob[], machineId: string | undefined) {
  const speeds = new Map<string, Map<string, SpeedSample>>();
  if (!machineId || !speedTrial) return speeds;
  const eligible = jobs.filter(job => job.targetMachineId === machineId && job.model !== null &&
    (job.metadata['executedModel'] === undefined || job.metadata['executedModel'] === job.model));
  for (const entry of collectModelEvaluationHistory(eligible)) {
    const { result, validatedAt: date } = entry;
    if (!hasDate(date) || result.evaluationId !== speedTrial.id || result.evaluationVersion !== speedTrial.version ||
        result.status !== 'passed' || result.responseOutcome !== 'completed' || result.durationMs <= 0 ||
        result.outputTokens === null || result.outputTokens <= 0) continue;
    const rate = result.outputTokens / (result.durationMs / 1000);
    if (!Number.isFinite(rate)) continue;
    const models = speeds.get(entry.provider) ?? new Map<string, SpeedSample>();
    const previous = models.get(result.model);
    if (!previous || Date.parse(date) > Date.parse(previous.date) ||
        (Date.parse(date) === Date.parse(previous.date) && entry.shortId < previous.shortId)) {
      models.set(result.model, { rate, date, provider: entry.provider, shortId: entry.shortId, tokens: result.outputTokens, durationMs: result.durationMs });
      speeds.set(entry.provider, models);
    }
  }
  return speeds;
}

export type AtlasSpeeds = ReturnType<typeof atlasSpeeds>;
export function speedForAtlasRow(row: DirectoryRow, providers: readonly string[], speeds: AtlasSpeeds): SpeedSample | null {
  if (row.resolved) {
    const id = providerForModel(row.resolved.definition, providers);
    return id ? speeds.get(id)?.get(row.apiModel) ?? null : null;
  }
  // un modelo fuera del catálogo puede conservar su medida, pero no se elige entre dos ejecutores.
  const candidates = providers.flatMap(id => speeds.get(id)?.get(row.apiModel) ?? []);
  return candidates.length === 1 ? candidates[0]! : null;
}
export interface AtlasPoint {
  id: string;
  speed: SpeedSample | null;
  catalogDate: string | null;
  context: number | null;
  capabilities: string[] | null;
  capabilityCount: number | null;
  reasoning: boolean | null;
  efforts: string[];
  complete: boolean;
}

/** la definición de fábrica no es una declaración del origen (D-093). */
export function atlasPoint(row: DirectoryRow, fetchedAt: string | undefined, speed: SpeedSample | null): AtlasPoint {
  const served = row.served;
  const catalogDate = served && hasDate(fetchedAt) ? fetchedAt : null;
  const declared = catalogDate ? served : null;
  const limit = declared?.declaredContext;
  const context = limit !== undefined && Number.isSafeInteger(limit) && limit > 0 ? limit : null;
  const flags = new Set(declared?.declaredCapabilities?.map(flag => flag.trim()).filter(Boolean));
  if (declared?.reasoning === true || (declared?.reasoning !== false && declared?.reasoningEfforts?.length)) flags.add('reasoning');
  if (declared?.reasoning === false) for (const flag of flags) { if (flag.toLowerCase() === 'reasoning') flags.delete(flag); }
  const capabilities = flags.size ? [...flags].sort() : null;
  const distinct = new Set([...flags].map(flag => mapDeclaredCapabilities([flag])[0] ?? flag.toLowerCase()));
  return { id: row.apiModel, speed, catalogDate, context, capabilities, reasoning: declared?.reasoning ?? null,
    efforts: declared?.reasoningEfforts ?? [], capabilityCount: distinct.size || null, complete: speed !== null && context !== null && capabilities !== null };
}

export function atlasScale(points: readonly AtlasPoint[]) {
  let speed = 0, context = 0, capabilities = 0;
  for (const point of points) {
    if (point.speed) speed = Math.max(speed, point.speed.rate);
    if (point.context !== null) context = Math.max(context, point.context);
    if (point.capabilityCount !== null) capabilities = Math.max(capabilities, point.capabilityCount);
  }
  return { speed, context, capabilities };
}

/** los puntos sin coordenada quedan fuera de los ejes, nunca en el origen. */
export function atlasCoordinates(point: AtlasPoint, scale: ReturnType<typeof atlasScale>) {
  if (!point.speed || point.context === null || point.capabilityCount === null || !scale.speed || !scale.context || !scale.capabilities) return null;
  return { x: Math.log1p(point.speed.rate) / Math.log1p(scale.speed),
    y: Math.log1p(point.context) / Math.log1p(scale.context), z: point.capabilityCount / scale.capabilities };
}

/** planta y puntos comparten la proyección ortográfica de la maqueta. */
export function atlasCamera(bearing: number, tilt = 30) {
  const project = projection(bearing, 1);
  const angle = tilt * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle);
  return (x: number, y: number, z: number) => {
    const ground = project((x - .5) * 184, (y - .5) * 184);
    return { x: 205 + ground.x, y: 181 + ground.y * sin - z * 108 * cos, depth: ground.y * cos + z * 108 * sin };
  };
}