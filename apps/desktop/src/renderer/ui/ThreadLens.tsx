import { useId, useMemo, useRef, useState, type JSX } from 'react';
import { clipAtWord } from '@luxy/shared';
import { appendLensQuote, lensPassages, type LensMessage } from '../thread-lens.js';
import { Icon } from './Icon.js';
import { StudioDialog } from './StudioDialog.js';
import { spectrumData } from './lens-spectrum.js';
import { ThreadSpectrum } from './ThreadSpectrum.js';
import { ThreadQuoteText } from './ThreadQuoteText.js';
import { undoLensQuote } from './lens-quote-undo.js';
import './thread-lens.css';

interface Props {
  messages: readonly LensMessage[];
  initialTurnId?: string;
  onOpenMessage: (message: LensMessage) => void;
  draft?: string;
  setDraft?: (value: string) => void;
  maxDraftLength?: number;
}

interface AppliedQuote { before: string; after: string; messageId: string; excerpt: string }

function TurnContext({ messages, source }: { messages: readonly LensMessage[]; source: LensMessage }): JSX.Element | null {
  const [expanded, setExpanded] = useState(false);
  const related = useMemo(() => messages.filter(message => message.turnId === source.turnId && message.id !== source.id), [messages, source]);
  if (!related.length) return null;
  return <details className="tl-context" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Ver el contexto del turno</summary>
    {expanded && related.map(message => <p key={message.id}><strong>{message.label}</strong> {clipAtWord(message.text,220)}</p>)}
  </details>;
}

