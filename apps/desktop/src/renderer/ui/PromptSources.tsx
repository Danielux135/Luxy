import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react';
import { Icon } from './Icon.js';
import { PromptEnvelope } from './PromptEnvelope.js';
import { promptHighlight, searchPromptLayers, selectedPromptLayer, type PromptLayer } from './prompt-source-search.js';
import { StudioDialog } from './StudioDialog.js';
import './prompt-sources.css';

export type { PromptLayer } from './prompt-source-search.js';

interface Props {
  mode: 'before' | 'after';
  layers: readonly PromptLayer[];
  onClose: () => void;
  onToggle?: ((id: string) => void) | undefined;
  initialQuery?: string | undefined;
  notice?: string | undefined;
  promptText?: string | undefined;
  loading?: boolean | undefined;
  error?: string | undefined;
}

const SourceText = memo(function SourceText({ text, match, label }: {
  text: string;
  match: ReturnType<typeof promptHighlight>;
  label: string;
}): JSX.Element {
  const viewport = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view) return;
    const hit = mark.current;
    view.scrollTop = hit ? hit.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop - 16 : 0;
  }, [text, match?.start, match?.end]);
  return <div className="ps-content" ref={viewport} role="region" aria-label={label} tabIndex={0}>
    {match ? <>{text.substring(0, match.start)}<mark ref={mark}>{text.substring(match.start, match.end)}</mark>{text.substring(match.end)}</> : text || 'La fuente está vacía.'}
  </div>;
});

function sourceCount(count: number): string {
  return count === 1 ? '1 fuente' : `${count} fuentes`;
}

function Receipt({ query, includedHits, includedCount, excludedHits }: {
  query: string; includedHits: number; includedCount: number; excludedHits: number;
}): JSX.Element {
  if (!query) return <p className="ps-receipt" role="status">{sourceCount(includedCount)} {includedCount === 1 ? 'incluida' : 'incluidas'} en el mensaje.</p>;
  return <p className="ps-receipt" role="status">
    La frase aparece en <strong>{includedHits} de {sourceCount(includedCount)} {includedCount === 1 ? 'incluida' : 'incluidas'}</strong>.
    {excludedHits > 0 && <span> Hay coincidencias en {sourceCount(excludedHits)} fuera del envío.</span>}
  </p>;
}

