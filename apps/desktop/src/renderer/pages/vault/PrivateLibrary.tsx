import { useMemo, useState, type JSX } from 'react';
import { Icon } from '../../ui/Icon.js';
import type { PrivateConversation } from '../../useVault.js';
import { describeWhen } from '../../vault-conversation-groups.js';
import { browsePrivateLibrary, indexPrivateLibrary } from './private-library.js';
import './private-library.css';

export function PrivateLibrary({ conversations, current, opening, sending, loading, onOpen }: {
  conversations: readonly PrivateConversation[];
  current: string | null;
  opening: boolean;
  sending: boolean;
  loading: boolean;
  onOpen: (id: string | null, files?: boolean) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState('');
  const [page, setPage] = useState(1);
  const index = useMemo(() => indexPrivateLibrary(conversations), [conversations]);
  const result = useMemo(() => browsePrivateLibrary(index, shelf, query, page), [index, shelf, query, page]);
  const now = new Date();
  const changeShelf = (id: string): void => { setShelf(id); setPage(1); };
  const unavailable = (id: string | null): boolean => opening || (sending && id !== current);
  const title = index.shelves.find((entry) => entry.id === result.activeShelf)?.label ?? 'Todas las conversaciones';
  return (
    <div className="private-library">
      <aside className="private-shelves" aria-label="Estantes por personaje">
        <h3>Estantes</h3>
        <div className="private-shelves__list">
          <button type="button" aria-pressed={!result.activeShelf} onClick={() => changeShelf('')}>
            <Icon name="models" /><span>Todos los hilos</span><small>{conversations.length}</small>
          </button>
          {index.shelves.map((entry) => (
            <button type="button" key={entry.id} aria-pressed={result.activeShelf === entry.id} onClick={() => changeShelf(entry.id)}>
              <i aria-hidden="true" /><span>{entry.label}</span><small>{entry.count}</small>
            </button>
          ))}
        </div>
        <label className="private-shelves__compact">
          <span>Estante</span>
          <select value={result.activeShelf} onChange={(event) => changeShelf(event.currentTarget.value)}>
            <option value="">Todos los hilos</option>
            {index.shelves.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} ({entry.count})</option>)}
          </select>
        </label>
      </aside>
      <section className="private-catalog" aria-label="Índice de conversaciones">
        <div className="private-catalog__tools">
          <label className="private-catalog__search">
            <Icon name="search" />
            <input type="search" aria-label="Buscar por título o personaje" placeholder="Buscar por título o personaje"
              autoComplete="off" spellCheck={false} value={query}
              onChange={(event) => { setQuery(event.currentTarget.value); setPage(1); }} />
          </label>
          <button type="button" className="btn" disabled={unavailable(null)} onClick={() => onOpen(null)}>
            <Icon name="plus" size={15} /> Nueva conversación
          </button>
        </div>
        <div className="private-catalog__title">
          <h3>{title}</h3>
          <span role="status">{loading ? 'Leyendo el índice…' : `${result.count} ${result.count === 1 ? 'hilo' : 'hilos'}`}</span>
        </div>
        {result.count === 0 && !loading && (
          <p className="private-catalog__empty">
            {query || result.activeShelf ? 'No hay coincidencias. Cambia la búsqueda o el estante.' : 'Tu primera conversación aparecerá aquí cuando guardes un turno.'}
          </p>
        )}
        <ul className="private-books">
          {result.entries.map(({ conversation, label }) => (
            <li className="private-book" key={conversation.conversationId}>
              <button type="button" className="private-book__cover" disabled={unavailable(conversation.conversationId)}
                aria-label={`Abrir conversación «${conversation.title}»`} onClick={() => onOpen(conversation.conversationId)}>
                <span className="private-book__author">{label}</span>
                <strong>{conversation.title}</strong>
                <span className="private-book__when">{describeWhen(conversation.updatedAt, now)}</span>
              </button>
              <div className="private-book__foot">
                <span>{conversation.turns} {conversation.turns === 1 ? 'turno' : 'turnos'}</span>
                <button type="button" disabled={unavailable(conversation.conversationId)}
                  aria-label={`Ver archivos de «${conversation.title}»`} onClick={() => onOpen(conversation.conversationId, true)}>
                  <Icon name="folder" size={15} /> Archivos
                </button>
              </div>
            </li>
          ))}
        </ul>
        {result.pages > 1 && <nav className="private-pages" aria-label="Páginas del índice">
          <button type="button" className="btn btn--quiet" disabled={result.page === 1} onClick={() => setPage(result.page - 1)}>Anterior</button>
          <span>{result.page} de {result.pages}</span>
          <button type="button" className="btn btn--quiet" disabled={result.page === result.pages} onClick={() => setPage(result.page + 1)}>Siguiente</button>
        </nav>}
      </section>
    </div>
  );
}
