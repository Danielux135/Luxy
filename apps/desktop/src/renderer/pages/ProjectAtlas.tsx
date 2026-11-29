import { useMemo, useState, type JSX } from 'react';
import { Icon } from '../ui/Icon.js';
import type { workbenchSpotlight } from './desk-priority.js';
import { OrbitMap } from './OrbitMap.js';
import { orbitProject, stepOrbit } from './orbit-layout.js';
import { ATLAS_LANES, atlasChart, atlasDay, atlasStation, type AtlasStation, type buildProjectAtlas } from './project-atlas.js';
import './project-atlas.css';

type Atlas = ReturnType<typeof buildProjectAtlas>;
type Project = Atlas['projects'][number];
type Focus = ReturnType<typeof workbenchSpotlight>;
type Lane = AtlasStation['kind'];
type Openers = { onHistory: (id?: string) => void; onJobs: (id?: string) => void };
type HistoryState = 'loading' | 'failed' | 'ready' | 'unconfigured';
const lanes = Object.keys(ATLAS_LANES) as Lane[];
const emptyMessage: Record<HistoryState, string> = {
  loading: 'Consultando la actividad de Studio…',
  failed: 'El historial de Studio no está disponible.',
  ready: 'La carta se dibujará con tu primera conversación o trabajo.',
  unconfigured: 'Configura el gateway en Ajustes para cargar tus proyectos.',
};
const today = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

