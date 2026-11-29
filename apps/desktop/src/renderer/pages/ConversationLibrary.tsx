import { useEffect, useRef, useState, type JSX } from 'react';
import { clipAtWord } from '@luxy/shared';
import {
  formatTurnCount,
  groupConversationTurns,
  normalizedSearchText,
  type ConversationSummary,
  type ConversationTurn,
} from '../conversation.js';
import { Icon } from '../ui/Icon.js';
import { Empty, Notice } from '../ui/primitives.js';
import { StudioDialog } from '../ui/StudioDialog.js';
import { ConversationFileDeck, type FileDetails } from './ConversationFileDeck.js';
import type { TrashAuthorization } from './vault/StudioTrashPanel.js';
import { TrashAccessForm } from './vault/TrashAccessForm.js';

const day = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

export function libraryPreview(turns: ConversationTurn[], query: string, draft: string): string {
  const needle = normalizedSearchText(query);
  const fragments = [...turns]
    .reverse()
    .flatMap((turn) => [
      ...turn.jobs.map((job) => job.resultSummary?.trim() ?? ''),
      turn.userMessage,
    ])
    .filter(Boolean);
  const match =
    needle && fragments.find((fragment) => normalizedSearchText(fragment).includes(needle));
  const snippet = match || draft.trim() || fragments[0] || '';
  const words = snippet.trim().split(/\s+/);
  const offset = match ? normalizedSearchText(snippet).indexOf(needle) : 0;
  let index = 0;
  let start = 0;
  while (index < words.length && start + normalizedSearchText(words[index] ?? '').length < offset) {
    start += normalizedSearchText(words[index] ?? '').length + 1;
    index += 1;
  }
  const before = Math.max(0, index - 3);
  return clipAtWord((before ? '… ' : '') + words.slice(before).join(' '), 160);
}

export function ConversationLibrary({
  draftFor,
  onClose,
  onNew,
  archived,
  activeCount,
  archivedCount,
  query,
  visible,
  selectedId,
  selectedTitle,
  busy,
  loading,
  failed,
  onQuery,
  onFolder,
  onOpen,
}: {
  draftFor: (item: ConversationSummary) => string;
  onClose: () => void;
  onNew: () => void;
  archived: boolean;
  activeCount: number;
  archivedCount: number;
  query: string;
  visible: ConversationSummary[];
  selectedId: string | null;
  selectedTitle: string | null;
  busy: boolean;
  loading: boolean;
  failed: boolean;
  onQuery: (value: string) => void;
  onFolder: (archived: boolean) => void;
  onOpen: (item: ConversationSummary) => void;
}): JSX.Element {
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'files' | 'list'>('files');
  const [previewId, setPreviewId] = useState(selectedId);
  const details = (item: ConversationSummary): FileDetails => {
    const turns = groupConversationTurns(item.jobs);
    const draft = draftFor(item);
    return {
      excerpt: libraryPreview(turns, query, draft), turns: formatTurnCount(turns.length),
      date: day.format(new Date(item.updatedAt)), drafted: Boolean(draft.trim()), open: item.id === selectedId,
    };
  };
  useEffect(() => {
    if (!query)
      list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [archived, selectedId, query, view]);
  const folders = [
    { archived: false, name: 'Activas', count: activeCount },
    { archived: true, name: 'Archivadas', count: archivedCount },
  ];
  return (
    <StudioDialog
      className="chat-switcher chat-layer chat-file-dialog"
      labelledBy="chat-library-title"
      initialFocus={search}
      onCancel={onClose}
    >
      <div className="chat-layer-head">
        <h2 id="chat-library-title">Cambiar de conversación</h2>
        <button type="button" className="btn btn--quiet" onClick={onClose}>
          Cerrar
        </button>
      </div>
      <div className="chat-library">
        <div className="chat-library__tools">
          <label className="chat-search">
            <Icon name="search" size={16} />
            <input
              ref={search}
              type="search"
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
                const target = stage.current ?? list.current?.querySelector<HTMLButtonElement>('button:enabled');
                if (!target || event.nativeEvent.isComposing) return;
                event.preventDefault();
                target.focus();
              }}
              aria-label="Buscar en el historial cargado"
              disabled={busy}
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Buscar en el historial…"
            />
          </label>
          <div className="chat-folders" role="group" aria-label="Carpetas del historial">
            {folders.map((folder) => (
              <button
                type="button"
                key={folder.name}
                aria-label={`${folder.name} (${folder.count})`}
                aria-pressed={folder.archived === archived}
                disabled={busy || loading}
                onClick={() => onFolder(folder.archived)}
              >
                <Icon name={folder.archived ? 'archive' : 'chat'} size={15} />
                {folder.name}
                <span className="chat-count">{folder.count}</span>
              </button>
            ))}
          </div>
          <div className="chat-library-views" role="group" aria-label="Vista del historial">
            <button type="button" aria-pressed={view === 'files'} onClick={() => setView('files')}>
              <Icon name="clips" size={16}/> Fichas
            </button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
              <Icon name="list" size={16}/> Lista
            </button>
          </div>
        </div>
        {selectedTitle && !visible.some((item) => item.id === selectedId) && (
          <p className="chat-library__status">Abierta · {selectedTitle}</p>
        )}
        {loading ? (
          <p className="chat-library__status" role="status">
            Cargando historial…
          </p>
        ) : visible.length > 0 && view === 'files' ? (
          <ConversationFileDeck items={visible} previewId={previewId} selectedId={selectedId}
            stageRef={stage} details={details} busy={busy} onPreview={setPreviewId} onOpen={onOpen}/>
        ) : visible.length > 0 ? (
          <ul
            ref={list}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              const buttons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
              );
              const position = buttons.findIndex((button) => button === document.activeElement);
              if (position < 0) return;
              event.preventDefault();
              if (position === 0 && event.key === 'ArrowUp') search.current?.focus();
              else
                buttons[
                  Math.min(buttons.length - 1, position + (event.key === 'ArrowDown' ? 1 : -1))
                ]?.focus();
            }}
            className="chat-entries"
            aria-label={archived ? 'Conversaciones archivadas' : 'Conversaciones activas'}
          >
            {visible.map((item) => {
              const facts = details(item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busy}
                    className="chat-entry"
                    aria-label={`Abrir conversación «${item.title}»`}
                    aria-current={item.id === selectedId ? 'true' : undefined}
                    onClick={() => onOpen(item)}
                  >
                    <Icon name={archived ? 'archive' : 'chat'} size={17} />
                    <span className="chat-entry__copy">
                      <strong>{item.title}</strong>
                      <span className="chat-entry__preview">
                        {facts.excerpt}
                      </span>
                      <span className="chat-entry__facts">
                        {facts.open && <b>Abierta</b>}
                        {facts.drafted && <b>Borrador</b>}
                        {facts.turns}
                        <time dateTime={item.updatedAt}>
                          {facts.date}
                        </time>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : failed ? (
          <p className="chat-library__status">No se pudo cargar esta carpeta.</p>
        ) : query.trim() ? (
          <Empty title="Sin coincidencias">
            <button type="button" className="chat-text-button" onClick={() => onQuery('')}>
              Limpiar búsqueda
            </button>
          </Empty>
        ) : (
          <Empty title={archived ? 'Sin conversaciones archivadas' : 'Sin conversaciones activas'}>
            {archived
              ? 'Los hilos que archives aparecerán aquí.'
              : 'Pulsa «Nueva conversación» para empezar.'}
          </Empty>
        )}
      </div>
      <footer className="chat-layer-footer">
        <button type="button" className="btn" onClick={onNew} disabled={busy || loading}>
          <Icon name="plus" size={16} /> Nueva conversación
        </button>
      </footer>
    </StudioDialog>
  );
}

