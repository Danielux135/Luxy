import { useState, type CSSProperties, type JSX, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../ui/Icon.js';
import { DeskMast } from './DailyDesk.js';
import { RELIEF_ZONES, reliefDate, reliefDrawerPage, reliefSelection, type reliefArchive, type ReliefZone } from './relief-desk.js';
import { ReliefDrawer } from './ReliefDrawer.js';
import { useReliefTurn } from './useReliefTurn.js';
import './desk-relief.css';

type Shelves = ReturnType<typeof reliefArchive>;
type Item = Shelves[number]['items'][number];
const zoneIcons = { threads: 'chat', reviews: 'edit', tasks: 'tasks' } as const;
const plates = { threads: 'Hilos', reviews: 'Revisión', tasks: 'Tareas' } as const;

function solidStyle(x: number, y: number, z: number, width: number, depth: number, height: number, angle: number): CSSProperties {
  return { left: x, top: y, width, height: depth, '--height': height + 'px',
    transform: 'translateZ(' + z + 'px) rotateZ(' + angle + 'deg)' } as CSSProperties;
}

function Solid({ kind, x, y, z, width, depth, height, angle = 0, chosen = false, children }: {
  kind: string; x: number; y: number; z: number; width: number; depth: number; height: number; angle?: number; chosen?: boolean; children?: ReactNode;
}): JSX.Element {
  return <span className={'relief-solid ' + kind} data-chosen={chosen || undefined} style={solidStyle(x, y, z, width, depth, height, angle)}>
    <i className="relief-face relief-face--top">{children}</i>
    <i className="relief-face relief-face--front"/><i className="relief-face relief-face--back"/>
    <i className="relief-face relief-face--left"/><i className="relief-face relief-face--right"/>
  </span>;
}

function ShelfGeometry({ id, pieces, chosen }: { id: ReliefZone; pieces: number; chosen: number }): JSX.Element {
  const layers = Array.from({ length: pieces }, (_, i) => i);
  if (id === 'threads') return <>
    <Solid kind="relief-tray" x={0} y={0} z={0} width={150} depth={95} height={9}/>
    <Solid kind="relief-guard" x={2} y={2} z={9} width={146} depth={4} height={24}/>
    {layers.map((i) => <Solid key={i} chosen={i === chosen} kind="relief-sheet" x={12 + i * 2} y={15 - i} z={10 + i * 4} width={120} depth={67} height={3} angle={i % 2 ? -3 : 1}>
      <span className="relief-sheet-ink"><b/><i/><i/><i/></span>
    </Solid>)}
  </>;
  if (id === 'reviews') return <>
    <Solid kind="relief-tray" x={0} y={0} z={0} width={104} depth={67} height={8}/>
    <Solid kind="relief-guard" x={3} y={3} z={8} width={97} depth={4} height={25}/>
    {layers.map((i) => <Solid key={i} chosen={i === chosen} kind="relief-proof" x={8 + i * 1.5} y={8 + i} z={9 + i * 4} width={82} depth={48} height={3} angle={i % 2 ? 2 : -2}>
      <span className="relief-proof-ink"><b/><i/><i/></span>
    </Solid>)}
  </>;
  return <>
    <Solid kind="relief-tray" x={0} y={0} z={0} width={133} depth={71} height={10}/>
    <Solid kind="relief-guard" x={2} y={3} z={10} width={128} depth={4} height={34}/>
    {layers.map((i) => <Solid key={i} chosen={i === chosen} kind="relief-file" x={10 + i * 20} y={12 + i % 2 * 3} z={10} width={15} depth={47} height={30 + i % 3 * 4}>
      <span className="relief-file-ink"/>
    </Solid>)}
    <Solid kind="relief-lip" x={2} y={65} z={10} width={128} depth={4} height={7}/>
  </>;
}

function Scene({ shelves, selected, index, unfolded, turn, select }: {
  shelves: Shelves; selected: ReliefZone; index: number; unfolded: boolean; select: (zone: ReliefZone) => void;
  turn: ReturnType<typeof useReliefTurn>;
}): JSX.Element {
  const selectedShelf = shelves.find((shelf) => shelf.id === selected);
  const page = selectedShelf && unfolded ? reliefDrawerPage(selectedShelf.items, index) : null;
  return <div ref={turn.stage} className="relief-stage" {...turn.events}>
    <div className="relief-pivot"><div className="relief-world">
      <span className="relief-cast"/>
      <Solid kind="relief-plinth" x={0} y={0} z={-11} width={383} depth={201} height={12}>
        <span className="relief-milling"/><span className="relief-inlay"/>
      </Solid>
      <span className="relief-prism" aria-hidden="true"><i/><i/><i/><i/></span>
      {shelves.map(({id, pieces}) => <button type="button" className="relief-pick" data-zone={id} data-lit={id === selected} key={id}
        tabIndex={-1} aria-label={RELIEF_ZONES.find((zone) => zone.id === id)?.label}
        onClick={() => select(id)}><span className="relief-module">
          <ShelfGeometry id={id} pieces={selected === id && page ? page.rows.length : pieces} chosen={selected === id && page ? index - page.start : -1}/>
          <span className="relief-plate"><Icon name={zoneIcons[id]} size={9}/>{plates[id]}</span>
        </span></button>)}
    </div></div>
  </div>;
}

function zoneKeys(event: KeyboardEvent<HTMLDivElement>): void {
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (current < 0) return;
  let next: number;
  switch (event.key) {
    case 'ArrowRight': next = (current + 1) % buttons.length; break;
    case 'ArrowLeft': next = (current + buttons.length - 1) % buttons.length; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  buttons[next]?.focus();
  buttons[next]?.click();
}

export function DeskRelief({ shelves, unavailable, partial, onOpen, onJobs, onNewConversation, onNewJob }: {
  shelves: Shelves; unavailable: string | null; partial: boolean; onOpen: (item: Item) => void;
  onNewConversation: () => void; onNewJob: () => void; onJobs: () => void;
}): JSX.Element {
  const [requested, setRequested] = useState<ReliefZone | null>(null);
  const [itemKey, setItemKey] = useState<string | null>(null);
  const [overhead, setOverhead] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const turn = useReliefTurn(!unfolded);
  const { zone, item, index, count } = reliefSelection(shelves, requested, itemKey);
  const label = RELIEF_ZONES.find((entry) => entry.id === zone) ?? RELIEF_ZONES[0];
  const shelf = shelves.find((entry) => entry.id === zone);
  const emptyAction = zone === 'threads' ? 'Nueva conversación' : zone === 'reviews' ? 'Ver trabajos' : 'Nueva tarea';
  const onEmpty = zone === 'threads' ? onNewConversation : zone === 'reviews' ? onJobs : onNewJob;
  const select = (id: ReliefZone): void => { turn.reset(); setRequested(id); setItemKey(null); };
  const step = (delta: number): void => setItemKey(shelf?.items[(index + delta + count) % count]?.key ?? null);
  return <section className="relief-hero" aria-label="Mesa de actividad" data-zone={zone} data-camera={overhead ? 'overhead' : 'oblique'}>
    <DeskMast onNewConversation={onNewConversation} onNewJob={onNewJob}/>
    <div className="relief-spread">
      <div className="relief-viewport" data-unfolded={unfolded}>
        {!unfolded && <p className="relief-gesture">Arrastra para girar · Pulsa una bandeja para abrirla</p>}
        <Scene shelves={shelves} selected={zone} index={index} unfolded={unfolded} turn={turn} select={(id) => { select(id); setUnfolded(true); }}/>
        {unfolded && shelf && <ReliefDrawer shelf={shelf} index={index} select={setItemKey} open={onOpen} label={label.label}
          empty={unavailable ?? label.empty} emptyAction={emptyAction} onEmpty={onEmpty}/>}
        <div className="relief-tools">
          <button type="button" className="relief-unfold" aria-expanded={unfolded} onClick={() => { turn.reset(); setUnfolded(!unfolded); }}>
            <Icon name={unfolded ? 'back' : 'archive'} size={14}/>{unfolded ? 'Recoger bandeja' : 'Desplegar bandeja'}</button>
          <button type="button" className="relief-view" aria-pressed={overhead} onClick={() => {
            if (turn.turned) { turn.reset(); setOverhead(false); } else setOverhead(!overhead);
          }}><Icon name="models" size={14}/>{turn.turned ? 'Recentrar vista' : 'Vista cenital'}</button>
        </div>
      </div>
      <div className="relief-reading">
        <div className="relief-zones" role="group" aria-label="Zonas de la mesa" onKeyDown={zoneKeys}>
          {RELIEF_ZONES.map((entry) => {
            const size = shelves.find((candidate) => candidate.id === entry.id)?.items.length ?? 0;
            return <button type="button" key={entry.id} className="relief-zone" data-zone={entry.id} aria-pressed={entry.id === zone} onClick={() => select(entry.id)}>
              <i aria-hidden="true"/>{entry.label}<b>{unavailable && !size ? '—' : size}</b>
            </button>;
          })}
        </div>
        <div className="relief-caption" key={item?.key ?? zone} aria-live="polite">
          {item ? <>
            <span className="relief-project"><Icon name="folder" size={14}/>{item.project} · {reliefDate(item.at)}</span>
            <h2>{item.title}</h2><p>{item.detail}</p>
            <div className="relief-reading-actions"><button type="button" className="relief-open" onClick={() => onOpen(item)}>{label.action}<Icon name="chevron" size={14}/></button>
              {count > 1 && <span className="relief-paging"><button type="button" aria-label="Elemento anterior" onClick={() => step(-1)}>‹</button>
                <span>{index + 1} / {count}</span><button type="button" aria-label="Elemento siguiente" onClick={() => step(1)}>›</button></span>}</div>
          </> : <><h2>{label.label}</h2><p>{unavailable ?? label.empty}</p><div className="relief-reading-actions">
            <button type="button" className="relief-open" onClick={onEmpty}>{emptyAction}<Icon name="chevron" size={14}/></button>
          </div></>}
        </div>
        {partial && <small className="relief-partial">Historial parcial</small>}
      </div>
    </div>
  </section>;
}
