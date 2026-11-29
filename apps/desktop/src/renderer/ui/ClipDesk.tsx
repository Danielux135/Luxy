import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react';
import { callBridge } from '../bridge-call.js';
import { accessibleClips, MAX_DESK_CLIPS, type DeskClip } from '../clips.js';
import { STUDIO_LIBRARY_LIMIT } from '../conversation.js';
import { motionPreference } from '../motion-preference.js';
import { Icon } from './Icon.js';
import { StudioDialog } from './StudioDialog.js';
import { clipPhraseRanges, MAX_CLIP_PHRASES, sharedClipPhrases } from '../clip-phrases.js';
import './clip-phrases.css';

function HighlightedClip({ text, phrase }: { text: string; phrase: string | null }): ReactNode {
  return useMemo(() => {
    if (!phrase) return text;
    const parts: ReactNode[] = [];
    let cursor = 0;
    // son tramos contiguos de la misma cita: se devuelve hasta su último carácter
    for (const range of clipPhraseRanges(text, phrase)) {
      parts.push(text.slice(cursor, range.start), <mark key={range.start}>{text.slice(range.start, range.end)}</mark>);
      cursor = range.end;
    }
    parts.push(text.slice(cursor));
    return parts;
  }, [text, phrase]);
}

export function ClipDesk({ clips, close, move, remove, openSource, draft }: {
  clips: DeskClip[];
  close: () => void;
  move: (id: string, step: -1 | 1) => void;
  remove: (id: string) => void;
  openSource: (clip: DeskClip) => void;
  draft: (verified: DeskClip[]) => boolean;
}): JSX.Element {
  const dismiss = useRef<HTMLButtonElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, DOMRect>());
  const [available, setAvailable] = useState<string[] | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPhrases, setShowPhrases] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const verified = useMemo(() => busy || !available ? [] : clips.filter((item) => available.includes(item.id)), [busy, clips, available]);
  const sources = useMemo(() => new Set(verified.map((item) => item.jobId)).size, [verified]);
  const analysis = useMemo(() => showPhrases && sources >= 2 ? sharedClipPhrases(verified) : null,
    [showPhrases, sources, verified]);
  const selected = analysis?.phrases.find((item) => item.key === choice)?.key ?? null;
  const ticket = useRef(0);
  const latest = useRef(clips);
  latest.current = clips;
  const check = useCallback(async (): Promise<DeskClip[] | null> => {
    const run = ++ticket.current;
    setBusy(true);
    setProblem('');
    const result = await callBridge(() => window.luxy.listStudioJobs({ limit: STUDIO_LIBRARY_LIMIT }));
    if (ticket.current !== run) return null;
    setBusy(false);
    if (!result.ok) { setAvailable(null); setProblem(result.error); return null; }
    const valid = accessibleClips(latest.current, result.value.jobs);
    setAvailable(valid.map((item) => item.id));
    return valid;
  }, []);
  const hasClips = clips.length > 0;
  useEffect(() => {
    if (!hasClips) return;
    void check();
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') void check();
      else { ++ticket.current; setAvailable(null); }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { ++ticket.current; document.removeEventListener('visibilitychange', onVisibility); };
  }, [hasClips, check]);
  useLayoutEffect(() => {
    const elements = board.current?.querySelectorAll<HTMLElement>('[data-clip-id]') ?? [];
    for (const element of elements) {
      const old = positions.current.get(element.dataset.clipId ?? '');
      if (!old || motionPreference() !== 'full') continue;
      const rect = element.getBoundingClientRect();
      element.animate([{ transform: `translate(${old.left - rect.left}px,${old.top - rect.top}px)` }, { transform: 'none' }],
        { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' });
    }
    positions.current.clear();
  }, [clips]);
  function reorder(id: string, step: -1 | 1): void {
    for (const element of board.current?.querySelectorAll<HTMLElement>('[data-clip-id]') ?? []) {
      positions.current.set(element.dataset.clipId ?? '', element.getBoundingClientRect());
    }
    move(id, step);
  }
  async function prepare(): Promise<void> {
    const current = await check();
    if (!current?.length) return;
    if (current.length !== latest.current.length) {
      setProblem('Una fuente ha dejado de estar disponible. Retira ese recorte antes de crear el borrador.');
      return;
    }
    if (!draft(current)) setProblem('Ya hay recortes pendientes en el borrador nuevo. Ábrelo desde «Escribir» para revisarlos.');
  }
  async function returnToSource(item: DeskClip): Promise<void> {
    const current = await check();
    if (current?.some((clip) => clip.id === item.id)) openSource(item);
  }
  return <StudioDialog className="clip-desk" labelledBy="clip-title" initialFocus={dismiss} onCancel={close}>
    <header className="flow-dialog-head"><div><h2 id="clip-title">Mesa de recortes</h2><p>{clips.length} de {MAX_DESK_CLIPS} fragmentos · solo en esta sesión</p></div>
      <button ref={dismiss} type="button" className="flow-icon" aria-label="Cerrar mesa de recortes" onClick={close}><Icon name="close"/></button></header>
    {sources >= 2 && <section className="clip-phrases" aria-label="Expresiones compartidas">
      <button type="button" className="btn" aria-expanded={showPhrases} onClick={() => {
        setShowPhrases(!showPhrases);
        setChoice(null);
      }}>{showPhrases ? 'Ocultar expresiones' : 'Ver expresiones compartidas'}</button>
      {analysis && <div className="clip-phrases__results">
        {analysis.phrases.length ? <>
          <p>Elige una expresión para verla en los recortes.{analysis.limited && ` Se muestran las primeras ${MAX_CLIP_PHRASES}.`}</p>
          <div className="clip-phrases__choices">{analysis.phrases.map((item) => <button key={item.key} type="button"
            aria-pressed={item.key === selected} onClick={() => setChoice(item.key === selected ? null : item.key)}>
            {item.label}<small>{item.sources} fuentes</small>
          </button>)}</div>
        </> : <p role="status">No hay expresiones de dos a cuatro palabras compartidas entre estas fuentes.</p>}
      </div>}
    </section>}
    {!clips.length ? <div className="clip-intro"><div className="paper-stack" aria-hidden="true"><i/><i/><i/></div>
      <h3>Reúne dos puntos de vista</h3><p>En una respuesta de Studio, selecciona un párrafo y pulsa «Recortar». Aquí puedes ordenar los fragmentos y escribir a partir de ellos.</p>
    </div> : <div ref={board} className="clip-grid">{clips.map((item,index) => {
      const visible = available?.includes(item.id);
      return <article className="clip-paper" key={item.id} data-clip-id={item.id}>
        <div className="clip-paper__top"><span>{String(index + 1).padStart(2,'0')}</span>
          <button className="flow-icon" type="button" aria-label={`Quitar recorte ${index+1}`} onClick={() => remove(item.id)}><Icon name="close" size={16}/></button></div>
        {visible ? <><small>{item.model}</small><h3>{item.threadTitle}</h3><blockquote><HighlightedClip text={item.text} phrase={selected}/></blockquote>
          {item.shortened && <small>Extracto de la respuesta</small>}
          <button className="clip-origin" type="button" disabled={busy} onClick={() => void returnToSource(item)}>Ir a la pregunta <Icon name="chevron" size={14}/></button></> :
          <p>{busy ? 'Comprobando la fuente…' : 'Fuente fuera del historial disponible.'}</p>}
        <div className="clip-order"><button type="button" disabled={!index || busy} onClick={() => reorder(item.id,-1)} aria-label={`Adelantar recorte ${index+1}`}>← Antes</button>
          <button type="button" disabled={index===clips.length-1 || busy} onClick={() => reorder(item.id,1)} aria-label={`Retrasar recorte ${index+1}`}>Después →</button></div>
      </article>;
    })}</div>}
    {problem && <p className="flow-alert" role="alert">{problem} {!available && <button className="btn" onClick={() => void check()}>Reintentar</button>}</p>}
    {hasClips && <footer className="clip-foot"><span>El orden de la mesa será el del mensaje.</span><button type="button" className="btn btn--primary"
      disabled={busy || !available?.length} onClick={() => void prepare()}><Icon name="edit" size={16}/> Crear borrador con recortes</button></footer>}
  </StudioDialog>;
}
