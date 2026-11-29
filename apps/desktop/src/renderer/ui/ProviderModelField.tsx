import { useMemo, useState, type JSX, type ReactNode } from 'react';
import { isLocalCliProvider } from '@luxy/shared';
import { modelSuggestionsFor } from '../../shared/model-selection.js';
import { loadCliAccounts, useCliAccounts } from '../cli-accounts.js';
import { modelOptionLabel, type useProviderCatalog } from '../provider-catalog.js';
import { catalogOriginKey } from '../useCatalog.js';
import { CatalogRefresh } from './CatalogRefresh.js';
import { ModelPicker } from './ModelPicker.js';
import { Field } from './primitives.js';

interface FieldProps {
  catalog: ReturnType<typeof useProviderCatalog>;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  local?: boolean;
  allowCustom?: boolean;
  showPins?: boolean;
  issue?: string | null;
  children?: ReactNode;
}

interface Option {
  id: string;
  apiModel: string;
  displayName: string;
  capabilities?: readonly string[];
}

const namedOption = (name: string): Option => ({ id: name, apiModel: name, displayName: name });

function ModelInput({
  options,
  catalog,
  value,
  onChange,
  label = 'Modelo',
  allowCustom = false,
  local = true,
  showPins = true,
  issue = null,
  children,
  optionsLoading = catalog.loading,
}: FieldProps & { options: readonly Option[]; optionsLoading?: boolean }): JSX.Element {
  const [manual, setManual] = useState(false);
  const retainedLabel = useMemo(() => {
    // una continuación puede conservar el nombre exacto sin convertirlo en un resultado de búsqueda
    if ((!allowCustom && !issue) || !value || options.some((option) => option.apiModel === value))
      return null;
    return `${value} · ${optionsLoading ? 'pendiente de comprobar' : 'fuera de la lista'}`;
  }, [options, allowCustom, value, issue, optionsLoading]);
  return (
    <Field label={label} error={issue}>
      {manual && allowCustom ? (
        <input
          type="text"
          aria-label={label}
          value={value}
          spellCheck={false}
          placeholder="Nombre exacto del modelo"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <ModelPicker
          models={options}
          retainedLabel={retainedLabel}
          value={value}
          valueField="apiModel"
          onChange={onChange}
          optionLabel={modelOptionLabel}
          emptyOption="Predeterminado del proveedor"
          {...(local && showPins ? { pinned: catalog.pins } : {})}
          label={label}
          scope={`de ${catalog.provider} en esta lista`}
          catalogHint={local && catalog.origin !== null}
        />
      )}
      {manual && retainedLabel && !optionsLoading && !issue && (
        <p className="field__hint">
          Este nombre está fuera de la lista. El proveedor puede rechazarlo.
        </p>
      )}
      {allowCustom && (
        <button type="button" className="btn btn--quiet" onClick={() => setManual(!manual)}>
          {manual ? 'Volver a la lista' : 'Escribir nombre exacto'}
        </button>
      )}
      {!local && (
        <p className="field__hint">
          Sugerencias de este equipo. La máquina seleccionada puede tener otros modelos.
        </p>
      )}
      {children}
    </Field>
  );
}

function CliModelField(props: FieldProps): JSX.Element {
  const { provider } = props.catalog;
  const accounts = useCliAccounts();
  const [requested, setRequested] = useState(false);
  const account = accounts.accounts?.find((entry) => entry.provider === provider);
  const catalog = account?.catalog ?? null;
  const options = useMemo(
    () => modelSuggestionsFor(provider, catalog).map(namedOption),
    [provider, catalog],
  );
  return (
    <ModelInput {...props} options={options} optionsLoading={accounts.loading} allowCustom>
      <button
        type="button"
        className="btn btn--quiet"
        disabled={accounts.loading}
        onClick={() => {
          setRequested(true);
          void loadCliAccounts(false);
        }}
      >
        {accounts.loading
          ? 'Consultando…'
          : props.local === false
            ? 'Actualizar catálogo local'
            : 'Actualizar modelos'}
      </button>
      {accounts.error && (
        <p className="field__error" role="alert">
          {accounts.error}
        </p>
      )}
      {requested && !accounts.loading && !accounts.error && (
        <p className="field__hint" role="status">
          {account && catalog?.models.length
            ? `El CLI local declara ${catalog.models.length} modelos · ${new Date(account.checkedAt).toLocaleString('es-ES')}`
            : 'El CLI local no ha devuelto una lista de modelos. Se muestran las sugerencias guardadas.'}
        </p>
      )}
      {props.children}
    </ModelInput>
  );
}

export function ProviderModelField(props: FieldProps): JSX.Element {
  const { provider, origin, models, loading } = props.catalog;
  if (origin === null && isLocalCliProvider(provider)) return <CliModelField {...props} />;
  return (
    <ModelInput
      {...props}
      options={models}
      allowCustom={props.allowCustom || (!loading && models.length === 0)}
    >
      {loading && (
        <p className="field__hint" role="status">
          Leyendo los modelos guardados…
        </p>
      )}
      {!loading && !models.length && provider && (
        <p className="field__hint">Sin modelos de chat en el catálogo de este equipo.</p>
      )}
      {origin && (
        <CatalogRefresh
          key={catalogOriginKey(origin)}
          origin={origin}
          local={props.local ?? true}
        />
      )}
      {props.children}
    </ModelInput>
  );
}
