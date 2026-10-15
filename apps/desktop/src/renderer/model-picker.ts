// el orden, los grupos y el buscador de los selectores de modelo (F38).
//
// POR QUE: NanoGPT sirve ~650 modelos y Privado los pintaba en el orden de
// /v1/models, sin grupos; el <select> nativo solo busca por el PRINCIPIO del
// texto y casi todos empiezan por su prefijo: «gemma» no llegaba a
// `ateron/gemma-4-dark-thoughts-v2-31b`.
//
// SOLO presentacion: no decide que viaja (`modelForProvider`, con la lista
// entera) ni quien ejecuta; nunca reordena la lista que recibe, que es la
// compartida de useCatalog. Aqui no hay E/S ni React a proposito: es la parte
// que se puede probar sola.
import { normalizedSearchText } from './conversation.js';

/**
 * desde aqui buscador, orden y grupos; por debajo la pantalla no cambia.
 * Datos del 14/10: Groq 4, hcnsec 13, Horde 27-29, Mistral 46, bynara 61,
 * NanoGPT 646. El corte va en el hueco entre 29 y 46.
 */
export const LONG_MODEL_LIST = 40;

/** si una lista de `total` modelos lleva buscador, orden y grupos */
export function isLongModelList(total: number): boolean {
  return total >= LONG_MODEL_LIST;
}

/** un prefijo con menos modelos que esto va con «Prefijos con un solo modelo» */
const MIN_PREFIX_GROUP = 2;

export const OWN_SETTINGS_GROUP = 'Con ajustes propios';
export const SINGLE_PREFIX_GROUP = 'Prefijos con un solo modelo';
export const NO_PREFIX_GROUP = 'Sin prefijo';
export const REST_GROUP = 'Los demás';
const KEPT_OUTSIDE = 'El elegido sigue en la lista aunque no coincida.';
/** lo que no sale al buscar puede ser solo que el catalogo guardado es viejo */
const REFRESH_HINT =
  'Si es un modelo nuevo, actualiza su catálogo en Modelos con «Actualizar modelos»: ' +
  'aquí solo sale lo que ya está guardado.';

export interface PickableModel {
  apiModel: string;
  displayName: string;
}

export interface ModelPickerEntry<T> {
  model: T;
  /** lo que se busca, ya normalizado una vez por lista y no por tecla */
  haystack: string;
}

export interface ModelPickerGroup<T> {
  key: string;
  /** sin el recuento, que depende de la busqueda; null = sin cabecera */
  title: string | null;
  entries: ReadonlyArray<ModelPickerEntry<T>>;
}

/** el orden y los grupos de una lista: no dependen de lo que se busca */
export interface ModelPickerLayout<T> {
  long: boolean;
  total: number;
  groups: ReadonlyArray<ModelPickerGroup<T>>;
}

export interface ModelOptionGroup<T> {
  key: string;
  /** la cabecera con lo que se ve: «deepseek/ · 18»; null = sin cabecera */
  label: string | null;
  models: T[];
}

/** lo que se pinta con una busqueda concreta */
export interface ModelPickerView<T> {
  long: boolean;
  total: number;
  groups: ModelOptionGroup<T>[];
  /** los que casan (todos sin busqueda); el elegido que no casa NO cuenta */
  matches: number;
  /** la busqueda como se cita: con su grafia y los espacios juntos; '' = no filtra */
  query: string;
  words: number;
  /** el elegido no casa y sigue en la lista para no perderlo */
  keptOutside: boolean;
}

const NO_PINS: ReadonlySet<string> = new Set();

// idioma fijo: `localeCompare` sin idioma depende del sistema (catalog.ts). Con
// `numeric` v2 va antes que v10 y qwen3-8b antes que qwen3-14b; con `base`,
// «TheDrummer» y «thedrummer» ordenan juntos
const COLLATOR = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

const binary = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * lo que va antes de la primera «:». Las variantes (`:thinking`, `:high`,
 * `:64000`) se ordenan detras de su base: con el nombre entero, «-» ordena
 * antes que «:» y `qwen/qwen3.8-27b:thinking` quedaba 17 puestos detras de
 * `qwen/qwen3.8-27b`, despues de todas sus hermanas con guion.
 */
function baseOf(name: string): string {
  const colon = name.indexOf(':');
  return colon < 0 ? name : name.slice(0, colon);
}

/** sin el desempate: dos nombres que solo cambian en mayusculas dan 0 */
function compareLoose(a: string, b: string): number {
  return COLLATOR.compare(baseOf(a), baseOf(b)) || COLLATOR.compare(a, b);
}

/** total y determinista: lo que el collator iguala lo desempatan los bytes */
function compareNames(a: string, b: string): number {
  return compareLoose(a, b) || binary(a, b);
}

