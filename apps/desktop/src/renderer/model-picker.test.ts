// el orden, los grupos y el buscador de los selectores de modelo (F38).
//
// Lo que se fija: por debajo de 40 la pantalla no cambia; desde 40 el orden es
// natural y no depende de lo que mande la pasarela; los grupos salen del texto
// antes de la primera barra; los de ajustes propios van arriba una sola vez; y
// buscar nunca hace desaparecer lo elegido.
import { describe, expect, it } from 'vitest';
import {
  LONG_MODEL_LIST,
  describeModelSearch,
  filterModelPicker,
  isLongModelList,
  keepChosen,
  modelPickerLayout,
  orderedModelNames,
  type ModelPickerView,
} from './model-picker.js';

interface Ficha {
  id: string;
  apiModel: string;
  displayName: string;
}

function m(apiModel: string, displayName: string = apiModel): Ficha {
  return { id: apiModel, apiModel, displayName };
}

/** completa con modelos sin prefijo hasta `total`, para cruzar el umbral */
function hasta(total: number, modelos: Ficha[]): Ficha[] {
  const relleno = Array.from({ length: Math.max(0, total - modelos.length) }, (_, i) =>
    m(`relleno-${i}`),
  );
  return [...modelos, ...relleno];
}

const NADA = (): boolean => false;
const ATERON = 'ateron/gemma-4-dark-thoughts-v2-31b';
const FLASH = 'deepseek/deepseek-v4-flash';

const etiquetas = (view: ModelPickerView<Ficha>): Array<string | null> =>
  view.groups.map((group) => group.label);
const nombres = (models: readonly Ficha[]): string[] => models.map((model) => model.apiModel);
const todos = (view: ModelPickerView<Ficha>): string[] =>
  nombres(view.groups.flatMap((group) => group.models));
const grupo = (view: ModelPickerView<Ficha>, label: string): Ficha[] =>
  view.groups.find((group) => group.label === label)?.models ?? [];

describe('selector de modelo: lista corta', () => {
  it('con menos de 40 no cambia nada: ni orden, ni grupos, ni buscador, ni ajustes propios', () => {
    expect(LONG_MODEL_LIST).toBe(40);
    // desordenados y con prefijos: con 40 saldrian agrupados
    const corta = Array.from({ length: 39 }, (_, i) => m(`p${i % 3}/modelo-${39 - i}`));
    const layout = modelPickerLayout(corta, new Set([corta[4]!.apiModel]));
    expect(layout.long).toBe(false);

    const view = filterModelPicker(layout, 'zzz', NADA);
    expect(view.long).toBe(false);
    expect(etiquetas(view)).toEqual([null]);
    expect(todos(view)).toEqual(nombres(corta));
    expect(view.matches).toBe(39);
    expect(view.query).toBe('');
    expect(describeModelSearch(view, 'de nanogpt en esta lista')).toBeNull();

    expect(modelPickerLayout([...corta, m('uno-mas')]).long).toBe(true);
  });

  it('el modo largo se puede imponer a una lista de menos de 40', () => {
    // el B del Laboratorio es la lista de A sin el elegido: con 40 compatibles,
    // A salia con buscador y grupos y B, con 39, sin nada
    expect(isLongModelList(39)).toBe(false);
    expect(isLongModelList(40)).toBe(true);
    const corta = Array.from({ length: 39 }, (_, i) => m(`p${i % 3}/modelo-${39 - i}`));
    expect(modelPickerLayout(corta).long).toBe(false);

    const layout = modelPickerLayout(corta, undefined, undefined, true);
    expect(layout.long).toBe(true);
    expect(etiquetas(filterModelPicker(layout, '', NADA))).toEqual([
      'p0/ · 13',
      'p1/ · 13',
      'p2/ · 13',
    ]);
    // y busca: modelo-1 y del modelo-10 al modelo-19
    const view = filterModelPicker(layout, 'modelo-1', NADA);
    expect(view.matches).toBe(11);
    expect(view.total).toBe(39);
    expect(describeModelSearch(view, 'compatible con esta prueba', false)).toBe(
      'Coinciden 11 de 39.',
    );
  });
});

