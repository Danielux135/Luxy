import { guessDisplayGroup, mapDeclaredCapabilities, type CatalogSnapshot, type ResolvedModel } from '@luxy/shared';
import { normalizedSearchText } from '../conversation.js';

type Served = CatalogSnapshot['models'][number];
export const CATALOG_FACETS = {
  all: 'Todos los modelos',
  image: 'Declara entrada de imagen',
  tools: 'Declara herramientas',
  reasoning: 'Declara razonamiento',
  usable: 'Disponible en Luxy',
} as const;
type Facet = keyof typeof CATALOG_FACETS;
export function modelAvailability(row: DirectoryRow): string {
  if (!row.served && !row.resolved) return 'Sólo en el historial de Laboratorio';
  if (!row.resolved) return 'Fuera del registro de Luxy';
  if (row.resolved.usable) return 'Disponible';
  return row.resolved.servedByConnection === null ? 'Sin comprobar' : 'No disponible';
}
export type DirectoryRow = {
  apiModel: string;
  family: string;
  resolved: ResolvedModel | null;
  served: Served | null;
  facets: Facet[];
  search: string;
};

export function catalogDirectory(servedModels: Served[], resolvedModels: ResolvedModel[], measuredNames: Iterable<string> = []): DirectoryRow[] {
  // el registro conserva la primera fila en un conflicto. La ficha conserva esa misma declaración.
  const served = new Map<string, Served>();
  for (const row of servedModels) if (!served.has(row.apiModel)) served.set(row.apiModel, row);
  const resolved = new Map(resolvedModels.map((row) => [row.definition.apiModel, row]));
  const names = new Set([...served.keys(), ...resolved.keys(), ...measuredNames]);
  const rows: DirectoryRow[] = [];
  for (const apiModel of names) {
    const declaration = served.get(apiModel) ?? null;
    const model = resolved.get(apiModel) ?? null;
    const definition = model?.definition;
    const family = guessDisplayGroup(apiModel);
    const rawFlags = declaration?.declaredCapabilities ?? [];
    const flags = mapDeclaredCapabilities(rawFlags);
    const facets: Facet[] = ['all'];
    if (flags.includes('image_input')) facets.push('image');
    if (flags.includes('agent_tools')) facets.push('tools');
    if (declaration?.reasoning === true || (declaration?.reasoning !== false &&
        (flags.includes('reasoning') || Boolean(declaration?.reasoningEfforts?.length)))) facets.push('reasoning');
    if (model?.usable) facets.push('usable');
    const search = normalizedSearchText([
      apiModel, family, definition?.displayName, definition?.family,
      ...(definition?.telegramAliases ?? []).map((alias) => '/' + alias), ...rawFlags,
    ].join(' '));
    rows.push({ apiModel, family, served: declaration, resolved: model, facets, search });
  }
  return rows.sort((left, right) => left.apiModel.localeCompare(right.apiModel, 'es', { numeric: true }));
}

export function directoryMatches(rows: DirectoryRow[], query: string, family: string, facet: Facet): DirectoryRow[] {
  const terms = normalizedSearchText(query).split(' ').filter(Boolean);
  return rows.filter((row) => (!family || row.family === family) && row.facets.includes(facet) &&
    terms.every((term) => row.search.includes(term)));
}

export function directorySelection(rows: DirectoryRow[], matches: DirectoryRow[], selected: string | null) {
  return rows.find((row) => row.apiModel === selected) ?? matches[0] ?? null;
}

export const DIRECTORY_PAGE_SIZE = 18;
export function directoryPage(matches: DirectoryRow[], requestedPage: number) {
  const pages = Math.max(1, Math.ceil(matches.length / DIRECTORY_PAGE_SIZE));
  const page = Math.max(0, Math.min(requestedPage, pages - 1));
  const start = page * DIRECTORY_PAGE_SIZE;
  return { page, pages, rows: matches.slice(start, start + DIRECTORY_PAGE_SIZE) };
}