/** primero lo que se ve, luego el nombre que viaja */
function compareModels(a: PickableModel, b: PickableModel): number {
  return (
    compareLoose(a.displayName, b.displayName) ||
    compareNames(a.apiModel, b.apiModel) ||
    binary(a.displayName, b.displayName)
  );
}

/** la grafia mas repetida de un prefijo; si empatan, la menor por bytes */
function preferredSpelling(spellings: ReadonlyMap<string, number>): string {
  let best = '';
  let bestCount = 0;
  for (const [spelling, count] of spellings) {
    if (count > bestCount || (count === bestCount && binary(spelling, best) < 0)) {
      best = spelling;
      bestCount = count;
    }
  }
  return best;
}

interface PrefixBucket<T> {
  spellings: Map<string, number>;
  entries: Array<ModelPickerEntry<T>>;
}

/**
 * el orden y los grupos de una lista de modelos.
 *
 * Con menos de `LONG_MODEL_LIST` devuelve la lista tal cual llega, en un solo
 * grupo sin cabecera: la pantalla queda como estaba.
 *
 * Desde ahi agrupa por el texto literal antes de la PRIMERA «/» del `apiModel`,
 * sin distinguir mayusculas. No dice «fabricante» en ningun sitio: `TEE/` no lo
 * es (`D-093`). No se agrupa por `family` —en NanoGPT deja 405 en `other`— ni
 * con `guessDisplayGroup`, que es una adivinanza.
 *
 * `pinned` son los `apiModel` exactos con ajustes propios: suben a su grupo y
 * salen de los demas; repetido, el valor de la opcion dejaria de decir cual se
 * eligio. `searchText` añade lo que la opcion enseña ademas del nombre.
 *
 * `long` impone el modo en vez de deducirlo del tamaño: el B del Laboratorio
 * es la lista de A sin el elegido, y con 40 compatibles A salia con buscador y
 * B, con 39, sin el.
 */
export function modelPickerLayout<T extends PickableModel>(
  models: readonly T[],
  pinned: ReadonlySet<string> = NO_PINS,
  searchText?: (model: T) => string,
  long: boolean = isLongModelList(models.length),
): ModelPickerLayout<T> {
  const entries = models.map((model): ModelPickerEntry<T> => ({
    model,
    // el visible puede venir recortado con «…» y en las fichas de fabrica no
    // coincide con el `apiModel`: se busca en los dos
    haystack: normalizedSearchText(
      searchText === undefined
        ? `${model.apiModel} ${model.displayName}`
        : `${model.apiModel} ${model.displayName} ${searchText(model)}`,
    ),
  }));
  const total = entries.length;
  if (!long) {
    return { long: false, total, groups: [{ key: 'all', title: null, entries }] };
  }

  const own: Array<ModelPickerEntry<T>> = [];
  const noPrefix: Array<ModelPickerEntry<T>> = [];
  const rest: Array<ModelPickerEntry<T>> = [];
  const buckets = new Map<string, PrefixBucket<T>>();
  for (const entry of entries) {
    const { apiModel } = entry.model;
    // exacto, distinguiendo mayusculas, como el agente (`Object.hasOwn`)
    if (pinned.has(apiModel)) {
      own.push(entry);
      continue;
    }
    rest.push(entry);
    const slash = apiModel.indexOf('/');
    // una barra al principio no deja prefijo que nombrar
    if (slash <= 0) {
      noPrefix.push(entry);
      continue;
    }
    const spelling = apiModel.slice(0, slash);
    const key = spelling.toLowerCase();
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = { spellings: new Map(), entries: [] };
      buckets.set(key, bucket);
    }
    bucket.spellings.set(spelling, (bucket.spellings.get(spelling) ?? 0) + 1);
    bucket.entries.push(entry);
  }

  const groups: Array<ModelPickerGroup<T>> = [];
  const add = (key: string, title: string | null, list: Array<ModelPickerEntry<T>>): void => {
    if (list.length === 0) return;
    // sobre una copia: la de entrada se queda en su orden
    const sorted = [...list].sort((a, b) => compareModels(a.model, b.model));
    groups.push({ key, title, entries: sorted });
  };

  add('own', OWN_SETTINGS_GROUP, own);
  const named = [...buckets].filter(([, bucket]) => bucket.entries.length >= MIN_PREFIX_GROUP);
  // con un solo prefijo repetido, las cabeceras no ayudarian a buscar nada
  if (named.length >= 2) {
    const titled = named
      .map(([key, bucket]) => ({
        key,
        title: `${preferredSpelling(bucket.spellings)}/`,
        entries: bucket.entries,
      }))
      .sort((a, b) => compareNames(a.title, b.title));
    for (const group of titled) add(`prefix:${group.key}`, group.title, group.entries);
    add(
      'single-prefix',
      SINGLE_PREFIX_GROUP,
      [...buckets.values()]
        .filter((bucket) => bucket.entries.length < MIN_PREFIX_GROUP)
        .flatMap((bucket) => bucket.entries),
    );
    add('no-prefix', NO_PREFIX_GROUP, noPrefix);
  } else if (own.length > 0) {
    add('rest', REST_GROUP, rest);
  } else {
    add('all', null, rest);
  }
  return { long: true, total, groups };
}