describe('selector de modelo: orden', () => {
  it('desde 40 ordena de forma natural, sin distinguir mayusculas ni depender de la llegada', () => {
    const desordenados = [
      'qwen3-30b-a3b',
      'model-v10',
      'Beta',
      'qwen3-14b',
      'alpha',
      'model-v2',
      'qwen3-8b',
    ];
    const lista = hasta(
      40,
      desordenados.map((nombre) => m(nombre)),
    );
    const esperado = [
      'alpha',
      'Beta',
      'model-v2',
      'model-v10',
      'qwen3-8b',
      'qwen3-14b',
      'qwen3-30b-a3b',
    ];
    for (const entrada of [lista, [...lista].reverse()]) {
      const view = filterModelPicker(modelPickerLayout(entrada), '', NADA);
      // sin prefijos no hay cabeceras
      expect(etiquetas(view)).toEqual([null]);
      expect(todos(view).filter((nombre) => !nombre.startsWith('relleno-'))).toEqual(esperado);
    }
  });

  it('dos nombres que solo cambian en mayusculas salen siempre en el mismo orden', () => {
    const orden = (entrada: Ficha[]): string[] =>
      todos(filterModelPicker(modelPickerLayout(hasta(40, entrada)), '', NADA)).filter((nombre) =>
        nombre.endsWith('/x'),
      );
    expect(orden([m('TheDrummer/x'), m('thedrummer/x')])).toEqual(['TheDrummer/x', 'thedrummer/x']);
    expect(orden([m('thedrummer/x'), m('TheDrummer/x')])).toEqual(['TheDrummer/x', 'thedrummer/x']);
  });

  it('una variante con «:» va detras de su base, no detras de sus hermanas con guion', () => {
    // «-» ordena antes que «:», y `:thinking` quedaba 17 puestos lejos de su base
    const variantes = ['q/m-27b-antislop', 'q/m-27b:thinking', 'q/m-27b'];
    const esperado = ['q/m-27b', 'q/m-27b:thinking', 'q/m-27b-antislop'];
    const view = filterModelPicker(
      modelPickerLayout(
        hasta(
          40,
          variantes.map((n) => m(n)),
        ),
      ),
      '',
      NADA,
    );
    expect(todos(view).filter((nombre) => nombre.startsWith('q/'))).toEqual(esperado);
    const sugerencias = orderedModelNames(
      nombres(
        hasta(
          40,
          variantes.map((n) => m(n)),
        ),
      ),
    );
    expect(sugerencias.filter((nombre) => nombre.startsWith('q/'))).toEqual(esperado);
  });
});

