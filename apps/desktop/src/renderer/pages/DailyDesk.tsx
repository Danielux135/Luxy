import { useMemo, useState, type CSSProperties, type JSX, type KeyboardEvent } from 'react';
import { Icon } from '../ui/Icon.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import { PromptSourceExample } from './PromptSourceExample.js';
import { atlasDay } from './project-atlas.js';
import { deskThreads, type DeskOperation, type threadTimeline } from './daily-desk.js';

const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'long' });
const month = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
const stamp = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
type Timeline = ReturnType<typeof threadTimeline>;

export function DeskMast({ onNewConversation, onNewJob }: { onNewConversation: () => void; onNewJob: () => void }): JSX.Element {
  const now = new Date();
  return <header className="daily-mast">
    <ButterflyPerch place="home"/>
    <div className="daily-edition" aria-label={now.toLocaleDateString('es-ES', { dateStyle: 'full' })}>
      <b>{String(now.getDate()).padStart(2, '0')}</b><span>{weekday.format(now)}<small>{month.format(now)}</small></span>
    </div>
    <h1>Mesa de trabajo</h1>
    <div className="daily-actions">
      <button type="button" className="btn btn--primary" onClick={onNewConversation}><Icon name="plus" size={16}/>Nueva conversación</button>
      <button type="button" className="btn" onClick={onNewJob}><Icon name="plus" size={16}/>Nueva tarea</button>
      <PromptSourceExample/>
    </div>
  </header>;
}

function selectWithKeys(event: KeyboardEvent<HTMLDivElement>): void {
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  let next: number;
  switch (event.key) {
    case 'ArrowLeft': next = (index + buttons.length - 1) % buttons.length; break;
    case 'ArrowRight': next = (index + 1) % buttons.length; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  buttons[next]?.focus();
  buttons[next]?.click();
}

function DateLine({ days, day, onChange }: { days: Timeline['days']; day: string | null; onChange: (day: string | null) => void }): JSX.Element {
  const index = days.findIndex((item) => item.day === day) + 1;
  const peak = Math.max(...days.map((item) => item.count), 1);
  const points = days.map((item, i) => ({
    x: 100 * (i + 1.5) / (days.length + 1),
    y: 33 - 26 * item.count / peak,
  }));
  const line = points.map((point) => point.x + ',' + point.y).join(' ');
  return <div className="daily-line" role="group" aria-label="Filtrar hilos por fecha" onKeyDown={selectWithKeys}
    style={{ '--stops': days.length + 1, '--stop': index } as CSSProperties}>
    <svg className="daily-trace" aria-hidden="true" viewBox="0 0 100 36" preserveAspectRatio="none">
      {points.length > 1 && <>
        <polygon points={points[0]!.x + ',36 ' + line + ' ' + points[points.length - 1]!.x + ',36'}/>
        <polyline points={line} vectorEffect="non-scaling-stroke"/>
      </>}
    </svg>
    <i className="daily-cursor" aria-hidden="true"/>
    <button type="button" aria-pressed={day === null} onClick={() => onChange(null)}><Icon name="list" size={16}/>Todas</button>
    {days.map((item, i) => <button type="button" key={item.day} aria-pressed={day === item.day}
      style={{ '--height': points[i]!.y + 'px' } as CSSProperties}
      title={atlasDay(item.day, true) + ' · ' + item.count + (item.count === 1 ? ' hilo' : ' hilos')}
      aria-label={atlasDay(item.day, true) + ', ' + item.count + (item.count === 1 ? ' hilo' : ' hilos')}
      onClick={() => onChange(item.day)}><i aria-hidden="true"/>{atlasDay(item.day)}</button>)}
  </div>;
}

export function DeskThreads({ timeline, unavailable, onHistory }: {
  timeline: Timeline; unavailable: string | null; onHistory: (id?: string, turnId?: string) => void;
}): JSX.Element {
  const [requested, setRequested] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { day, rows } = useMemo(() => deskThreads(timeline, requested), [timeline, requested]);
  const change = (value: string | null): void => { setRequested(value); setExpanded(false); };
  return <section className="daily-threads" aria-labelledby="daily-threads-title">
    <div className="daily-section-title"><h2 id="daily-threads-title">Continuar hilos</h2>
      <button type="button" className="daily-link" onClick={() => onHistory()}>Biblioteca <Icon name="chevron" size={13}/></button>
    </div>
    {timeline.days.length > 0 && <>
      <div className="daily-line-label">Hilos por fecha <span>{rows.length} {rows.length === 1 ? 'hilo' : 'hilos'} {day ? 'ese día' : 'en total'}</span></div>
      <DateLine days={timeline.days} day={day} onChange={change}/>
    </>}
    <div className="daily-thread-list" key={day ?? 'all'} aria-live="polite">
      {(expanded ? rows : rows.slice(0, 3)).map((entry) => <button type="button" className="daily-thread" key={entry.id}
        onClick={() => onHistory(entry.id, entry.turnId)}>
        <span className="daily-thread-meta"><span><Icon name="folder" size={13}/>{entry.project}</span>
          <span>{Number.isFinite(entry.at) ? stamp.format(entry.at) : 'Sin fecha'}</span></span>
        <strong>{entry.title}</strong><span className="daily-preview">{entry.preview}</span>
        <span className="daily-thread-arrow" aria-hidden="true"><Icon name="chevron" size={17}/></span>
      </button>)}
      {rows.length === 0 && <p className="daily-empty">{unavailable ?? 'Tus hilos activos aparecerán aquí al iniciar una conversación.'}</p>}
    </div>
    {rows.length > 3 && <button className="daily-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Mostrar menos' : 'Ver ' + (rows.length - 3) + (rows.length === 4 ? ' hilo más' : ' hilos más')}</button>}
  </section>;
}

export function DeskQueue({ title, lane, entries, unavailable, onOpen }: {
  title: string; lane: 'review' | 'ongoing'; entries: DeskOperation[]; unavailable: string | null; onOpen: (entry: DeskOperation) => void;
}): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  return <section className="daily-queue" data-lane={lane}>
    <div className="daily-queue-title"><span className="daily-glyph" aria-hidden="true"><Icon name={lane === 'review' ? 'edit' : 'tasks'} size={15}/></span>
      <h2>{title}</h2>{entries.length > 0 && <span className="daily-count">{entries.length}</span>}</div>
    {(expanded ? entries : entries.slice(0, 2)).map((entry) => <button key={entry.key} type="button" className="daily-operation" onClick={() => onOpen(entry)}>
      <span className="daily-operation-meta"><span>{entry.project}</span><em>{entry.state}</em></span>
      <strong>{entry.title}</strong><Icon name="chevron" size={14}/>
    </button>)}
    {entries.length === 0 && <p className="daily-empty">{unavailable ?? (lane === 'review' ? 'No hay cambios pendientes en la actividad cargada.' : 'No hay tareas en curso en la actividad cargada.')}</p>}
    {entries.length > 2 && <button type="button" className="daily-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Mostrar menos' : 'Mostrar ' + (entries.length - 2) + ' más'}</button>}
  </section>;
}
