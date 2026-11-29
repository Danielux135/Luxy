import { useMemo, useRef, useState, type JSX } from 'react';
import { StudioDialog } from '../../ui/StudioDialog.js';
import { Icon } from '../../ui/Icon.js';
import type { PrivateConversation } from '../../useVault.js';
import { browsePrivateLibrary, indexPrivateLibrary } from './private-library.js';

export function PrivateThreadPicker({ conversations, current, close, open, library }: {
  conversations: readonly PrivateConversation[];
  current: string | null;
  close: () => void;
  open: (id: string | null) => void;
  library: () => void;
}): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const index = useMemo(() => indexPrivateLibrary(conversations), [conversations]);
  const matches = useMemo(() => browsePrivateLibrary(index, '', query, 1), [index, query]);
  return <StudioDialog className="private-picker" labelledBy="private-picker-title" initialFocus={input} onCancel={close}>
    <header><h2 id="private-picker-title">Cambiar de hilo</h2><button type="button" className="btn btn--quiet" onClick={close}>Cerrar</button></header>
    <input ref={input} type="search" aria-label="Buscar un hilo" placeholder="Título o personaje" autoComplete="off"
      spellCheck={false} value={query} onChange={(event) => setQuery(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowDown') { event.preventDefault(); list.current?.querySelector('button')?.focus(); }
        if (event.key === 'Enter' && matches.entries[0]) { event.preventDefault(); open(matches.entries[0].conversation.conversationId); }
      }} />
    <div className="private-picker__list" ref={list} onKeyDown={(event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const active = document.activeElement;
      const next = event.key === 'ArrowDown' ? active?.nextElementSibling : active?.previousElementSibling;
      if (next instanceof HTMLButtonElement) next.focus();
      else if (event.key === 'ArrowUp') input.current?.focus();
    }}>
      {matches.entries.map(({ conversation, label }) => <button key={conversation.conversationId} type="button"
        aria-current={conversation.conversationId === current ? 'true' : undefined}
        onClick={() => open(conversation.conversationId)}><strong>{conversation.title}</strong><span>{label}</span></button>)}
      {matches.count === 0 && <p role="status">Ningún hilo coincide.</p>}
      {matches.count > matches.entries.length && <p>{matches.entries.length} de {matches.count}. Escribe para acotar.</p>}
    </div>
    <footer>
      <button type="button" className="btn" onClick={() => open(null)}><Icon name="plus" size={15}/> Nueva conversación</button>
      <button type="button" className="btn btn--quiet" onClick={library}>Ver biblioteca</button>
    </footer>
  </StudioDialog>;
}
