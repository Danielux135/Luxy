import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react';
import type { ProjectConfig, StudioJob } from '@luxy/shared';
import { callBridge } from '../bridge-call.js';
import { STUDIO_LIBRARY_LIMIT } from '../conversation.js';
import type { DesktopLocation } from '../desktop-navigation.js';
import {
  finderMarks,
  finderScopes,
  indexWorkspace,
  workspaceHits,
  type FinderScope,
  type WorkspaceHit,
} from '../workspace-search.js';
import { Icon } from './Icon.js';
import { StudioDialog } from './StudioDialog.js';
import './workspace-finder.css';

const groupIcons = { 'Mi espacio': 'home', Herramientas: 'settings', Sistema: 'computer' } as const;

function Marked({ text, query }: { text: string; query: string }): JSX.Element {
  return (
    <>
      {finderMarks(text, query).map((part, index) =>
        part.match ? <mark key={index}>{part.text}</mark> : part.text,
      )}
    </>
  );
}

function FinderPreview({
  hit,
  query,
  back,
  open,
}: {
  hit: WorkspaceHit;
  query: string;
  back: () => void;
  open: () => void;
}): JSX.Element {
  return (
    <aside className="find-preview" aria-label="Vista previa">
      <button type="button" className="find-return" onClick={back}>
        <Icon name="back" size={15} /> Resultados
      </button>
      <div key={hit.key} className="find-preview__sheet">
        <div className="find-preview__type">
          <Icon name={hit.icon} size={17} />
          {hit.kind}
        </div>
        <h3 id="find-preview-title" tabIndex={-1}>
          <Marked text={hit.label} query={query} />
        </h3>
        {hit.preview ? (
          <>
            <p className="find-preview__context">{hit.preview.context}</p>
            <section className="find-excerpt">
              <h4>{hit.preview.source}</h4>
              <p>
                <Marked text={hit.preview.excerpt} query={query} />
              </p>
            </section>
          </>
        ) : (
          <p className="find-preview__context">{hit.detail}</p>
        )}
        <button type="button" className="btn btn--primary" onClick={open}>
          {hit.kind === 'Acción'
            ? hit.label
            : hit.kind === 'Espacio'
              ? 'Ir a ' + hit.label
              : 'Abrir ' + hit.kind.toLocaleLowerCase('es')}
          <Icon name="chevron" size={15} />
        </button>
      </div>
    </aside>
  );
}

interface FinderProps {
  projects: Record<string, ProjectConfig>;
  connected: boolean;
  close: () => void;
  navigate: (to: DesktopLocation) => void;
  keyboard: boolean;
}