/**
 * el elegido, para `filterModelPicker`: se reconoce por el MISMO campo que da
 * el valor de cada opcion. En el Laboratorio es la id, y el mismo `apiModel`
 * lo pueden servir dos conexiones: comparar el nombre conservaba las dos y
 * dejaba a la vista una opcion que no es la elegida.
 */
export function keepChosen<T extends { id: string; apiModel: string }>(
  valueField: 'apiModel' | 'id',
  value: string,
): (model: T) => boolean {
  return (model) => model[valueField] === value;
}

/**
 * lo que se ve con una busqueda: casa por palabras y todas son obligatorias,
 * sin mayusculas ni tildes.
 *
 * `keep` es el elegido: no desaparece nunca aunque no case, porque el valor del
 * <select> tiene que tener su <option>. Sigue en su grupo y no cuenta en
 * `matches`. Los grupos sin nada que enseñar se quitan.
 *
 * Con una lista corta la busqueda se ignora: un texto viejo puede seguir en el
 * estado si el catalogo encoge, y ya no hay caja para borrarlo.
 */
export function filterModelPicker<T extends PickableModel>(
  layout: ModelPickerLayout<T>,
  query: string,
  keep: (model: T) => boolean,
): ModelPickerView<T> {
  if (!layout.long) {
    return {
      long: false,
      total: layout.total,
      groups: layout.groups
        .filter((group) => group.entries.length > 0)
        .map((group) => ({
          key: group.key,
          label: null,
          models: group.entries.map((entry) => entry.model),
        })),
      matches: layout.total,
      query: '',
      words: 0,
      keptOutside: false,
    };
  }

  const words = normalizedSearchText(query)
    .split(' ')
    .filter((word) => word.length > 0);
  let matches = 0;
  let keptOutside = false;
  const groups: Array<ModelOptionGroup<T>> = [];
  for (const group of layout.groups) {
    const visible: T[] = [];
    for (const entry of group.entries) {
      if (words.every((word) => entry.haystack.includes(word))) {
        matches += 1;
        visible.push(entry.model);
      } else if (keep(entry.model)) {
        keptOutside = true;
        visible.push(entry.model);
      }
    }
    if (visible.length === 0) continue;
    groups.push({
      key: group.key,
      label: group.title === null ? null : `${group.title} · ${visible.length}`,
      models: visible,
    });
  }
  return {
    long: true,
    total: layout.total,
    groups,
    matches,
    query: words.length === 0 ? '' : query.trim().replace(/\s+/g, ' '),
    words: words.length,
    keptOutside,
  };
}

/**
 * la linea de estado bajo el buscador, o null si no se esta buscando.
 *
 * `scope` completa «Ningún modelo {scope} lleva…». `catalogHint` manda a
 * actualizar el catalogo cuando no sale nada: es la causa probable donde la
 * lista ES el catalogo guardado, y una pista falsa donde la recortan otras
 * cosas, como las capacidades de una prueba del Laboratorio.
 */
export function describeModelSearch(
  view: ModelPickerView<unknown>,
  scope: string,
  catalogHint = true,
): string | null {
  if (view.query === '') return null;
  const kept = view.keptOutside ? ` ${KEPT_OUTSIDE}` : '';
  if (view.matches === 0) {
    const what =
      view.words === 1
        ? `lleva «${view.query}» en el nombre`
        : `lleva en el nombre todas estas palabras: «${view.query}»`;
    return `Ningún modelo ${scope} ${what}.${kept}${catalogHint ? ` ${REFRESH_HINT}` : ''}`;
  }
  return `${view.matches === 1 ? 'Coincide' : 'Coinciden'} ${view.matches} de ${view.total}.${kept}`;
}

/**
 * los nombres de un `datalist` en el mismo orden que el selector; por debajo
 * de `LONG_MODEL_LIST`, tal cual llegan. Un datalist no admite grupos y ya
 * filtra al escribir: aqui solo se ordena. Devuelve siempre una copia.
 */
export function orderedModelNames(names: readonly string[]): string[] {
  return isLongModelList(names.length) ? [...names].sort(compareNames) : [...names];
}
