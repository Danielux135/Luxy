import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { normalizedSearchText } from '../conversation.js';
import { Icon } from '../ui/Icon.js';

export interface ConnectionEntry {
  key: string; name: string; type: string; host: string; enabled: boolean; configured: boolean;
}

export function ConnectionDirectory({ entries, selected, select, add, canAdd, editing }: {
  entries: ConnectionEntry[]; selected: string | null; select: (key: string) => void; add: () => void; canAdd: boolean;
  editing: boolean;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const needle = normalizedSearchText(query);
  const matches = entries.filter((entry) => normalizedSearchText([entry.name, entry.host, entry.type].join(' ')).includes(needle));
  return <section className="connection-directory" aria-label="Directorio de conexiones">
    <header><div><h2>Fuentes de modelos</h2><p>Elige una fuente para revisar su configuración y abrir su catálogo.</p></div>
      <button type="button" className="btn btn--primary" onClick={add} disabled={!canAdd}><Icon name="plus" size={16}/>Añadir proveedor</button></header>
    {entries.length > 1 && <label className="source-search">Buscar fuente<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre, servidor o tipo"/></label>}
    {matches.length > 0 ? <div className="connection-list">{matches.map((entry) => <button type="button" key={entry.key} disabled={editing} aria-pressed={!editing && selected === entry.key} onClick={() => select(entry.key)}>
      <Icon name="connections"/><span><strong>{entry.name}</strong><small>{entry.type} · {entry.host}</small></span>
      <span className="endpoint-state" data-ready={entry.enabled && entry.configured}>{!entry.enabled ? 'Desactivada' : entry.configured ? 'Con clave' : 'Falta la clave'}</span>
    </button>)}</div> : <p role="status">{entries.length ? 'Ninguna fuente coincide con la búsqueda.' : 'Aún no hay fuentes configuradas.'}</p>}
  </section>;
}

/** una fuente visitada conserva sus ajustes a medio escribir mientras se inspecciona otra */
export function ConnectionInspector({ active, children }: { active: boolean; children: ReactNode }): JSX.Element | null {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  return active || visited ? <div className="source-inspector" hidden={!active}>{children}</div> : null;
}