describe('selector de modelo: grupos', () => {
  it('agrupa por lo que va antes de la PRIMERA barra, sin distinguir mayusculas', () => {
    const lista = hasta(40, [
      m('TheDrummer/a'),
      m('thedrummer/c'),
      m('raro/sub/x'),
      m('TheDrummer/b'),
      m('raro/y'),
    ]);
    const view = filterModelPicker(modelPickerLayout(lista), '', NADA);
    // la grafia de la cabecera es la mas repetida
    expect(etiquetas(view)).toEqual(['raro/ · 2', 'TheDrummer/ · 3', 'Sin prefijo · 35']);
    expect(nombres(grupo(view, 'TheDrummer/ · 3'))).toEqual([
      'TheDrummer/a',
      'TheDrummer/b',
      'thedrummer/c',
    ]);
    expect(nombres(grupo(view, 'raro/ · 2'))).toEqual(['raro/sub/x', 'raro/y']);
  });

  it('cabeceras en orden: prefijos, los de un solo modelo y al final los que no tienen', () => {
    const lista = hasta(40, [
      m('deepseek/deepseek-v4-pro'),
      m('TheDrummer/Cydonia-24B-v4.3'),
      m(ATERON),
      m('anthropic/claude-x'),
      m('/empieza-por-barra'),
      m('thedrummer/rocinante'),
      m(FLASH),
      m('anthropic/claude-y'),
      m('TheDrummer/skyfall'),
    ]);
    const view = filterModelPicker(modelPickerLayout(lista), '', NADA);
    expect(etiquetas(view)).toEqual([
      'anthropic/ · 2',
      'deepseek/ · 2',
      'TheDrummer/ · 3',
      'Prefijos con un solo modelo · 1',
      'Sin prefijo · 32',
    ]);
    expect(nombres(grupo(view, 'Prefijos con un solo modelo · 1'))).toEqual([ATERON]);
    // una barra al principio no es un prefijo
    expect(nombres(grupo(view, 'Sin prefijo · 32'))).toContain('/empieza-por-barra');
  });

  it('con un solo prefijo repetido no hay cabeceras: una lista ordenada', () => {
    const openai = Array.from({ length: 30 }, (_, i) => m(`openai/m-${i}`));
    const sueltos = Array.from({ length: 10 }, (_, i) => m(`a-${i}`));
    const view = filterModelPicker(modelPickerLayout([...openai, ...sueltos].reverse()), '', NADA);
    expect(etiquetas(view)).toEqual([null]);
    expect(todos(view)).toEqual([...nombres(sueltos), ...nombres(openai)]);
  });

  it('los de ajustes propios van arriba, una sola vez y por su nombre exacto', () => {
    const lista = hasta(40, [
      m('deepseek/deepseek-v4-pro'),
      m(FLASH),
      m('deepseek/deepseek-v3.2'),
      m('anthropic/a'),
      m('anthropic/b'),
    ]);
    const pinned = new Set([FLASH, 'Deepseek/deepseek-v4-pro']);
    const view = filterModelPicker(modelPickerLayout(lista, pinned), '', NADA);
    expect(etiquetas(view)).toEqual([
      'Con ajustes propios · 1',
      'anthropic/ · 2',
      'deepseek/ · 2',
      'Sin prefijo · 35',
    ]);
    expect(nombres(grupo(view, 'Con ajustes propios · 1'))).toEqual([FLASH]);
    // `Deepseek/` no es `deepseek/`: el pro sigue en su grupo
    expect(nombres(grupo(view, 'deepseek/ · 2'))).toEqual([
      'deepseek/deepseek-v3.2',
      'deepseek/deepseek-v4-pro',
    ]);
    expect(todos(view)).toHaveLength(40);
    expect(new Set(todos(view)).size).toBe(40);
  });

  it('un prefijo que se queda con un modelo al subir los de ajustes propios va con los sueltos', () => {
    const lista = hasta(40, [m('x/a'), m('x/b'), m('y/a'), m('y/b'), m('z/a'), m('z/b')]);
    const view = filterModelPicker(modelPickerLayout(lista, new Set(['x/a'])), '', NADA);
    expect(etiquetas(view)).toEqual([
      'Con ajustes propios · 1',
      'y/ · 2',
      'z/ · 2',
      'Prefijos con un solo modelo · 1',
      'Sin prefijo · 34',
    ]);
    expect(nombres(grupo(view, 'Prefijos con un solo modelo · 1'))).toEqual(['x/b']);
  });

  it('con ajustes propios y sin prefijos que agrupar: los suyos y «Los demás»', () => {
    const view = filterModelPicker(
      modelPickerLayout(hasta(40, []), new Set(['relleno-7'])),
      '',
      NADA,
    );
    expect(etiquetas(view)).toEqual(['Con ajustes propios · 1', 'Los demás · 39']);
  });
});

