import { useRef, useState, type JSX, type ReactNode } from 'react';
import { Icon } from './Icon.js';
import { selectedPassageText } from './ThreadQuoteText.js';
import { pointedResponsePhrase } from './response-phrase.js';

export function ResponseSourcesEntry({ children, inspect, pointable = true }: {
  children: ReactNode; inspect: (query: string, close: () => void) => ReactNode; pointable?: boolean;
}): JSX.Element {
  const [query, setQuery] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  return <>
    <div ref={body} className={pointable ? 'ps-pointable' : undefined} onClick={(event) => {
      if (!pointable || event.button !== 0 || window.getSelection()?.isCollapsed === false) return;
      const phrase = pointedResponsePhrase(event.currentTarget, event.target, event.clientX, event.clientY);
      if (phrase) { button.current?.focus({ preventScroll: true }); setQuery(phrase); }
    }}>{children}</div>
    <button ref={button} type="button" className="btn btn--quiet" aria-haspopup="dialog"
      title="Ver fuentes: pulsa una frase o selecciona las palabras que quieras contrastar"
      onMouseDown={(event) => event.preventDefault()} onClick={(event) => {
        const phrase = pointable && body.current ? selectedPassageText(body.current, window.getSelection()) : '';
        event.currentTarget.focus({ preventScroll: true }); setQuery(phrase);
      }}><Icon name="models" size={15} /> ¿Cómo sabe esto?</button>
    {query !== null && inspect(query, () => setQuery(null))}
  </>;
}