export function PromptSources({ mode, layers, onClose, onToggle, initialQuery = '', notice, promptText, loading, error }: Props): JSX.Element {
  const title = useId();
  const description = useId();
  const close = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [selection, setSelection] = useState<{ id: string; query: string }>();
  const [whole, setWhole] = useState(false);
  const search = useMemo(() => searchPromptLayers(layers, query), [layers, query]);
  const active = selectedPromptLayer(layers, selection?.query === search.needle ? selection.id : undefined, search.firstHit);
  const isWhole = (whole || !active) && promptText !== undefined;
  const fullMatch = useMemo(() => isWhole && promptText !== undefined ? promptHighlight(promptText, search.needle) : null, [promptText, isWhole, search.needle]);
  const select = (id: string) => { setSelection({ id, query: search.needle }); setWhole(false); };
  const before = mode === 'before';
  useLayoutEffect(() => {
    const viewport = list.current;
    const current = viewport?.querySelector<HTMLElement>('[data-selected="true"]');
    if (!viewport || !current) return;
    const row = current.getBoundingClientRect();
    const bounds = viewport.getBoundingClientRect();
    if (row.top < bounds.top) viewport.scrollTop += row.top - bounds.top;
    if (row.bottom > bounds.bottom) viewport.scrollTop += row.bottom - bounds.bottom;
  }, [active?.id, isWhole, loading, error]);
  return (
    <StudioDialog className="lx-prompt-sources" labelledBy={title} describedBy={description} initialFocus={close} onCancel={onClose}>
      <div className="ps-shell">
        <header className="ps-mast">
          <div>
            <span className="ps-kicker"><Icon name="models" size={15} />{before ? 'Composición del mensaje' : 'Petición preparada por Luxy'}</span>
            <h2 id={title}>{before ? 'Antes de enviar' : 'Ver fuentes'}</h2>
          </div>
          <button className="ps-close" type="button" ref={close} onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
        </header>
        <p className="ps-lead" id={description}>{before
          ? 'Abre una fuente para leer lo que aporta al mensaje que prepara Luxy.'
          : 'Busca una frase de la respuesta para ver si aparecía en el mensaje que preparó Luxy.'}</p>
        {notice && <p className="ps-notice">{notice}</p>}
        {loading ? <p role="status" className="ps-status">Preparando las fuentes…</p>
          : error ? <p role="alert" className="ps-status">{error}</p>
          : <>
            <div className="ps-workbench">
              <div className="ps-object">
                <div className="ps-figure-caption"><span>Contenido del sobre</span><Icon name="clips" size={16} /></div>
                <PromptEnvelope layers={layers} activeId={active?.id} onSelect={select} />
                <div className="ps-counter"><span className="ps-dot" />{search.includedCount} / {layers.length} {search.includedCount === 1 ? 'incluida' : 'incluidas'}</div>
              </div>
              <div className="ps-library">
                <div className="ps-find">
                  <Icon name="search" size={16} />
                  <input type="search" aria-label="Buscar una frase" placeholder="Buscar una frase…" value={query}
                    onChange={(event) => { setQuery(event.target.value); setSelection(undefined); }} />
                </div>
                <Receipt query={search.needle} includedHits={search.includedHits} includedCount={search.includedCount} excludedHits={search.hits.size - search.includedHits} />
                {layers.length > 0 ? <div className="ps-layer-list" ref={list} role="group" aria-label="Fuentes del mensaje">
                  {layers.map((layer, index) => {
                    const selected = active?.id === layer.id && !isWhole;
                    return <button type="button" key={layer.id} data-layer-id={layer.id} data-selected={selected}
                      data-included={layer.included} aria-pressed={selected} onClick={() => select(layer.id)}>
                      <span className="ps-index" data-tint={index % 3} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                      <span className="ps-row-text"><strong>{layer.label}</strong>
                        <small>{layer.included ? 'Incluida' : layer.optional ? 'Retirada' : 'Fuera por espacio'}{search.hits.has(layer.id) && <em> · Coincide</em>}</small></span>
                      <Icon name="chevron" size={14} />
                    </button>;
                  })}
                </div> : <p className="ps-no-layers">No hay fuentes disponibles para esta petición.</p>}
              </div>
            </div>
            {(active || promptText !== undefined) && <section className="ps-inspector">
              <header>
                <div><span className="ps-kicker">{isWhole ? 'Mensaje construido por Luxy' : 'Texto de la fuente'}</span>
                  <h3>{isWhole ? 'Texto completo' : active?.label}</h3></div>
                <div className="ps-tools">
                  {!isWhole && active && before && active.optional && onToggle && <button type="button" className="ps-toggle" onClick={() => onToggle(active.id)}>
                    <Icon name={active.included ? 'archive' : 'restore'} size={14} />{active.included ? 'Retirar del envío' : 'Volver a incluir'}
                  </button>}
                  {promptText !== undefined && active && <button type="button" className="ps-full" aria-pressed={isWhole} onClick={() => setWhole(!isWhole)}>
                    <Icon name={isWhole ? 'back' : 'logs'} size={14} />{isWhole ? 'Volver a la fuente' : 'Texto completo'}
                  </button>}
                </div>
              </header>
              {isWhole && <p className="ps-context-note">Este es el mensaje de Luxy. Las cabeceras y las instrucciones propias del transporte se gestionan por separado.</p>}
              {!isWhole && active?.detail && <p className="ps-context-note">{active.detail}</p>}
              <SourceText label={isWhole || !active ? 'Mensaje completo de Luxy' : active.label}
                text={isWhole || !active ? promptText ?? '' : active.text} match={isWhole ? fullMatch : active && search.hits.get(active.id) || null} />
            </section>}
          </>}
      </div>
    </StudioDialog>
  );
}
