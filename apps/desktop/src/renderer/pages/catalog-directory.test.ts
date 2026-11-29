import { buildCatalogSnapshot, buildDefaultCatalog, ModelRegistry } from '@luxy/shared';
import { describe, expect, it } from 'vitest';
import { CATALOG_FACETS, DIRECTORY_PAGE_SIZE, catalogDirectory, directoryMatches, directoryPage, directorySelection } from './catalog-directory.js';

const read = (data: unknown[]) => buildCatalogSnapshot({
  connectionId: 'pasarela', fetchedAt: '2026-11-29T10:00:00Z', modelsPayload: { data }, pricingPayload: null,
}).models;
const rows = catalogDirectory(read([
  { id: 'modelo-normal', capabilities: { multimodal: true, tool_use: true, reasoning: false } },
  { id: 'modelo-mental', capabilities: { reasoning: true } },
  { id: 'Modelo-normal' }, { id: 'modelo-vision-sólo-por-nombre' },
]), []);

describe('directorio de modelos de un origen', () => {
  it('une declaración y definición por nombre exacto y mantiene lo que no entró en el registro', () => {
    const defs = buildDefaultCatalog();
    const name = defs[0]!.apiModel;
    const resolved = new ModelRegistry({ connections: [], models: defs }).resolveAll();
    const declared = read([{ id: name, capabilities: { vision: true } }, { id: 'modelo-suelto' }]);
    const directory = catalogDirectory([declared[0]!, declared[0]!, declared[1]!], resolved);
    expect(directory.filter((row) => row.apiModel === name)).toHaveLength(1);
    expect(directory.find((row) => row.apiModel === name)).toMatchObject({ served: { apiModel: name }, resolved: { definition: { apiModel: name } } });
    expect(directory.find((row) => row.apiModel === 'modelo-suelto')?.resolved).toBeNull();
    expect(directory.some((row) => row.served === null && row.resolved !== null)).toBe(true);
  });

  it('filtra por capacidades declaradas y conserva mayúsculas distintas, razonamiento negativo y nombres sin declaración', () => {
    expect(Object.keys(CATALOG_FACETS)).toHaveLength(5);
    expect(directoryMatches(rows, '', '', 'image').map((row) => row.apiModel)).toEqual(['modelo-normal']);
    expect(directoryMatches(rows, '', '', 'tools').map((row) => row.apiModel)).toEqual(['modelo-normal']);
    expect(directoryMatches(rows, '', '', 'reasoning').map((row) => row.apiModel)).toEqual(['modelo-mental']);
    expect(directoryMatches(rows, '', '', 'usable')).toHaveLength(0);
    expect(directoryMatches(rows, 'NORMAL', '', 'all')).toHaveLength(2);
    expect(directoryMatches(rows, 'solo vision', '', 'all')).toHaveLength(1);
    expect(directoryMatches(rows, '', 'inexistente', 'all')).toEqual([]);
  });

  it('conserva una elección al filtrar y usa una coincidencia vigente cuando desaparece del origen', () => {
    const visible = directoryMatches(rows, 'mental', '', 'all');
    expect(directorySelection(rows, visible, 'modelo-normal')?.apiModel).toBe('modelo-normal');
    expect(directorySelection(rows, visible, 'retirado')?.apiModel).toBe('modelo-mental');
    expect(directorySelection(rows, [], null)).toBeNull();
    expect(directorySelection([], [], 'modelo-normal')).toBeNull();
  });

  it('pagina después de filtrar y ajusta la página cuando deja de existir tras una actualización', () => {
    const declared = read(Array.from({ length: DIRECTORY_PAGE_SIZE + 1 }, (_, i) => ({ id: 'fila-' + (i + 1) })));
    const directory = catalogDirectory(declared, []);
    const last = directory.at(-1)!;
    expect(directoryPage(directory, 5)).toMatchObject({ page: 1, pages: 2, rows: [last] });
    const one = directoryMatches(directory, last.apiModel, '', 'all');
    expect(directoryPage(one, 1)).toMatchObject({ page: 0, pages: 1, rows: [last] });
    expect(directoryPage(directory.slice(0, DIRECTORY_PAGE_SIZE), 1).pages).toBe(1);
  });
});
