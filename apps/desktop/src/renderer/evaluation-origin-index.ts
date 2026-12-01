import { z } from 'zod';
import { catalogOriginKey } from './useCatalog.js';
import type { CatalogEvaluationPair } from './catalog-evaluation-pair.js';

const storageKey = 'luxy.studio.evaluation-origins.v1';
// el historial consulta hasta cien trabajos; un par puede haber creado sólo el primero.
const limit = 100;
const receiptSchema = z.tuple([z.string().uuid(), z.string().max(2048)]);
type Receipt = z.infer<typeof receiptSchema>;
type OriginIndex = { entries: Map<string, string>; warning: string | null };

/** la misma pareja puede abrirse con las fichas invertidas; el lector conserva el orden del trabajo. */
export function evaluationOriginScope(pair: CatalogEvaluationPair, machineId: string): string {
  return JSON.stringify([machineId, catalogOriginKey(pair.origin), [...pair.names].sort()]);
}

/** el gateway guarda el proveedor; este índice recuerda el origen revisado incluso si comparten proveedor. */
export function readEvaluationOrigins(): OriginIndex {
  const entries = new Map<string, string>();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return { entries, warning: null };
    const list = z.array(z.unknown()).parse(JSON.parse(raw));
    let damaged = false;
    for (const item of list.slice(-limit)) {
      const parsed = receiptSchema.safeParse(item);
      if (parsed.success) entries.set(...parsed.data);
      else damaged = true;
    }
    return {
      entries,
      warning: damaged ? 'No se pudo leer el origen guardado de algunas comparaciones.' : null,
    };
  } catch {
    return {
      entries,
      warning: 'No se pudo leer el índice local de orígenes de las comparaciones.',
    };
  }
}

export function rememberEvaluationOrigin(
  groupId: string,
  scope: string,
  previous?: ReadonlyMap<string, string>,
): OriginIndex {
  const index = readEvaluationOrigins();
  const entries = new Map([...index.entries, ...(previous ?? [])]);
  entries.set(groupId, scope);
  const receipts: Receipt[] = [...entries].slice(-limit);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(receipts));
    return { entries: new Map(receipts), warning: index.warning };
  } catch {
    return {
      entries: new Map(receipts),
      warning: 'El origen sólo se recuerda mientras este panel está abierto.',
    };
  }
}