describe('selector de modelo: buscador', () => {
  it('busca por palabras, todas obligatorias, sin mayusculas ni tildes, en el nombre entero y en el visible', () => {
    const lista = hasta(40, [
      m(ATERON),
      m('google/gemma-4-31b'),
      m('x/modelo-es', 'Modelo Español'),
      // el visible viene recortado: el final solo esta en el entero
      m('p/nombre-larguisimo-final', 'p/nombre-larg…'),
      m('ds-cuatro', 'DeepSeek V4 Pro'),
    ]);
    const layout = modelPickerLayout(lista);
    const ver = (query: string): string[] => todos(filterModelPicker(layout, query, NADA));
    expect(ver('  Gemma   DARK ')).toEqual([ATERON]);
    expect(ver('gemma')).toEqual([ATERON, 'google/gemma-4-31b']);
    expect(ver('gemma light')).toEqual([]);
    expect(ver('espanol')).toEqual(['x/modelo-es']);
    expect(ver('final')).toEqual(['p/nombre-larguisimo-final']);
    expect(ver('v4 pro')).toEqual(['ds-cuatro']);
  });

  it('con el texto de la opcion encuentra tambien lo que la opcion enseña', () => {
    // el Laboratorio enseña quien ejecuta cada modelo, y eso tambien se busca
    const lista = hasta(40, [m('koboldcpp/Cydonia-24B'), m('google/gemma-4-31b')]);
    const quien = (model: Ficha): string =>
      `${model.apiModel} · ${model.apiModel.startsWith('koboldcpp/') ? 'horde-cydonia' : 'nanogpt'}`;
    expect(todos(filterModelPicker(modelPickerLayout(lista), 'horde-cydonia', NADA))).toEqual([]);
    expect(
      todos(filterModelPicker(modelPickerLayout(lista, undefined, quien), 'horde-cydonia', NADA)),
    ).toEqual(['koboldcpp/Cydonia-24B']);
  });

  it('el elegido no desaparece aunque no coincida, y no cuenta como coincidencia', () => {
    const lista = hasta(40, [
      m(FLASH),
      m('deepseek/deepseek-v4-pro'),
      m('google/gemma-4-31b'),
      m('google/gemma-3-27b'),
      m(ATERON),
    ]);
    const layout = modelPickerLayout(lista);
    const view = filterModelPicker(layout, 'gemma', (model) => model.apiModel === FLASH);
    expect(etiquetas(view)).toEqual([
      'deepseek/ · 1',
      'google/ · 2',
      'Prefijos con un solo modelo · 1',
    ]);
    expect(nombres(grupo(view, 'deepseek/ · 1'))).toEqual([FLASH]);
    expect(view.matches).toBe(3);
    expect(view.total).toBe(40);
    expect(view.keptOutside).toBe(true);
    // si el elegido coincide, no hay nada que avisar
    expect(
      filterModelPicker(layout, 'gemma', (model) => model.apiModel === ATERON).keptOutside,
    ).toBe(false);
  });

  it('al buscar, cada cabecera cuenta lo que se ve y los grupos vacios se quitan', () => {
    const lista = hasta(40, [
      m('anthropic/claude-a'),
      m('anthropic/claude-b'),
      m('deepseek/chat-a'),
      m('deepseek/chat-b'),
      m('deepseek/coder'),
    ]);
    const layout = modelPickerLayout(lista);
    expect(etiquetas(filterModelPicker(layout, '', NADA))).toEqual([
      'anthropic/ · 2',
      'deepseek/ · 3',
      'Sin prefijo · 35',
    ]);
    const view = filterModelPicker(layout, 'chat', NADA);
    expect(etiquetas(view)).toEqual(['deepseek/ · 2']);
    expect(view.matches).toBe(2);
    expect(view.total).toBe(40);
    expect(view.words).toBe(1);
    expect(view.query).toBe('chat');
  });

  it('el elegido se reconoce por el mismo campo que da el valor de la opcion', () => {
    // el Laboratorio da la id: el mismo nombre lo pueden servir dos conexiones,
    // y conservar las dos dejaba a la vista una opcion que no es la elegida
    const porNanogpt: Ficha = { id: 'nanogpt:x/m', apiModel: 'x/m', displayName: 'x/m' };
    const porHorde: Ficha = { id: 'horde:x/m', apiModel: 'x/m', displayName: 'x/m' };
    expect([porNanogpt, porHorde].filter(keepChosen<Ficha>('id', 'horde:x/m'))).toEqual([porHorde]);
    // Privado da el nombre que viaja
    expect(keepChosen<Ficha>('apiModel', 'x/m')(porNanogpt)).toBe(true);
    // ni la id vale como nombre ni al reves
    expect(keepChosen<Ficha>('id', 'x/m')(porNanogpt)).toBe(false);
    expect(keepChosen<Ficha>('apiModel', 'horde:x/m')(porHorde)).toBe(false);
    // «por defecto de la conexión» no conserva ninguno
    expect(keepChosen<Ficha>('apiModel', '')(porNanogpt)).toBe(false);

    const lista = hasta(40, [porNanogpt, porHorde, m('google/gemma-4-31b')]);
    const view = filterModelPicker(
      modelPickerLayout(lista),
      'gemma',
      keepChosen<Ficha>('id', 'horde:x/m'),
    );
    expect(view.groups.flatMap((group) => group.models).map((model) => model.id)).toEqual([
      'google/gemma-4-31b',
      'horde:x/m',
    ]);
    expect(view.matches).toBe(1);
    expect(view.keptOutside).toBe(true);
  });

  it('una busqueda de solo espacios no filtra', () => {
    const view = filterModelPicker(modelPickerLayout(hasta(40, [m(FLASH)])), '   ', NADA);
    expect(view.query).toBe('');
    expect(view.words).toBe(0);
    expect(view.matches).toBe(40);
    expect(todos(view)).toHaveLength(40);
    expect(describeModelSearch(view, 'de nanogpt en esta lista')).toBeNull();
  });

  it('no toca la lista que recibe', () => {
    const lista = Object.freeze(
      hasta(40, [m('z/b'), m('z/a'), m('y/b'), m('y/a')]).map((model) => Object.freeze(model)),
    );
    const antes = nombres(lista);
    expect(() =>
      filterModelPicker(modelPickerLayout(lista, new Set(['z/a'])), 'a', NADA),
    ).not.toThrow();
    expect(nombres(lista)).toEqual(antes);
  });
});

