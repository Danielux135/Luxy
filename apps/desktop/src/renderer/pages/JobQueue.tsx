import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type JSX } from 'react';
import type { StudioJob } from '@luxy/shared';
import { Icon } from '../ui/Icon.js';
import { motionPreference } from '../motion-preference.js';
import { Tag } from '../ui/primitives.js';
import { jobTitle } from './desk-priority.js';
import { filteredQueue, queueIndex, QUEUE_STAGES, type QueueStage } from './job-queue.js';
import './operations.css';

export function JobQueue({ jobs, selected, inspect, loading, failed, includeSessions, changeSessions, select, back, badge, children }: {
  jobs: readonly StudioJob[]; selected: string | null; inspect: boolean; loading: boolean; failed: boolean;
  includeSessions: boolean; changeSessions: (value: boolean) => void;
  select: (job: StudioJob) => void; back: () => void; badge: (job: StudioJob) => JSX.Element; children: ReactNode;
}): JSX.Element {
  const [stage, setStage] = useState<QueueStage | 'all'>('all');
  const [query, setQuery] = useState('');
  const rows = useMemo(() => queueIndex(jobs), [jobs]);
  const visible = useMemo(() => filteredQueue(rows, stage, query), [rows, stage, query]);
  const counts = useMemo(() => {
    const result = {active:0,review:0,closed:0};
    for(const row of rows) result[row.stage]++;
    return result;
  }, [rows]);
  const next = visible.find((row) => row.stage === 'review') ?? visible.find((row) => row.stage === 'active') ?? visible[0];
  const search = useRef<HTMLInputElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const motionTarget = useRef<string | null>(null);
  function choose(job: StudioJob, button: HTMLButtonElement, pointer: boolean): void {
    origin.current = button;
    motionTarget.current = pointer ? job.id : null;
    select(job);
  }
  useLayoutEffect(() => {
    if (!selected || !inspect || motionTarget.current !== selected) return;
    motionTarget.current = null;
    if (motionPreference() !== 'full') return;
    const node = surface.current;
    if (!node) return;
    const incoming = node.animate([{ opacity: .7, transform: 'translateX(5px)' }, { opacity: 1, transform: 'none' }],
      { duration: 180, easing: getComputedStyle(node).getPropertyValue('--flow-ease').trim() || 'ease-out' });
    return () => incoming.cancel();
  }, [selected, inspect]);
  const unknown = !rows.length && (loading || failed);
  return <section className="job-queue" data-inspect={inspect}>
    <nav className="job-stages" aria-label="Filtrar cola por fase">
      {QUEUE_STAGES.map((item) => <button type="button" key={item.id} data-stage={item.id} aria-pressed={stage === item.id}
        onClick={() => { back(); setStage(stage === item.id ? 'all' : item.id); }}>
        <span className="job-stage__signal" aria-hidden="true"/><span>{item.title}</span>
        <strong>{unknown ? '—' : counts[item.id]}</strong>
      </button>)}
    </nav>
    <div className="job-split">
      <section className="job-index" aria-label="Historial de trabajos">
        <header><h2>{stage === 'all' ? 'Toda la cola' : QUEUE_STAGES.find((item) => item.id === stage)?.title}</h2>
          {stage !== 'all' && <button className="btn btn--quiet" type="button" onClick={() => { back(); setStage('all'); }}>Ver todas</button>}</header>
        <label className="job-search"><Icon name="search" size={16}/><input type="search" ref={search} autoComplete="off"
          aria-label="Buscar trabajos" placeholder="Tarea, proyecto o identificador" value={query} onChange={(e) => { back(); setQuery(e.target.value); }}/></label>
        <label className="job-include"><input type="checkbox" checked={includeSessions} onChange={(e) => { back(); changeSessions(e.currentTarget.checked); }}/> Incluir conversaciones y evaluaciones</label>
        {visible.length === 0 ? <p role="status" className="op-empty">{unknown ? loading ? 'Cargando trabajos…' : 'No se pudo leer la cola.'
          : rows.length === 0 ? 'Aún no hay tareas en el historial cargado.' : 'Ningún trabajo coincide con este filtro.'}</p> :
          <ul className="job-index__rows">{visible.map(({job,stage:lane}) => <li key={job.id}>
            <button type="button" className="studio-job" aria-pressed={selected === job.id} data-stage={lane}
              onClick={(event) => choose(job, event.currentTarget, event.detail > 0)}>
              <span className="job-row-head"><small>{job.shortId}</small>{badge(job)}</span>
              <strong>{jobTitle(job.prompt,job.shortId)}</strong>
              <span className="job-row-meta">{job.projectAlias} · {job.model || job.provider}
                {' · '}{new Date(job.createdAt).toLocaleDateString('es-ES')}</span>
            </button>
          </li>)}</ul>}
      </section>
      <div ref={surface} className="job-inspector">
        {inspect && <button className="btn job-back" type="button" onClick={() => {
          back(); requestAnimationFrame(() => (origin.current?.isConnected ? origin.current : search.current)?.focus());
        }}><Icon name="back" size={15}/> Volver a la cola</button>}
        {!inspect && next && <section className="job-preview">
          <Tag>{next.stage === 'review' ? 'Pendiente de decisión' : next.stage === 'active' ? 'En curso' : 'Último trabajo'}</Tag>
          <h2>{jobTitle(next.job.prompt,next.job.shortId)}</h2>
          <p>{next.job.projectAlias} · {next.job.model || next.job.provider}</p>
          <button className="btn btn--primary" type="button" onClick={(e) => choose(next.job,e.currentTarget,e.detail > 0)}>Inspeccionar trabajo</button>
        </section>}
        {inspect && children}
      </div>
    </div>
  </section>;
}
