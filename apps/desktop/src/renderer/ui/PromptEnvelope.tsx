import { type CSSProperties, type JSX } from 'react';
import type { PromptLayer } from './prompt-source-search.js';

interface Props {
  layers: readonly PromptLayer[];
  activeId: string | undefined;
  onSelect: (id: string) => void;
}

export function PromptEnvelope({ layers, activeId, onSelect }: Props): JSX.Element {
  // el sobre muestra hasta cuatro hojas legibles; la lista mantiene todas y la elegida siempre entra en el dibujo.
  const activeIndex = layers.findIndex((layer) => layer.id === activeId);
  const first = Math.max(0, activeIndex - 3);
  const visible = layers.slice(first, first + 4);
  return (
    <div className="ps-art">
      <div className="ps-art-grid" aria-hidden="true" />
      <div className="ps-assembly">
        <div className="ps-pocket-back" aria-hidden="true" />
        {visible.map((layer, index) => {
          const position = visible.length - index - 1;
          const style = { '--sheet-x': position * 12 + 'px', '--sheet-y': position * -19 + 'px',
            '--sheet-angle': (-10 + position * 3) + 'deg', '--sheet-depth': 2 + index } as CSSProperties;
          return (
            <button key={layer.id} type="button" tabIndex={-1} className="ps-sheet" style={style}
              data-tint={(first + index) % 3} data-included={layer.included} data-active={activeId === layer.id}
              onClick={() => onSelect(layer.id)} aria-label={layer.label} aria-pressed={activeId === layer.id}>
              <span className="ps-sheet-number" aria-hidden="true">{String(first + index + 1).padStart(2, '0')}</span>
              <span className="ps-etch" aria-hidden="true" />
            </button>
          );
        })}
        <div className="ps-pocket-front" aria-hidden="true"><i /><b /></div>
      </div>
    </div>
  );
}