function useFinder({ projects, connected, close, navigate, keyboard }: FinderProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<FinderScope>('all');
  const [group, setGroup] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState('');
  const [detail, setDetail] = useState(false);
  const [pointer, setPointer] = useState(!keyboard);
  const [jobs, setJobs] = useState<StudioJob[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    if (!connected) return;
    setReady(false);
    setError('');
    void callBridge(() => window.luxy.listStudioJobs({ limit: STUDIO_LIBRARY_LIMIT })).then(
      (result) => {
        if (!live) return;
        setReady(true);
        if (result.ok) setJobs(result.value.jobs);
        else {
          setJobs([]);
          setError(result.error);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [connected, retry]);
  const indexed = useMemo(
    () => indexWorkspace(connected ? jobs : [], projects),
    [connected, jobs, projects],
  );
  const hits = useMemo(() => workspaceHits(query, indexed, scope), [query, indexed, scope]);
  const home = !query.trim() && group === null && (scope === 'all' || scope === 'navigation');
  const results = useMemo(
    () =>
      home
        ? hits.filter((hit) => hit.kind === 'Acción')
        : group !== null
          ? hits.filter((hit) => hit.group === group)
          : hits,
    [home, group, hits],
  );
  const groups = useMemo(
    () => [...new Set(hits.flatMap((hit) => (hit.group ? [hit.group] : [])))],
    [hits],
  );
  const position = Math.max(
    0,
    results.findIndex((hit) => hit.key === activeKey),
  );
  const selected = results[position];
  const select = (key: string): void => {
    setActiveKey(key);
    setDetail(false);
  };
  const choose = (hit: WorkspaceHit): void => {
    close();
    navigate(hit.target);
  };
  const focusSearch = (): void => {
    window.requestAnimationFrame(() => input.current?.focus());
  };
  const resetCategory = (): void => {
    setGroup(null);
    setDetail(false);
    setActiveKey('');
    focusSearch();
  };
  const back = (): void => {
    setDetail(false);
    window.requestAnimationFrame(() =>
      list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus(),
    );
  };
  const handleKey = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.nativeEvent.isComposing || !results.length) return;
    if (
      event.key === 'ArrowRight' &&
      event.target !== input.current &&
      selected?.preview &&
      window.matchMedia('(max-width: 700px)').matches
    ) {
      event.preventDefault();
      showDetail(selected);
      return;
    }
    if (event.key === 'Enter' && selected && event.target === input.current) {
      event.preventDefault();
      choose(selected);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    setPointer(false);
    const next = (position + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length;
    const hit = results[next];
    if (!hit) return;
    select(hit.key);
    const el = list.current?.querySelector<HTMLButtonElement>('[data-result="' + next + '"]');
    el?.scrollIntoView({ block: 'nearest' });
    if (home || event.target !== input.current) el?.focus();
  };
  const showDetail = (hit: WorkspaceHit): void => {
    setActiveKey(hit.key);
    setDetail(true);
    window.requestAnimationFrame(() => document.getElementById('find-preview-title')?.focus());
  };
  const activate = (hit: WorkspaceHit, eventDetail: number): void => {
    if (eventDetail > 0 && hit.preview && window.matchMedia('(max-width: 700px)').matches) {
      showDetail(hit);
    } else choose(hit);
  };
  const recordStatus = !connected
    ? 'Studio sin conexión'
    : error
      ? 'No se pudo leer Studio'
      : !ready
        ? 'Leyendo Studio…'
        : jobs.length >= STUDIO_LIBRARY_LIMIT
          ? 'Últimos ' + STUDIO_LIBRARY_LIMIT + ' registros de Studio'
          : '';
  return {
    list,
    results,
    groups,
    hits,
    setActiveKey,
    handleKey,
    choose,
    setGroup,
    focusSearch,
    detail,
    group,
    resetCategory,
    scope,
    selected,
    setPointer,
    activate,
    query,
    ready,
    setScope,
    back,
    input,
    pointer,
    home,
    position,
    setQuery,
    setDetail,
    recordStatus,
    error,
    setRetry,
    retry,
  };
}

type FinderState = ReturnType<typeof useFinder>;

function FinderHome({ state }: { state: FinderState }): JSX.Element {
  const { list, results, groups, hits, setActiveKey, handleKey, choose, setGroup, focusSearch } =
    state;
  return (
    <div ref={list} id="finder-results" className="find-home finder-results" data-searching="false">
      <section className="find-commands">
        <h3>Acciones</h3>
        <div className="find-actions">
          {results.map((hit, index) => (
            <button
              key={hit.key}
              type="button"
              data-role={hit.target.intent === 'compose' ? 'create' : 'recover'}
              data-result={index}
              onFocus={() => setActiveKey(hit.key)}
              onKeyDown={handleKey}
              onClick={() => choose(hit)}
            >
              <Icon name={hit.icon} size={20} />
              <span>
                <strong>{hit.label}</strong>
                {hit.target.intent === 'compose' && <small>{hit.detail}</small>}
              </span>
              <Icon name="chevron" size={15} />
            </button>
          ))}
        </div>
      </section>
      <section className="find-spaces">
        <h3>Espacios de Luxy</h3>
        <div className="find-groups">
          {groups.map((name) => (
            <button
              type="button"
              key={name}
              onClick={() => {
                setGroup(name);
                setActiveKey('');
                focusSearch();
              }}
            >
              <Icon name={groupIcons[name as keyof typeof groupIcons] ?? 'folder'} size={18} />
              <span>
                <strong>{name}</strong>
                <small>
                  {hits
                    .filter((hit) => hit.group === name)
                    .map((hit) => hit.label)
                    .join(', ')}
                </small>
              </span>
              <Icon name="chevron" size={15} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function FinderResults({
  state,
  connected,
}: {
  state: FinderState;
  connected: boolean;
}): JSX.Element {
  const {
    detail,
    group,
    resetCategory,
    results,
    scope,
    list,
    handleKey,
    selected,
    setPointer,
    setActiveKey,
    activate,
    query,
    ready,
    setScope,
    back,
    choose,
  } = state;
  return (
    <div className="find-work" data-detail={detail}>
      <section className="find-list-pane" aria-label="Coincidencias">
        <div className="find-list-title">
          {group ? (
            <button type="button" onClick={resetCategory}>
              <Icon name="back" size={14} />
              {group}
            </button>
          ) : (
            <strong>Resultados</strong>
          )}
          <span aria-live="polite">
            {results.length}
            {results.length === 1 ? ' coincidencia' : ' coincidencias'}
          </span>
        </div>
        <div
          key={scope + '-' + (group ?? '')}
          id="finder-results"
          ref={list}
          className="find-list finder-results"
          data-searching="true"
          role="listbox"
          aria-label="Resultados"
          onKeyDown={handleKey}
        >
          {results.map((hit, index) => (
            <button
              type="button"
              role="option"
              aria-selected={selected?.key === hit.key}
              key={hit.key}
              id={'finder-hit-' + index}
              data-result={index}
              data-kind={hit.kind}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') {
                  setPointer(true);
                  setActiveKey(hit.key);
                }
              }}
              onFocus={() => setActiveKey(hit.key)}
              onClick={(event) => activate(hit, event.detail)}
            >
              <Icon name={hit.icon} size={17} />
              <span>
                <strong>
                  <Marked text={hit.label} query={query} />
                </strong>
                <small>
                  {hit.kind} · {hit.preview?.context ?? hit.group ?? hit.detail}
                </small>
              </span>
            </button>
          ))}
        </div>
        {!results.length && (
          <div className="find-no-results">
            <h3>{!ready && connected ? 'Buscando…' : 'Sin coincidencias'}</h3>
            <p>
              {scope === 'all'
                ? 'Prueba con una palabra del título, la pregunta o la respuesta.'
                : 'Puedes buscar en Todo Luxy o cambiar las palabras.'}
            </p>
            {scope !== 'all' && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setScope('all');
                  resetCategory();
                }}
              >
                Buscar en Todo Luxy
              </button>
            )}
          </div>
        )}
      </section>
      {selected && (
        <FinderPreview hit={selected} query={query} back={back} open={() => choose(selected)} />
      )}
    </div>
  );
}

export function WorkspaceFinder(props: FinderProps): JSX.Element {
  const { keyboard, close, connected } = props;
  const state = useFinder(props);
  const {
    input,
    detail,
    back,
    pointer,
    setPointer,
    home,
    selected,
    position,
    query,
    handleKey,
    setQuery,
    setActiveKey,
    setDetail,
    setGroup,
    scope,
    setScope,
    resetCategory,
    recordStatus,
    error,
    setRetry,
    retry,
  } = state;
  return (
    <StudioDialog
      className={'workspace-finder find-shell' + (keyboard ? ' finder--instant' : '')}
      labelledBy="finder-title"
      initialFocus={input}
      onCancel={() => {
        if (detail) back();
        else close();
      }}
    >
      <div
        className="find-surface"
        data-detail={detail}
        data-pointer={pointer}
        onPointerDownCapture={() => setPointer(true)}
        onKeyDownCapture={() => setPointer(false)}
      >
        <header className="find-head">
          <h2 id="finder-title">Explorar Luxy</h2>
          <button
            type="button"
            className="flow-icon"
            aria-label="Cerrar explorador"
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="find-controls">
          <div className="finder-input">
            <Icon name="search" size={20} />
            <input
              ref={input}
              type="search"
              role={home ? 'searchbox' : 'combobox'}
              aria-label="Buscar una acción, una pregunta o un proyecto"
              aria-expanded={!home ? true : undefined}
              aria-autocomplete={!home ? 'list' : undefined}
              aria-controls="finder-results"
              aria-activedescendant={!home && selected ? 'finder-hit-' + position : undefined}
              placeholder="Acciones, preguntas o proyectos…"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onKeyDown={handleKey}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveKey('');
                setDetail(false);
                setGroup(null);
              }}
            />
          </div>
          <label className="find-scope">
            Buscar en
            <select
              value={scope}
              onChange={(event) => {
                const next = finderScopes.find(([value]) => value === event.target.value);
                if (next) {
                  setScope(next[0]);
                  resetCategory();
                }
              }}
            >
              {finderScopes.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {home ? (
          <FinderHome state={state} />
        ) : (
          <FinderResults state={state} connected={connected} />
        )}
        {recordStatus && (
          <div className="find-status" role={error ? 'alert' : 'status'}>
            {recordStatus}
            {error && (
              <>
                {' '}
                · {error}{' '}
                <button
                  type="button"
                  className="btn btn--quiet"
                  onClick={() => setRetry(retry + 1)}
                >
                  Reintentar
                </button>
              </>
            )}
          </div>
        )}
        <footer className="find-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> elegir
          </span>
          <span>
            <kbd>Intro</kbd> abrir
          </span>
          <span>
            <kbd>Esc</kbd> volver
          </span>
        </footer>
      </div>
    </StudioDialog>
  );
}
