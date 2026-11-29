import { useRef, useState, type JSX } from 'react';
import { clipAtWord } from '@luxy/shared';
import type { LensPassage } from '../thread-lens.js';

/** una selección que empieza fuera del pasaje puede arrastrar texto de otro mensaje */
export function selectedPassageText(source: HTMLElement, selection: Selection | null): string {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return '';
  const range = selection.getRangeAt(0);
  if (!source.contains(range.commonAncestorContainer)) return '';
  const text = range.toString().trim();
  return text && source.textContent?.includes(text) ? text : '';
}

export function ThreadQuoteText({ hit, canQuote, chosen, onChoose }: {
  hit: LensPassage; canQuote: boolean; chosen: string; onChoose: (text: string) => void;
}): JSX.Element {
  const [editing, setEditing] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const selectFromPage = (source: HTMLElement): void => {
    if (canQuote) onChoose(selectedPassageText(source, window.getSelection()));
  };
  return <>
    {editing && canQuote ? <div className="tl-selection-editor">
      <label>Selecciona el fragmento con el ratón o con Mayús y las flechas.
        <textarea ref={editor} aria-label="Seleccionar texto de la cita" readOnly value={hit.excerpt}
          onSelect={event => {
            const field = event.currentTarget;
            onChoose(field.value.substring(field.selectionStart, field.selectionEnd).trim());
          }} />
      </label>
    </div> : <blockquote className="tl-passage"
      onPointerUp={event => selectFromPage(event.currentTarget)} onKeyUp={event => selectFromPage(event.currentTarget)}>
      {hit.matchEnd <= hit.matchStart ? hit.excerpt : <>{hit.excerpt.substring(0, hit.matchStart)}
        <mark>{hit.excerpt.substring(hit.matchStart, hit.matchEnd)}</mark>{hit.excerpt.substring(hit.matchEnd)}</>}
    </blockquote>}
    {canQuote && <div className="tl-trim">
      <button type="button" aria-expanded={editing} onClick={() => {
        setEditing(!editing);
        if (!editing) window.requestAnimationFrame(() => editor.current?.focus());
      }}>{editing ? 'Ver pasaje' : 'Acortar cita'}</button>
      {chosen && chosen !== hit.excerpt && <><span role="status">Citarás «{clipAtWord(chosen, 70)}»</span>
        <button type="button" onClick={() => { onChoose(''); setEditing(false); }}>Usar todo el pasaje</button></>}
    </div>}
  </>;
}
