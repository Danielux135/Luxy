import { useRef, type JSX, type PointerEvent, type RefObject } from 'react';
import type { ConversationSummary } from '../conversation.js';
import { Icon } from '../ui/Icon.js';
import './conversation-file-deck.css';

export interface FileDetails {
  date: string;
  turns: string;
  excerpt: string;
  drafted: boolean;
  open: boolean;
}

export function filePosition(items: readonly { id: string }[], previewId: string | null, selectedId: string | null): number {
  const preview = items.findIndex((item) => item.id === previewId);
  if (preview >= 0) return preview;
  const selected = items.findIndex((item) => item.id === selectedId);
  return items.length === 0 ? -1 : Math.max(0, selected);
}

export function fileSwipe(dx: number, dy: number, width: number): number {
  const distance = Math.min(60, Math.max(34, width / 10));
  return Math.abs(dx) >= distance && Math.abs(dx) > Math.abs(dy) * 1.25 ? -Math.sign(dx) : 0;
}

type Gesture = { pointer: number; x: number; y: number; offset: number; itemId: string };

export function ConversationFileDeck({ items, previewId, selectedId, stageRef, details, busy, onPreview, onOpen }: {
  items: ConversationSummary[];
  previewId: string | null;
  selectedId: string | null;
  stageRef: RefObject<HTMLDivElement | null>;
  details: (item: ConversationSummary) => FileDetails;
  busy: boolean;
  onPreview: (id: string) => void;
  onOpen: (item: ConversationSummary) => void;
}): JSX.Element | null {
  const drag = useRef<Gesture | null>(null);
  const position = filePosition(items, previewId, selectedId);
  const current = items[position];
  if (!current) return null;
  const browse = (next: number, pointer: boolean): void => {
    if (busy || next === position || !items[next]) return;
    if (stageRef.current) stageRef.current.dataset.motion = pointer ? 'pointer' : 'instant';
    onPreview(items[next].id);
  };
  const stop = (stage: HTMLDivElement): void => {
    drag.current = null;
    stage.removeAttribute('data-dragging');
    stage.style.removeProperty('--file-drag');
  };
  const release = (event: PointerEvent<HTMLDivElement>): void => {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    stop(event.currentTarget);
    if (gesture.itemId !== current.id) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const turn = fileSwipe(dx, dy, event.currentTarget.clientWidth);
    if (turn) browse(position + turn, true);
    else if (Math.hypot(dx, dy) < 7 && gesture.offset) browse(position + gesture.offset, true);
  };
  const start = Math.max(0, position - 2);
  return <section className="conversation-file-deck" aria-label="Fichero de conversaciones">
    <div className="conversation-file-stage" ref={stageRef} tabIndex={0} role="group"
      aria-label="Hojear fichas con las flechas izquierda y derecha"
      onKeyDown={(event) => {
        const next = { ArrowLeft: position-1, ArrowRight: position+1, Home: 0, End: items.length-1 }[event.key];
        if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        browse(next, false);
      }}
      onPointerDown={(event) => {
        if (busy || !event.isPrimary || event.button !== 0 || items.length < 2) return;
        const file = (event.target as Element).closest<HTMLElement>('[data-offset]');
        drag.current = { pointer:event.pointerId, x:event.clientX, y:event.clientY,
          offset:Number(file?.dataset.offset ?? 0), itemId:current.id };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const gesture = drag.current;
        if (!gesture || gesture.pointer !== event.pointerId) return;
        const dx = event.clientX - gesture.x;
        if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(event.clientY - gesture.y)) return;
        event.currentTarget.dataset.dragging = 'true';
        event.currentTarget.dataset.motion = 'pointer';
        event.currentTarget.style.setProperty('--file-drag', Math.max(-56,Math.min(56,dx*.36))+'px');
      }}
      onPointerUp={release} onPointerCancel={(event) => stop(event.currentTarget)}
      onLostPointerCapture={(event) => stop(event.currentTarget)}>
      <div className="conversation-file-track">
        {items.slice(start,position+3).map((item, index) => {
          const offset = start + index - position;
          const info = details(item);
          return <article className="conversation-file" key={item.id} data-offset={offset} aria-hidden={offset !== 0}>
            <div className="conversation-file-tab"><time dateTime={item.updatedAt}>{info.date}</time></div>
            <div className="conversation-file-sheet">
              <div className="conversation-file-binding" aria-hidden="true"><i/><i/></div>
              <div className="conversation-file-copy">
                <h3>{item.title}</h3>
                <p>{info.excerpt || 'Sin texto de vista previa.'}</p>
                <div className="conversation-file-facts">
                  <span>{info.turns}</span>{info.drafted && <strong>Borrador</strong>}{info.open && <strong>Abierta</strong>}
                </div>
              </div>
            </div>
          </article>;
        })}
      </div>
    </div>
    <div className="conversation-file-controls">
      <div className="conversation-file-paging" role="group" aria-label="Hojear el fichero">
        <button type="button" className="btn" aria-label="Ficha anterior" disabled={busy || position === 0} onClick={(event) => browse(position-1,event.detail>0)}><Icon name="chevron" size={17}/></button>
        <span aria-live="polite" aria-atomic="true">{position+1} de {items.length}<span className="file-sr"> · {current.title}</span></span>
        <button type="button" className="btn" aria-label="Ficha siguiente" disabled={busy || position+1 === items.length} onClick={(event) => browse(position+1,event.detail>0)}><Icon name="chevron" size={17}/></button>
      </div>
      <button type="button" className="btn btn--primary conversation-file-open" disabled={busy} onClick={() => onOpen(current)}>Abrir conversación <Icon name="chevron" size={16}/></button>
    </div>
  </section>;
}
