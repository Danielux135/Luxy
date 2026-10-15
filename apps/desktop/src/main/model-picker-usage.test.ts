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

  it('pinta sus dos selectores con ModelPicker y lo vacia al cambiar de proveedor', () => {
    expect(conversacion).toMatch(/<ModelPicker\s+key=\{provider\}/);
    expect(vista).toMatch(/<ModelPicker\s+key=\{elegido\}/);
    expect(conversacion).not.toContain('providerModels.map(');
    expect(vista).not.toContain('providerModels.map(');
  });

  it('valida lo elegido contra la lista entera, no contra la que deja ver el buscador', () => {
    expect(conversacion).toContain('modelForProvider(models, provider, composer.model, providers)');
    expect(vista).toMatch(/modelForProvider\(\s*models,\s*elegido,/);
  });

  it('los de ajustes propios solo suben en el de la conversacion', () => {
    // describir una imagen fija su propio tope en la peticion: ahi no valen
    expect(conversacion).toMatch(/pinned=\{ownSettings\}/);
    expect(vista).not.toContain('pinned=');
  });

  it('el de la prueba de vista se llama distinto: los dos estan en la misma pagina', () => {
    // sin esto, un lector de pantalla leia dos «Buscar modelo» y dos «Modelo»
    expect(vista).toContain('label="Modelo para probar la vista"');
    expect(conversacion).not.toContain('label="Modelo para probar la vista"');
  });

  it('con la lista larga, lo que Conexiones aplica al modelo va dentro de su campo', () => {
    // el selector largo ocupa su propia linea, y lo pintado debajo de la fila
    // quedaba bajo «Proyecto», como si hablase de el
    const desde = conversacion.indexOf('<ModelPicker');
    const campo = conversacion.slice(desde, conversacion.indexOf('</Field>', desde));
    expect(desde).toBeGreaterThan(0);
    expect(campo).toContain('{modelSettingsLine}');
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
      /filterModelPicker\(\s*layout,\s*query,\s*keepChosen\(valueField,\s*value\)\s*\)/,
    );
  });

  it('la linea de estado va debajo del select: al teclear no lo mueve', () => {
    const largo = PICKER.slice(PICKER.indexOf('className="model-picker"'));
    const select = largo.indexOf('{select}');
    expect(select).toBeGreaterThan(0);
    expect(largo.indexOf('role="status"')).toBeGreaterThan(select);
  });
});

describe('las sugerencias de modelo de Conversaciones', () => {
  it('salen ordenadas', () => {
    expect(CONVERSATIONS).toMatch(/orderedModelNames\(\s*modelsForProvider\(/);
  });
});