function OrbitSession({ project, scoped, onReturn, focus, onFocus, onJobs, onHistory, notice }: {
  project: Project | null; scoped: boolean; onReturn: () => void; focus: Focus; onFocus: () => void; notice: string;
} & Openers): JSX.Element {
  const [stationId, setStationId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Lane | null>(null);
  const chart = useMemo(() => project ? atlasChart(project) : null, [project]);
  const ordered = useMemo(() => [...(chart?.stations ?? [])].sort((a, b) => a.column - b.column || lanes.indexOf(a.kind) - lanes.indexOf(b.kind)), [chart]);
  const selected = atlasStation(ordered, stationId);
  const available = ordered.filter((item) => filter === null || item.kind === filter);
  const records = selected?.entries ?? project?.entries.filter((item) => filter === null || item.kind === filter) ?? [];
  const head = selected?.entries[0] ?? (scoped ? project?.entries[0] : undefined);
  const open = (entry: Project['entries'][number]): void => entry.kind === 'thread' ? onHistory(entry.id) : onJobs(entry.id);
  const selectStation = (id: string | null): void => { setStationId(id); };
  const step = (delta: -1 | 1): string | null => {
    const next = stepOrbit(available, selected?.id ?? null, delta)?.id ?? null;
    setStationId(next);
    return next;
  };
  const reset = (): void => { setStationId(null); setFilter(null); };
  return <>
    <div className="orbit-scene">
      <div className="orbit-focus desk-feature__body" key={selected?.id ?? 'focus'}>
        <span className="orbit-mark">{head
          ? <><i data-lane={head.kind}/>{ATLAS_LANES[head.kind].singular} en la carta</>
          : <><i/>{focus.label}</>}</span>
        <h1>{head?.title ?? focus.title}</h1>
        <p>{head ? (selected?.range ?? atlasDay(head.day, true)) + ' · ' + project?.alias : focus.detail}</p>
        <div className="orbit-focus__actions">
          <button type="button" className="orbit-primary" onClick={() => head ? open(head) : onFocus()}>
            {head ? (head.kind === 'thread' ? 'Abrir conversación' : head.kind === 'review' ? 'Revisar cambios' : 'Abrir trabajo') : focus.button}
            <Icon name="chevron" size={16}/>
          </button>
          {(selected || scoped) && <button type="button" className="orbit-subtle" onClick={() => { reset(); onReturn(); }}>Volver a la prioridad</button>}
        </div>
      </div>
      <div className="orbit-instrument">
        <OrbitMap stations={available} columns={chart?.columns ?? 0} selected={selected} project={project?.alias ?? null}
          onSelect={selectStation} onStep={step}/>
        <div className="orbit-trajectory">
          <button type="button" className="orbit-step" disabled={!available.length} aria-label="Estación anterior" onClick={() => step(-1)}><Icon name="back" size={17}/></button>
          <span aria-live="polite">{selected ? selected.range : chart ? chart.first === chart.last
            ? atlasDay(chart.first, true) : atlasDay(chart.first, true) + ' – ' + atlasDay(chart.last, true) : 'Sin estaciones'}</span>
          <button type="button" className="orbit-step" disabled={!available.length} aria-label="Estación siguiente" onClick={() => step(1)}><Icon name="back" size={17}/></button>
        </div>
      </div>
    </div>
    <div className="orbit-register">
      <div className="orbit-register__head">
        <div><h2>{selected ? ATLAS_LANES[selected.kind].label : 'Actividad del proyecto'}</h2>
          <p>{selected ? selected.range : project ? 'Cada punto de la carta reúne registros por fecha y tipo.' : notice}</p>
        </div>
        {project && <div className="orbit-legend" aria-label="Tipos de actividad">
          {lanes.map((kind) => <button type="button" key={kind} data-lane={kind} aria-pressed={filter === kind}
            disabled={!project.entries.some((entry) => entry.kind === kind)} onClick={() => { setStationId(null); setFilter(filter === kind ? null : kind); }}>
            <i aria-hidden="true"/>{ATLAS_LANES[kind].label}</button>)}
          {(selected || filter) && <button type="button" className="orbit-reset" onClick={reset}>Ver todo</button>}
        </div>}
      </div>
      {project && <ul className="atlas-index__list orbit-entries" aria-label="Registros del proyecto">
        {records.map((entry) => <li key={entry.kind + entry.id}><button type="button" className="atlas-entry orbit-entry" data-lane={entry.kind}
          aria-label={[ATLAS_LANES[entry.kind].singular, entry.title, entry.detail, atlasDay(entry.day, true)].join(', ')} onClick={() => open(entry)}>
          <span className="orbit-entry__kind"><Icon name={ATLAS_LANES[entry.kind].icon} size={15}/><span>{ATLAS_LANES[entry.kind].singular}</span></span>
          <strong>{entry.title}</strong><small>{entry.detail}</small><time>{atlasDay(entry.day)}</time><Icon name="chevron" size={13}/>
        </button></li>)}
      </ul>}
    </div>
  </>;
}

export function ProjectAtlas({ atlas, state, limitReached, onHistory, onJobs, onProjects, focus, onFocus }: {
  atlas: Atlas; state: HistoryState; limitReached: number | null; onProjects: () => void; focus: Focus; onFocus: () => void;
} & Openers): JSX.Element {
  const [alias, setAlias] = useState<string | null>(null);
  const project = orbitProject(atlas.projects, alias, focus.destination);
  const notice = atlas.unreadable ? 'No se han podido situar los registros incompletos.' : emptyMessage[state];
  return <section className="project-atlas orbit" aria-label="Carta de actividad">
    <header className="orbit-mast">
      <div className="orbit-mast__name"><svg aria-hidden="true" viewBox="0 0 28 28" width="25" height="25"><circle cx="14" cy="14" r="6" fill="currentColor"/><ellipse cx="14" cy="14" rx="13" ry="5" transform="rotate(-32 14 14)" fill="none" stroke="currentColor" strokeWidth="1.4"/></svg>
        <span>Carta de actividad</span></div>
      <time>{today.format(new Date())}</time>
      {atlas.projects.length > 1 && <label className="orbit-project"><span>Proyecto</span>
        <select value={project?.alias ?? ''} onChange={(event) => setAlias(event.currentTarget.value)}>
          {atlas.projects.map((item) => <option key={item.alias} value={item.alias}>{item.alias}</option>)}
        </select></label>}
    </header>
    <OrbitSession key={project?.alias ?? ''} project={project} scoped={alias !== null && project?.alias === alias}
      onReturn={() => setAlias(null)} focus={focus} onFocus={onFocus} onJobs={onJobs} onHistory={onHistory} notice={notice}/>
    {(limitReached !== null || atlas.unreadable > 0) && <div className="orbit-coverage">
      {limitReached !== null && <p>Vista parcial de los {limitReached} registros más recientes de Studio.</p>}
      {atlas.unreadable > 0 && <p>Registros de conversación con datos incompletos: {atlas.unreadable}.</p>}
    </div>}
    <nav className="orbit-links" aria-label="Accesos de Inicio">
      <button type="button" onClick={() => onHistory()}><Icon name="chat" size={16}/>Conversaciones</button>
      <button type="button" onClick={() => onJobs()}><Icon name="tasks" size={16}/>Ver trabajos</button>
      <button type="button" onClick={onProjects}><Icon name="folder" size={16}/>Proyectos</button>
    </nav>
  </section>;
}
