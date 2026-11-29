// los selectores de modelo con buscador, orden y grupos (F38).
//
// Es una prueba ESTATICA, sobre el texto del codigo, como
// `owner-change-panel.test.ts`: el renderer no se monta en las pruebas. Vive en
// `main` porque necesita leer archivos. Un cambio de formato puede darle un falso
// rojo; lo que fija es esto:
//
// 1. Privado pinta sus dos selectores con `ModelPicker`, y cambiar de proveedor
//    lo remonta y vacia la busqueda;
// 2. lo elegido se valida contra la lista ENTERA (`modelForProvider`), nunca
//    contra lo que deja ver el buscador;
// 3. el Laboratorio y Conversaciones usan lo mismo;
// 4. el componente engancha la logica pura de `model-picker.ts` como debe: la
//    logica tiene sus pruebas, pero una linea mal puesta aqui no la ve ninguna.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const leer = (relativo: string): string =>
  readFileSync(fileURLToPath(new URL(relativo, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const VAULT_PAGE = leer('../renderer/pages/Vault.tsx');
const LAB = leer('../renderer/pages/Laboratory.tsx');
const CONVERSATIONS = leer('../renderer/pages/Conversations.tsx');
const STUDIO = leer('../renderer/pages/Studio.tsx');
const FIELD = leer('../renderer/ui/ProviderModelField.tsx');
const PICKER = leer('../renderer/ui/ModelPicker.tsx');

/** el cuerpo de una funcion de primer nivel: hasta el cierre `}` en la columna 0 */
function cuerpo(source: string, firma: string): string {
  const start = source.indexOf(firma);
  if (start < 0) return '';
  const end = source.indexOf('\n}\n', start);
  return source.slice(start, end < 0 ? undefined : end);
}

describe('el selector de modelo de Privado', () => {
  const conversacion = cuerpo(VAULT_PAGE, 'function ConversationPanel(');
  const vista = cuerpo(VAULT_PAGE, 'function VisionBench(');

  it('existe donde se lo busca', () => {
    expect(conversacion.length).toBeGreaterThan(0);
    expect(vista.length).toBeGreaterThan(0);
    expect(conversacion).not.toContain('\nfunction ');
    expect(vista).not.toContain('\nfunction ');
  });

  it('comparte el selector de proveedor y modelo en el chat y la prueba de vista', () => {
    for (const panel of [conversacion, vista]) expect(panel).toContain('<ProviderSelect');
    expect(conversacion).toMatch(/<ProviderModelField\s+key=\{provider\}/);
    expect(vista).toMatch(/<ProviderModelField\s+key=\{elegido\}/);
    expect(vista).toContain('label="Modelo para probar la vista"');
    expect(vista).toContain('showPins={false}');
  });

  it('valida lo elegido contra el catálogo completo y conserva la información de ajustes', () => {
    for (const panel of [conversacion, vista])
      expect(panel).toContain('savedModelChoice(catalog,');
    expect(conversacion).toContain('{modelSettingsLine}');
  });

  it('el filtro de la sonda no recorta los candidatos marcados al ejecutar', () => {
    const panel = cuerpo(VAULT_PAGE, 'function CompatibilityPanel(');
    expect(panel).toContain('<CatalogOriginRefresh');
    expect(panel).toContain('visible.map(');
    expect(panel).toMatch(/const targets = marked\b/);
  });
});

describe('el selector de modelo del Laboratorio', () => {
  it('usa ModelPicker en A y en B, con la id como valor', () => {
    expect(LAB.match(/<ModelPicker\b/g)?.length).toBe(2);
    expect(LAB.match(/valueField="id"/g)?.length).toBe(2);
    // su lista la recortan las capacidades de la prueba, no el catalogo
    // guardado: mandar a actualizarlo seria una pista falsa
    expect(LAB.match(/catalogHint=\{false\}/g)?.length).toBe(2);
  });

  it('B no dice que ningun compatible lleva lo buscado cuando lo lleva el modelo A', () => {
    // su lista es la de A sin el elegido
    expect(LAB).toContain('scope="compatible con esta prueba, aparte del modelo A,"');
  });

  it('B es largo o corto segun la lista de A, no segun la suya, que tiene uno menos', () => {
    expect(LAB).toMatch(/long=\{isLongModelList\(compatibleModels\.length\)\}/);
  });
});

describe('el componente ModelPicker', () => {
  it('busca tambien en lo que enseña cada opcion', () => {
    // «ve imágenes» salia en Privado y no se encontraba: la pista mandaba a
    // actualizar un catalogo que ya lo tenia
    expect(PICKER).toMatch(/modelPickerLayout\(\s*models,\s*pinned,\s*optionLabel,/);
    expect(PICKER).not.toContain('searchText');
  });

  it('conserva el elegido por el mismo campo que da el valor de la opcion', () => {
    expect(PICKER).toMatch(
      /filterModelPicker\(\s*layout,\s*query,\s*keepChosen\(valueField,\s*value\)\s*,/,
    );
  });

  it('la linea de estado va debajo del select: al teclear no lo mueve', () => {
    const largo = PICKER.slice(PICKER.indexOf('className="model-picker"'));
    const select = largo.indexOf('{select}');
    expect(select).toBeGreaterThan(0);
    expect(largo.indexOf('role="status"')).toBeGreaterThan(select);
  });
});

describe('selección de un ejecutor para chats y trabajos', () => {
  it('comparte proveedor, modelo exacto y búsqueda en A, B y Trabajos', () => {
    for (const [source, count] of [
      [CONVERSATIONS, 2],
      [STUDIO, 1],
    ] as const) {
      expect(source.match(/<ProviderModelField\b/g)).toHaveLength(count);
      expect(source.match(/<ProviderSelect\b/g)).toHaveLength(count);
      expect(source.match(/\ballowCustom\b/g)).toHaveLength(count);
    }
    expect(FIELD).toContain('<ModelPicker');
    expect(FIELD).toContain('<CatalogRefresh');
    expect(LAB).toContain('<CatalogOriginRefresh');
  });
});
