import { createContext, useContext, useMemo } from 'react';
import type { AgentStatus, ModelDefinition, StudioMachine } from '@luxy/shared';
import { studioMachinesWithAgent } from '../shared/studio-machines.js';
import {
  modelForProvider,
  modelsForProvider,
  providerForModel,
} from '../shared/model-selection.js';
import { modelsWithOwnSettings } from './http-provider-config.js';
import { catalogOriginForProvider, type useDetectedCatalog } from './useCatalog.js';
import type { ConfigSummary } from './useConfig.js';

export const ModelCatalogContext = createContext<{
  summary: ConfigSummary;
  agent: AgentStatus | null;
  catalog: ReturnType<typeof useDetectedCatalog>;
} | null>(null);

export function useModelCatalog() {
  const context = useContext(ModelCatalogContext);
  if (!context) throw new Error('Falta el catálogo de modelos de Luxy.');
  return context;
}

/** el cambio de proveedores del agente llega incluso mientras Studio reutiliza las opciones del gateway */
export function useStudioMachines(machines: StudioMachine[]) {
  const { summary, agent } = useModelCatalog();
  return useMemo(
    () => studioMachinesWithAgent(machines, summary.config, agent),
    [machines, summary.config, agent],
  );
}

/** un modelo guardado que desaparece exige una nueva elección antes de usar el predeterminado */
export function savedModelChoice(
  catalog: Pick<ReturnType<typeof useProviderCatalog>, 'models' | 'provider' | 'loading'>,
  value: string | null,
) {
  const requested = value ?? '';
  if (!requested) return { model: '', issue: null };
  const model = modelForProvider(catalog.models, catalog.provider, requested);
  if (catalog.loading) return { model: requested, issue: 'Esperando a que se lea el catálogo.' };
  if (model === null)
    return {
      model: requested,
      issue:
        'El modelo elegido ya no aparece en este catálogo. Elige otro o selecciona el predeterminado.',
    };
  return { model, issue: null };
}

/** una familia puede estar ocupada por un HTTP o por la primera conexión con clave */
export function executionCatalog(
  models: ModelDefinition[],
  summary: ConfigSummary,
  registered: readonly string[],
): ModelDefinition[] {
  const origins = new Map(registered.map((id) => [id, catalogOriginForProvider(summary, id)]));
  return models.filter((model) => {
    const provider = providerForModel(model, registered);
    const origin = provider === null ? null : origins.get(provider);
    return !origin || (model.origin === origin.source && model.connectionId === origin.id);
  });
}

export function useExecutionCatalog(registered: readonly string[], local: boolean) {
  const { catalog, summary } = useModelCatalog();
  const key = registered.join(',');
  return useMemo(
    () =>
      local
        ? executionCatalog(catalog.models, summary, key.split(',').filter(Boolean))
        : catalog.models,
    [catalog.models, summary, key, local],
  );
}

/** la lista completa del proveedor; escribir en el buscador nunca cambia lo que se envía */
export function useProviderCatalog(provider: string, registered: readonly string[]) {
  const { summary, catalog } = useModelCatalog();
  const origin = useMemo(() => catalogOriginForProvider(summary, provider), [summary, provider]);
  const registeredKey = registered.join(',');
  const models = useMemo(() => {
    const candidates =
      origin === null
        ? catalog.models
        : catalog.models.filter(
            (model) => model.connectionId === origin.id && model.origin === origin.source,
          );
    return modelsForProvider(candidates, provider, registeredKey.split(',').filter(Boolean));
  }, [catalog.models, provider, registeredKey, origin]);
  const pins = useMemo(
    () => modelsWithOwnSettings(summary.config, provider, summary.secrets.configured),
    [summary, provider],
  );
  return { provider, origin, models, pins, loading: catalog.loading };
}

export function modelOptionLabel(
  model: Pick<ModelDefinition, 'displayName'> & { capabilities?: readonly string[] },
): string {
  return model.capabilities?.includes('image_input')
    ? `${model.displayName} · ve imágenes`
    : model.displayName;
}