function LensReader({ messages, initialTurnId, onOpenMessage, draft = '', setDraft, maxDraftLength,
  lastQuote, onApply, close }: Props & {
  lastQuote: AppliedQuote | null; onApply: (value: AppliedQuote | null) => void; close: () => void;
}): JSX.Element {
  const id = useId();
  const focus = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ id: string; excerpt: string; text: string } | null>(null);
  const hits = useMemo(() => lensPassages(messages, query), [messages, query]);
  const series = useMemo(() => spectrumData(messages, hits), [messages, hits]);
  const searching = Boolean(query.trim());
  const startingTurn = initialTurnId ?? series.turns.at(-1)?.id;
  const selected = hits.find(hit => hit.message.id === picked)
    ?? (searching ? undefined : hits.find(hit => hit.message.turnId === startingTurn)) ?? hits[0];
  const index = selected ? hits.indexOf(selected) : -1;
  const chosen = selected && selection?.id === selected.message.id && selection.excerpt === selected.excerpt ? selection.text : '';
  const quoteText = chosen || selected?.excerpt || '';
  const selectMessage = (newId: string | null): void => {
    if (newId !== selected?.message.id) setSelection(null);
    setPicked(newId);
  };
  const undone = lastQuote && messages.some(message => message.id === lastQuote.messageId)
    ? undoLensQuote(draft, lastQuote.before, lastQuote.after) : null;
  const actualQuote = undone !== null ? lastQuote : null;
  const quotedHere = actualQuote && selected && actualQuote.messageId === selected.message.id &&
    actualQuote.excerpt === quoteText;
  const nextDraft = selected && setDraft ? appendLensQuote(draft, selected.message, quoteText) : '';
  const excess = maxDraftLength === undefined ? 0 : Math.max(0, nextDraft.length - maxDraftLength);
  const counter = hits.length ? (index + 1) + ' de ' + hits.length : '0';
  return <StudioDialog className="thread-lens-dialog" labelledBy={id + '-title'} initialFocus={focus} onCancel={close}>
    <div className="tl-shell">
      <header className="tl-head">
        <h2 id={id + '-title'}>Corte del hilo</h2>
        <button type="button" className="tl-close" aria-label="Cerrar el corte del hilo" onClick={close}><Icon name="close" /></button>
      </header>
      <div className="tl-search-row">
        <label className="tl-search"><Icon name="search" /><input ref={focus} type="search" aria-label="Buscar en el hilo"
          placeholder="Busca una palabra o una frase…" value={query}
          onChange={event => { setQuery(event.target.value); setPicked(null); setSelection(null); }} /></label>
        <div className="tl-pager" role="group" aria-label="Recorrer los mensajes">
          <button type="button" aria-label="Coincidencia anterior" disabled={index <= 0}
            onClick={() => selectMessage(hits[index - 1]?.message.id ?? null)}><Icon name="chevron" size={16} /></button>
          <output aria-label={searching ? 'Coincidencia' : 'Mensaje'}>{counter}<small>{searching ? 'mensajes con la frase' : 'mensajes'}</small></output>
          <button type="button" aria-label="Coincidencia siguiente" disabled={index < 0 || index >= hits.length - 1}
            onClick={() => selectMessage(hits[index + 1]?.message.id ?? null)}><Icon name="chevron" size={16} /></button>
        </div>
      </div>
      <ThreadSpectrum series={series} current={selected?.message.turnId} currentRole={selected?.message.role} searching={searching}
        onPick={(turn, role) => {
          const preferred = role && hits.find(hit => hit.message.turnId === turn.id && hit.message.role === role);
          selectMessage(preferred ? preferred.message.id : turn.hits[0] ?? null);
        }} />
      {selected ? <section className="tl-inspector">
        <div className="tl-source"><span>{selected.message.label}</span><span>Turno {selected.message.turnNumber}</span></div>
        <ThreadQuoteText key={selected.message.id + '\u0000' + query} hit={selected} chosen={chosen}
          canQuote={Boolean(setDraft)} onChoose={text => setSelection({ id: selected.message.id, excerpt: selected.excerpt, text })} />
        <TurnContext key={selected.message.id} messages={messages} source={selected.message} />
        <div className="tl-actions">
          {setDraft && <button className="tl-cite" type="button" disabled={Boolean(quotedHere) || excess > 0}
            onClick={() => {
              if (quotedHere || excess > 0) return;
              onApply({ before: draft, after: nextDraft, messageId: selected.message.id, excerpt: quoteText });
              setDraft(nextDraft);
              window.requestAnimationFrame(() => {
                const field = composer.current;
                if (!field || field.value !== nextDraft) return;
                field.focus({preventScroll:true});
                field.setSelectionRange(nextDraft.length, nextDraft.length);
                field.scrollTop = field.scrollHeight;
              });
            }}><Icon name="clips" size={16} />{quotedHere ? 'Cita añadida' : 'Citar en borrador'}</button>}
          <button className="tl-open" type="button" onClick={() => { close(); onOpenMessage(selected.message); }}>
            Ir al mensaje <Icon name="chevron" size={16} /></button>
        </div>
      </section> : <div className="tl-empty" role="status">
        <strong>{searching ? 'Ningún mensaje coincide' : 'Todavía no hay texto en este hilo'}</strong>
        {searching && <button type="button" onClick={() => { setQuery(''); focus.current?.focus(); }}>Limpiar búsqueda</button>}
      </div>}
      {setDraft && <footer className="tl-draft">
        <label htmlFor={id + '-draft'}>Borrador del hilo</label>
        {actualQuote && <button type="button" onClick={() => {
          const restored = undoLensQuote(draft, actualQuote.before, actualQuote.after);
          if (restored === null) return;
          setDraft(restored); onApply(null);
        }}>Deshacer cita</button>}
        <textarea id={id + '-draft'} ref={composer} rows={2} value={draft} maxLength={maxDraftLength}
          placeholder="Escribe aquí o añade una cita del hilo…" onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.stopPropagation(); }} />
        <p role="status" hidden={!excess || Boolean(quotedHere)}>La cita supera el límite del borrador en {excess} caracteres.</p>
      </footer>}
    </div>
  </StudioDialog>;
}

export function ThreadLens(props: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const [lastQuote, setLastQuote] = useState<AppliedQuote | null>(null);
  return <>
    <button type="button" className="thread-lens-trigger" aria-label="Corte del hilo: buscar y citar" aria-haspopup="dialog" disabled={!props.messages.length}
      onClick={() => setOpen(true)}><Icon name="search" size={16} />Buscar y citar</button>
    {open && <LensReader {...props} lastQuote={lastQuote} onApply={setLastQuote} close={() => setOpen(false)} />}
  </>;
}
