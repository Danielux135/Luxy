import type { ModelDefinition, StudioJob } from '@luxy/shared';
import type { ModelEvaluationComparison } from './evaluation-history.js';
import {
  catalogOriginForProvider,
  catalogOriginKey,
  unambiguousCatalogOrigin,
  type CatalogOrigin,
} from './useCatalog.js';
import { evaluationProvider } from './evaluation-run-policy.js';
import type { ConfigSummary } from './useConfig.js';
import { evaluationOriginScope } from './evaluation-origin-index.js';

export interface CatalogEvaluationPair {
  origin: CatalogOrigin;
  names: readonly [string, string];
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
  config: ConfigSummary['config'],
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
        const origin = unambiguousCatalogOrigin(config, job.provider);
        return (
          known || (origin !== null && catalogOriginKey(origin) === catalogOriginKey(pair.origin))
        );
      })
    );
  });
}
