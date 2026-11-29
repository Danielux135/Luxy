import { useState, type JSX } from 'react';
import {
  catalogOriginKey,
  catalogOriginsOf,
  refreshModelCatalog,
  type CatalogOrigin,
} from '../useCatalog.js';
import { useModelCatalog } from '../provider-catalog.js';

/** la key del origen aísla el aviso si se cambia de selección durante la consulta */
export function CatalogRefresh({
  origin,
  local = true,
}: {
  origin: CatalogOrigin;
  local?: boolean;
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const refresh = async (): Promise<void> => {
    setBusy(true);
    setMessage('');
    const result = await refreshModelCatalog(origin);
    setBusy(false);
    setFailed(!result.ok);
    setMessage(
      result.ok
        ? `${origin.displayName} declara ${result.value.models.length} modelos · ${new Date(result.value.fetchedAt).toLocaleString('es-ES')}`
        : [result.error, result.hint].filter(Boolean).join(' '),
    );
  };
  return (
    <div>
      <button
        type="button"
        className="btn btn--quiet"
        disabled={busy}
        onClick={() => void refresh()}
      >
        {busy ? 'Actualizando…' : local ? 'Actualizar modelos' : 'Actualizar catálogo local'}
      </button>
      <span className="field__hint" role={failed ? 'alert' : 'status'}>
        {message}
      </span>
    </div>
  );
}

/** la sonda y el laboratorio comparan varios orígenes; se elige cuál consultar */
export function CatalogOriginRefresh(): JSX.Element | null {
  const { summary } = useModelCatalog();
  const origins = catalogOriginsOf(summary.config);
  const [key, setKey] = useState('');
  const origin = origins.find((item) => catalogOriginKey(item) === key) ?? origins[0];
  if (!origin) return null;
  return (
    <div className="field">
      <label>
        Catálogo de este equipo
        <select value={catalogOriginKey(origin)} onChange={(event) => setKey(event.target.value)}>
          {origins.map((item) => (
            <option key={catalogOriginKey(item)} value={catalogOriginKey(item)}>
              {item.displayName} · {item.source === 'http' ? 'proveedor HTTP' : 'conexión'}
            </option>
          ))}
        </select>
      </label>
      <CatalogRefresh key={catalogOriginKey(origin)} origin={origin} />
    </div>
  );
}
