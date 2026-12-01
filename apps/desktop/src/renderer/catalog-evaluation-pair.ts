import { PROVIDER_IDS, type ModelDefinition, type StudioJob } from '@luxy/shared';
import type { ModelEvaluationComparison } from './evaluation-history.js';
import { catalogOriginForProvider, catalogOriginKey, type CatalogOrigin } from './useCatalog.js';
import { evaluationProvider } from './evaluation-run-policy.js';
import type { ConfigSummary } from './useConfig.js';
import { evaluationOriginScope } from './evaluation-origin-index.js';

export interface CatalogEvaluationPair {
  origin: CatalogOrigin;
  names: readonly [string, string];
}

const factoryProviders = new Set<string>(PROVIDER_IDS);

/** la ficha local y el ejecutor deben identificar el mismo origen también en el Laboratorio libre. */
export function localEvaluationPair(
  summary: ConfigSummary,
  first: ModelDefinition,
  firstProvider: string,
  second: ModelDefinition,
  secondProvider: string,
): CatalogEvaluationPair | null {
  const origin = catalogOriginForProvider(summary, firstProvider);
  const other = catalogOriginForProvider(summary, secondProvider);
  if (!origin || !other || catalogOriginKey(origin) !== catalogOriginKey(other)) return null;
  if (
    ![first, second].every(
      (model) => model.origin === origin.source && model.connectionId === origin.id,
    )
  )
    return null;
  return { origin, names: [first.apiModel, second.apiModel] };
}

/** la id de registro puede llevar un sufijo al unir los catálogos; no identifica por sí sola el origen. */
export function fixedEvaluationModels(
  pair: CatalogEvaluationPair,
  choices: readonly ModelDefinition[],
  summary: ConfigSummary,
  registered: Parameters<typeof evaluationProvider>[1],
): [ModelDefinition | null, ModelDefinition | null] {
  const find = (name: string) => {
    const model = choices.find(
      (item) =>
        item.apiModel === name &&
        item.connectionId === pair.origin.id &&
        item.origin === pair.origin.source,
    );
    if (!model) return null;
    const provider = evaluationProvider(model, registered);
    const origin = provider && catalogOriginForProvider(summary, provider);
    return origin && catalogOriginKey(origin) === catalogOriginKey(pair.origin) ? model : null;
  };
  return [find(pair.names[0]), find(pair.names[1])];
}

/** sólo pares identificados: compartir nombres o estar próximos en el tiempo no empareja trabajos (D-030). */
export function savedTestsForPair(
  groups: readonly ModelEvaluationComparison[],
  jobs: readonly StudioJob[],
  pair: CatalogEvaluationPair,
  machineId: string,
  origins: ReadonlyMap<string, string>,
): ModelEvaluationComparison[] {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const scope = evaluationOriginScope(pair, machineId);
  return groups.filter((group) => {
    const recorded = origins.get(group.groupId);
    if (recorded !== undefined && recorded !== scope) return false;
    const known = recorded === scope;
    const names = new Set(group.members.map((m) => m.model));
    if (!known && !pair.names.every((name) => names.has(name))) return false;
    return (
      group.members.length > 0 &&
      group.members.every((member) => {
        const job = byId.get(member.jobId);
        if (!job || job.targetMachineId !== machineId || !pair.names.includes(member.model))
          return false;
        // un id de fábrica puede haber cambiado de conexión; la configuración actual no prueba su origen histórico.
        return (
          known ||
          (pair.origin.source === 'http' &&
            job.provider === pair.origin.id &&
            !factoryProviders.has(job.provider))
        );
      })
    );
  });
}