describe('selector de modelo: la linea de estado', () => {
  const layout = modelPickerLayout(
    hasta(40, [
      m('anthropic/claude-a'),
      m('anthropic/claude-b'),
      m('deepseek/chat-a'),
      m('deepseek/chat-b'),
      m('deepseek/chat-c'),
    ]),
  );
  const SCOPE = 'de nanogpt en esta lista';
  const PISTA =
    'Si es un modelo nuevo, actualiza su catálogo en Modelos con «Actualizar modelos»: aquí solo ' +
    'sale lo que ya está guardado.';
  const elegido = (apiModel: string) => (model: Ficha) => model.apiModel === apiModel;

  it('sin busqueda no dice nada', () => {
    expect(describeModelSearch(filterModelPicker(layout, '', NADA), SCOPE)).toBeNull();
  });

  it('cuenta lo que coincide, y avisa si el elegido sigue sin coincidir', () => {
    expect(describeModelSearch(filterModelPicker(layout, 'claude-a', NADA), SCOPE)).toBe(
      'Coincide 1 de 40.',
    );
    expect(describeModelSearch(filterModelPicker(layout, 'chat', NADA), SCOPE)).toBe(
      'Coinciden 3 de 40.',
    );
    expect(
      describeModelSearch(filterModelPicker(layout, 'chat', elegido('anthropic/claude-a')), SCOPE),
    ).toBe('Coinciden 3 de 40. El elegido sigue en la lista aunque no coincida.');
  });

  it('sin resultados cita lo buscado y dice donde se actualiza el catalogo', () => {
    expect(describeModelSearch(filterModelPicker(layout, 'xyz', NADA), SCOPE)).toBe(
      `Ningún modelo de nanogpt en esta lista lleva «xyz» en el nombre. ${PISTA}`,
    );
    // con su grafia y los espacios juntos
    expect(describeModelSearch(filterModelPicker(layout, '  Gemma   LIGHT ', NADA), SCOPE)).toBe(
      'Ningún modelo de nanogpt en esta lista lleva en el nombre todas estas palabras: ' +
        `«Gemma LIGHT». ${PISTA}`,
    );
    expect(
      describeModelSearch(filterModelPicker(layout, 'xyz', elegido('deepseek/chat-a')), SCOPE),
    ).toBe(
      'Ningún modelo de nanogpt en esta lista lleva «xyz» en el nombre. El elegido sigue en la ' +
        `lista aunque no coincida. ${PISTA}`,
    );
  });

  it('donde la lista no es el catalogo guardado no manda a actualizarlo', () => {
    // el Laboratorio: su lista la recortan las capacidades de la prueba
    expect(
      describeModelSearch(
        filterModelPicker(layout, 'xyz', NADA),
        'compatible con esta prueba',
        false,
      ),
    ).toBe('Ningún modelo compatible con esta prueba lleva «xyz» en el nombre.');
  });
});

describe('sugerencias ordenadas de Conversaciones', () => {
  it('ordena solo cuando son muchas, y sin tocar la entrada', () => {
    const pocas = ['qwen3-14b', 'Beta', 'alpha', 'qwen3-8b', 'model-v10'];
    expect(orderedModelNames(pocas)).toEqual(pocas);
    expect(orderedModelNames(pocas)).not.toBe(pocas);

    const muchas = [
      ...pocas,
      'model-v2',
      ...Array.from({ length: 34 }, (_, i) => `relleno-${33 - i}`),
    ];
    const copia = [...muchas];
    const ordenadas = orderedModelNames(muchas);
    expect(ordenadas.slice(0, 9)).toEqual([
      'alpha',
      'Beta',
      'model-v2',
      'model-v10',
      'qwen3-8b',
      'qwen3-14b',
      'relleno-0',
      'relleno-1',
      'relleno-2',
    ]);
    expect(muchas).toEqual(copia);
  });
});
