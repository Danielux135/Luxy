import { useMemo, useRef, useState, type JSX } from 'react';
import type { CatalogSnapshot, ResolvedModel } from '@luxy/shared';
import { describeModelEvidence, type ModelEvidence } from '../model-evidence.js';
import { Icon } from '../ui/Icon.js';
import { ModelComparison } from './ModelComparison.js';
import { ModelAtlas } from './ModelAtlas.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import type { AtlasSpeeds } from './model-atlas.js';
import type { CatalogOrigin } from '../useCatalog.js';
import { CATALOG_FACETS, DIRECTORY_PAGE_SIZE, catalogDirectory, directoryMatches, directoryPage, directorySelection, modelAvailability, type DirectoryRow } from './catalog-directory.js';
import './catalog-directory.css';

type Evidence = { evidence: Map<string, ModelEvidence>; speeds: AtlasSpeeds; loading: boolean; error: string | null };
type Detail = {
  origin: string;
  readAt: string | null;
  evidence: Evidence;
  reasoningLabel: (row: NonNullable<DirectoryRow['served']>) => string | null;
};
const facets = Object.entries(CATALOG_FACETS) as [keyof typeof CATALOG_FACETS, string][];

function ModelSheet({ row, origin, readAt, evidence, reasoningLabel, selected }: { row: DirectoryRow; selected: boolean } & Detail): JSX.Element {
  const { served, resolved } = row;
  const definition = resolved?.definition;
  const observations = evidence.evidence.get(row.apiModel);
  const reasoning = served ? reasoningLabel(served) : null;
  const flags = (served?.declaredCapabilities ?? []).filter((flag) => flag !== 'reasoning' || !reasoning);
  const aliases = definition?.telegramAliases ?? [];
  const numbers = (value?: number): string => value === undefined ? 'Sin dato' : value.toLocaleString('es-ES') + ' tokens';
  return <div className="catalog-sheet">
    <div className="butterfly-heading"><h3>{definition?.displayName ?? row.apiModel}</h3>
      {selected && <ButterflyPerch place="panel" scene={row.apiModel}/>}</div>
    {definition && definition.displayName !== row.apiModel && <code className="catalog-sheet__id">{row.apiModel}</code>}
    <section>
      <h4>Declaración del origen</h4>
      <p className="catalog-source">{origin} · {served ? readAt ?? 'Fecha sin comprobar' : 'Sin declaración guardada'}</p>
      {served && <>
        <dl className="catalog-limits"><div><dt>Contexto</dt><dd>{numbers(served.declaredContext)}</dd></div>
          <div><dt>Salida máxima</dt><dd>{numbers(served.declaredOutputCap)}</dd></div></dl>
        <div className="catalog-flags">
          {reasoning && <span>{reasoning}</span>}
          {flags.map((flag) => <span key={flag}>{flag}</span>)}
          {!reasoning && !flags.length && <p>El catálogo guardado no detalla capacidades.</p>}
        </div>
      </>}
    </section>
    <section>
      <h4>En este equipo</h4>
      <p><strong>{modelAvailability(row)}</strong>{resolved?.unavailableReason && ' · ' + resolved.unavailableReason}</p>
      {definition && <>
        <p>{definition.family} · {definition.category}{definition.defaultForFamily && ' · Predeterminado de la familia'}
          {definition.agentic && ' · Herramientas de Luxy'}</p>
        <p>{aliases.length ? aliases.map((alias) => '/' + alias).join('  ') : 'Sin comando de Telegram'}</p>
      </>}
    </section>
    <section><h4>Ejecuciones por identificador</h4>
      <p>{evidence.loading ? 'Leyendo el historial de Studio…' : evidence.error ? 'Historial sin consultar.'
        : observations ? describeModelEvidence(observations) : 'Sin ejecuciones atribuibles en la muestra.'}</p>
    </section>
  </div>;
}