export function ConversationActions({
  archived,
  busy,
  onArchive,
  onTrash,
}: {
  archived: boolean;
  busy: boolean;
  onArchive: () => void;
  onTrash: () => void;
}): JSX.Element {
  return (
    <div className="chat-actions" role="group" aria-label="Organizar conversación">
      <button type="button" className="btn btn--quiet" disabled={busy} onClick={onArchive}>
        <Icon name={archived ? 'restore' : 'archive'} size={16} />
        {archived ? 'Volver a Activas' : 'Archivar'}
      </button>
      <button
        type="button"
        className="btn btn--quiet chat-delete"
        disabled={busy}
        onClick={onTrash}
      >
        <Icon name="trash" size={16} /> Mover a la papelera
      </button>
    </div>
  );
}

export function MoveToTrashDialog({
  title,
  busy,
  running,
  access,
  error,
  onClose,
  onMove,
}: {
  title: string;
  busy: boolean;
  running: boolean;
  access: TrashAuthorization;
  error: string | null;
  onClose: () => void;
  onMove: () => void;
}): JSX.Element {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <StudioDialog
      className="confirm-dialog chat-delete-dialog"
      labelledBy="chat-delete-title"
      describedBy="chat-delete-detail"
      initialFocus={cancelRef}
      onCancel={() => {
        if (!busy) onClose();
      }}
    >
      <h2 id="chat-delete-title">¿Mover «{title}» a la papelera?</h2>
      <p id="chat-delete-detail">
        La conversación saldrá del historial. Tendrás siete días para recuperarla desde
        <strong> Privado → Papelera</strong> con tu cuenta y la bóveda abierta. Al vencer el plazo
        dejará de estar disponible.
      </p>
      {running && (
        <Notice tone="warn">
          Espera a que terminen las respuestas en curso o detenlas antes de mover la conversación.
        </Notice>
      )}
      {error !== null && <Notice tone="fault">{error}</Notice>}
      <TrashAccessForm key={JSON.stringify([access.scope, access.state])} access={access}/>
      <div className="confirm-dialog__actions">
        <button type="button" ref={cancelRef} className="btn" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
        {access.owner !== null && (
          <button
            type="button"
            className="btn btn--danger"
            disabled={busy || running}
            onClick={onMove}
          >
            {busy ? 'Moviendo…' : 'Mover a la papelera'}
          </button>
        )}
      </div>
    </StudioDialog>
  );
}
