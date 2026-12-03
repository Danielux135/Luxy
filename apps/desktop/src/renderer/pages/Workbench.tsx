import { useEffect, useMemo, useState, type JSX } from 'react';
import type { AgentStatus, StudioJob } from '@luxy/shared';
import { callBridge } from '../bridge-call.js';
import { STUDIO_LIBRARY_LIMIT, groupConversations } from '../conversation.js';
import { Icon } from '../ui/Icon.js';
import { useButterflyJobs } from '../butterfly/use-butterfly-jobs.js';
import { Notice } from '../ui/primitives.js';
import type { PendingJob } from '../useAgent.js';
import { latestActiveThread, workbenchSpotlight } from './desk-priority.js';
import { buildProjectAtlas } from './project-atlas.js';
import { ProjectAtlas } from './ProjectAtlas.js';
import { deskOperations, threadTimeline, type DeskOperation } from './daily-desk.js';
import { DeskQueue, DeskThreads } from './DailyDesk.js';
import { DeskRelief } from './DeskRelief.js';
import { reliefArchive } from './relief-desk.js';
import './workbench.css';
import './daily-desk.css';

type Source = { jobs: StudioJob[]; state: 'ready' | 'failed' | 'loading'; error: string | null };
const loading: Source = { jobs: [], state: 'loading', error: null };
const empty: Source = { jobs: [], state: 'ready', error: null };

export function Workbench({ configured, agent, pending, onHistory, onJobs, onProjects, onNewConversation, onNewJob }: {
  configured: boolean; agent: AgentStatus | null; pending: PendingJob[];
  onHistory: (id?: string, turnId?: string) => void; onJobs: (id?: string) => void; onProjects: () => void;
  onNewConversation: () => void; onNewJob: () => void;
}): JSX.Element {
  const [history, setHistory] = useState<Source>(loading);
  useButterflyJobs(history.jobs);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const activeId = agent?.activeJob?.shortId ?? null;
  useEffect(() => {
    if (!configured) return;
    let request = 0;
    // el historial se relee al volver al equipo o al terminar un trabajo, sin sondeo en segundo plano.
    const refresh = (): void => {
      const current = ++request;
      void callBridge(() => window.luxy.listStudioJobs({ limit: STUDIO_LIBRARY_LIMIT })).then((result) => {
        if (current !== request) return;
        setHistory(result.ok
          ? { jobs: result.value.jobs, state: 'ready', error: null }
          : { jobs: [], state: 'failed', error: [result.error, result.hint].filter(Boolean).join(' ') });
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { ++request; window.removeEventListener('focus', refresh); };
  }, [configured, activeId, pending]);
  const source = configured ? history : empty;
  const threads = useMemo(() => groupConversations(source.jobs), [source.jobs]);
  const thread = latestActiveThread(threads);
  const atlas = useMemo(() => atlasOpen ? buildProjectAtlas(source.jobs, threads, pending) : null, [atlasOpen, source.jobs, threads, pending]);
  const timeline = useMemo(() => threadTimeline(threads), [threads]);
  const active = agent?.activeJob ?? null;
  const operations = useMemo(() => deskOperations(source.jobs, pending, active), [source.jobs, pending, active]);
  const shelves = useMemo(() => reliefArchive(timeline, operations), [timeline, operations]);
  const unavailable = !configured ? 'Configura el gateway para consultar el historial.' : source.state === 'loading'
    ? 'Consultando el historial…' : source.state === 'failed' ? 'El historial no está disponible.' : null;
  const limitReached = source.jobs.length >= STUDIO_LIBRARY_LIMIT ? STUDIO_LIBRARY_LIMIT : null;
  const focus = workbenchSpotlight(source.jobs, pending, agent?.activeJob ?? null, thread, source.state);

  const openFocus = (): void => {
    const target = focus.destination;
    if (target.page === 'jobs') onJobs(target.id);
    else if (target.page === 'chat') onHistory(target.id);
    else document.getElementById('desk-approvals')?.focus();
  };

  const openOperation = (entry: Pick<DeskOperation, 'target'>): void => {
    if (entry.target.page === 'jobs') onJobs(entry.target.id);
    else document.getElementById('desk-approval-' + entry.target.id)?.focus();
  };
  return <div className="desk daily">
    <DeskRelief shelves={shelves} unavailable={unavailable} partial={limitReached !== null} onJobs={() => onJobs()}
      onNewConversation={onNewConversation} onNewJob={onNewJob} onOpen={({ target }) => {
        if (target.page === 'thread') onHistory(target.id, target.turnId);
        else openOperation({ target });
      }}/>
    {source.error && <Notice tone="fault">{source.error}</Notice>}
    <div className="daily-spread">
      <DeskThreads timeline={timeline} unavailable={unavailable} onHistory={onHistory}/>
      <div className="daily-work">
        <DeskQueue title="Por revisar" lane="review" entries={operations.reviews} unavailable={unavailable} onOpen={openOperation}/>
        <DeskQueue title="Tareas en curso" lane="ongoing" entries={operations.ongoing} unavailable={unavailable} onOpen={openOperation}/>
        <button type="button" className="daily-link" onClick={() => onJobs()}>Ver todos los trabajos <Icon name="chevron" size={13}/></button>
      </div>
    </div>
    {limitReached && <p className="daily-coverage">Actividad parcial de los {limitReached} registros más recientes de Studio.</p>}
    <details className="daily-atlas orbit-equipment" onToggle={(event) => setAtlasOpen(event.currentTarget.open)}>
      <summary><Icon name="explore" size={17}/><span>Carta de proyectos</span></summary>
      {atlas && <ProjectAtlas atlas={atlas} state={configured ? source.state : 'unconfigured'} focus={focus} onFocus={openFocus}
        limitReached={limitReached} onHistory={onHistory} onJobs={onJobs} onProjects={onProjects}/>}
    </details>
  </div>;
}
