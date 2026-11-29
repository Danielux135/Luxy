// selector de modelo de un catalogo: buscador sobre un <select> nativo con
// cabeceras (F38). La logica vive en `model-picker.ts`, con pruebas; aqui solo
// se pinta.
//
// Nativo a proposito: el teclado y el desplegable del <select> aguantan 700
// opciones sin dependencias, y un combobox propio obligaria a rehacer el ARIA
// y el desplegable. Con varias opciones hay búsqueda; las listas largas añaden grupos.
import { Fragment, memo, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react';
import {
  type PickableModel,
  describeModelSearch,
  filterModelPicker,
  keepChosen,
  modelPickerLayout,
} from '../model-picker.js';

const NO_PINS: ReadonlySet<string> = new Set();

type PickerOption = PickableModel & { id: string };

interface ModelPickerProps<T extends PickerOption> {
  /** la lista ENTERA, sin filtrar, con identidad estable entre renders */
  models: readonly T[];
  value: string;
  /** que campo es el valor de cada opcion: `apiModel` en Privado, `id` en el Laboratorio */
  valueField: 'apiModel' | 'id';
  /** estable entre renders (`useCallback`): el componente va con `memo` */
  onChange: (value: string) => void;
  /**
   * lo que enseña cada opcion, y tambien lo que se busca: lo que se ve tiene
   * que poder encontrarse. Era una prop aparte, y Privado no la pasaba: «ve
   * imágenes» estaba en la opcion y buscarlo mandaba a actualizar el catalogo.
   * Estable entre renders: rehace el orden y los grupos
   */
  optionLabel: (model: T) => string;
  /** primera opcion, fuera de todo grupo, con value ""; null = no hay */
  emptyOption: string | null;
  /** etiqueta de la selección que se conserva fuera de los modelos buscables */
  retainedLabel?: string | null;
  /** apiModels con ajustes propios; memoizado por quien lo pasa */
  pinned?: ReadonlySet<string>;
  /** completa «Ningún modelo {scope} lleva…» */
  scope: string;
  /** impone la lista larga o la corta; sin ella, lo decide `models.length` */
  long?: boolean;
  /** si al no encontrar nada se manda a actualizar el catalogo guardado */
  catalogHint?: boolean;
  /**
   * el nombre del <select> para un lector de pantalla con la lista larga: el
   * <label> de `Field` no esta asociado a nada, y con dos controles bajo el
   * mismo rotulo el select se quedaba sin nombre
   */
  label?: string;
  disabled?: boolean;
}

function ModelPickerSelect<T extends PickerOption>({
  models,
  value,
  valueField,
  onChange,
  optionLabel,
  emptyOption,
  retainedLabel = null,
  pinned = NO_PINS,
  scope,
  long,
  catalogHint = true,
  label = 'Modelo',
  disabled = false,
}: ModelPickerProps<T>): JSX.Element {
  // local y no del compositor: perderlo al cambiar de pestaña no hace daño, y
  // quien lo monta lo vacia al cambiar de proveedor con `key`
  const [query, setQuery] = useState('');
  const selectRef = useRef<HTMLSelectElement>(null);
  // el orden y los grupos no dependen de lo que se busca: una vez por lista
  const layout = useMemo(
    () => modelPickerLayout(models, pinned, optionLabel, long),
    [models, pinned, optionLabel, long],
  );
  // el elegido nunca se cae de la lista: el valor del <select> tiene que tener
  // su <option>, y buscar no cambia lo elegido. Sin ella, React marca la
  // primera opcion visible y la pantalla enseña un modelo que no es el elegido
  const view = useMemo(
    () =>
      filterModelPicker(
        layout,
        query,
        keepChosen(valueField, value),
        models.length > 1 || layout.long,
      ),
    [layout, query, value, valueField, models.length],
  );
  const status = describeModelSearch(view, scope, catalogHint);

  // Intro o ↓ en el buscador abren la lista: sin esto hacian falta el tabulador
  // y luego Alt+↓. Si el navegador no deja abrirla, el foco ya esta en el select
  const openList = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    const select = selectRef.current;
    if (select === null || select.disabled) return;
    event.preventDefault();
    select.focus();
    try {
      select.showPicker();
    } catch {
      // sin gesto de usuario o sin soporte: queda el foco, y las flechas valen
    }
  };

  const option = (model: T): JSX.Element => (
    <option key={model.id} value={model[valueField]}>
      {optionLabel(model)}
    </option>
  );
  const select = (
    <select
      ref={selectRef}
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
    >
      {emptyOption !== null && <option value="">{emptyOption}</option>}
      {retainedLabel !== null && <option value={value}>{retainedLabel}</option>}
      {view.groups.map((group) =>
        group.label === null ? (
          <Fragment key={group.key}>{group.models.map(option)}</Fragment>
        ) : (
          <optgroup key={group.key} label={group.label}>
            {group.models.map(option)}
          </optgroup>
        ),
      )}
    </select>
  );
  // sin opciones que filtrar basta el selector nativo
  if (!view.long) return select;
  return (
    <div className="model-picker">
      <input
        type="search"
        aria-label={`Buscar ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
        placeholder={`Buscar entre ${view.total} modelos…`}
        value={query}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={openList}
      />
      {select}
      {/* siempre montada con la lista larga: una region viva que aparece a la
          vez que su texto suele perderse el primer aviso del lector. Debajo
          del select y no encima: entre los dos lo bajaba una o tres lineas
          con cada tecla, y el clic caia en otro sitio */}
      <p className="field__hint" role="status">
        {status ?? ''}
      </p>
    </div>
  );
}

/** con `memo`: Privado se repinta con cada tecla del mensaje y esto pinta ~650 opciones */
export const ModelPicker = memo(ModelPickerSelect) as typeof ModelPickerSelect;