export function CatalogDirectory({ resolved, snapshot, origin: catalogOrigin, readAt, evidence, reasoningLabel, providers }: {
  resolved: ResolvedModel[]; snapshot: CatalogSnapshot | null;
  providers: readonly string[]; origin: CatalogOrigin;
} & Omit<Detail, 'origin'>): JSX.Element {
  const origin = catalogOrigin.displayName;
  const [query, setQuery] = useState('');
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [family, setFamily] = useState('');
  const [facet, setFacet] = useState<keyof typeof CATALOG_FACETS>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [referenceId, setReference] = useState<string | null>(null);
  const [requestedPage, setPage] = useState(0);
  const lookup = useRef<HTMLInputElement>(null);
  const detail = useRef<HTMLElement>(null);
  const rows = useMemo(() => catalogDirectory(snapshot?.models ?? [], resolved,
    providers.flatMap(provider => [...(evidence.speeds.get(provider)?.keys() ?? [])])), [snapshot, resolved, providers, evidence.speeds]);
  const families = useMemo(() => [...new Set(rows.map((row) => row.family))].sort(), [rows]);
  const activeFamily = families.includes(family) ? family : '';
  const matches = useMemo(() => directoryMatches(rows, query, activeFamily, facet), [rows, query, activeFamily, facet]);
  const page = directoryPage(matches, requestedPage);
  const current = directorySelection(rows, matches, selected);
  const outside = current && !matches.includes(current);
  const reference = rows.find((row) => row.apiModel === referenceId);
  const clear = (): void => { setQuery(''); setFamily(''); setFacet('all'); setPage(0); lookup.current?.focus(); };
  if (!rows.length) return <p className="catalog-empty" role="status">{evidence.loading ? 'Leyendo los modelos medidos en Laboratorio…' : 'No hay modelos para explorar en las fuentes disponibles de este origen.'}</p>;

  return <section className="catalog-directory" aria-label="Directorio de modelos">
    <div className="catalog-controls">
      <label className="catalog-search"><span>Buscar modelo</span><div><Icon name="search" size={16}/>
        <input type="search" ref={lookup} placeholder="Nombre, identificador o comando" value={query}
          onChange={(event) => { setQuery(event.currentTarget.value); setPage(0); }}/></div></label>
      <label>Familia<select value={activeFamily} onChange={(event) => { setFamily(event.currentTarget.value); setPage(0); }}>
        <option value="">Todas las familias</option>{families.map((name) => <option key={name} value={name}>{name}</option>)}
      </select></label>
      <label>Filtro<select value={facet} onChange={(event) => {
        const choice = facets.find(([id]) => id === event.currentTarget.value);
        if (choice) { setFacet(choice[0]); setPage(0); }
      }}>{facets.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <button className="btn btn--quiet" type="button" aria-expanded={atlasOpen} onClick={() => setAtlasOpen(!atlasOpen)}>
      <Icon name="models" size={16}/>{atlasOpen ? 'Cerrar atlas 3D' : 'Abrir atlas de modelos 3D'}
    </button>
    {atlasOpen && <ModelAtlas rows={rows} matches={matches} pageRows={page.rows} selected={selected} select={id => {
      const at = matches.findIndex(row => row.apiModel === id);
      if (at >= 0) { setSelected(id); setPage(Math.floor(at / DIRECTORY_PAGE_SIZE)); }
    }} origin={catalogOrigin} fetchedAt={snapshot?.fetchedAt} providers={providers}
      speeds={evidence.speeds} loading={evidence.loading} error={evidence.error}/>}
    <div className="catalog-split">
      <section className="catalog-register" aria-label="Resultados">
        <header><h3>{reference ? 'Elige el segundo modelo' : 'Directorio'}</h3><span aria-live="polite">{matches.length} de {rows.length}</span></header>
        <ul>{page.rows.map((row) => <li key={row.apiModel}><button type="button"
          aria-pressed={current?.apiModel === row.apiModel} className="catalog-row"
          onClick={() => { setSelected(row.apiModel); detail.current?.focus(); }}>
          <span className="catalog-row__dot" data-usable={row.resolved?.usable === true} aria-hidden="true"/>
          <span><strong>{row.apiModel}</strong><small>{row.family} · {modelAvailability(row)}</small></span>
          <Icon name="chevron" size={14}/>
        </button></li>)}</ul>
        {!matches.length && <div className="catalog-empty"><p>Ningún modelo coincide con estos filtros.</p>
          <button type="button" className="btn" onClick={clear}>Quitar filtros</button></div>}
        {page.pages > 1 && <nav className="catalog-pager" aria-label="Páginas de modelos">
          <button type="button" className="btn btn--quiet" disabled={page.page === 0} onClick={() => setPage(page.page - 1)}>Anterior</button>
          <span>{page.page + 1} / {page.pages}</span>
          <button type="button" className="btn btn--quiet" disabled={page.page + 1 === page.pages} onClick={() => setPage(page.page + 1)}>Siguiente</button>
        </nav>}
      </section>
      <section className="catalog-inspector" tabIndex={-1} ref={detail} aria-label={current ? 'Ficha de ' + current.apiModel : 'Ficha del modelo'}>
        {current && <><div className="catalog-inspector__bar"><span>{outside ? 'Selección fuera del filtro' : 'Ficha del modelo'}</span>
          <button type="button" onClick={() => lookup.current?.focus()}>Volver a buscar</button></div>
          {reference && current.apiModel !== reference.apiModel
            ? <ModelComparison reference={reference} current={current} origin={catalogOrigin} date={readAt} close={() => setReference(null)}/>
            : <div className="desk-reveal" key={current.apiModel}>
              <div className="model-pair-action">{reference
                ? <><p role="status">{reference.apiModel} está fijado. Elige otro modelo del directorio.</p><button className="btn" onClick={() => setReference(null)}>Cancelar comparación</button></>
                : <button className="btn" disabled={rows.length < 2} onClick={() => {setReference(current.apiModel);lookup.current?.focus();}}>Comparar con otro modelo</button>}</div>
              <ModelSheet row={current} selected={!!selected && !atlasOpen} origin={origin} readAt={readAt} evidence={evidence} reasoningLabel={reasoningLabel}/>
            </div>}
        </>}
      </section>
    </div>
  </section>;
}
