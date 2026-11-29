import { memo, useId, useMemo, useRef, type JSX, type PointerEvent } from 'react';
import { nearestSpectrumTurn, type spectrumData, type SpectrumTurn } from './lens-spectrum.js';

type Series = ReturnType<typeof spectrumData>;
type Pick = (turn: SpectrumTurn, role?: 'user' | 'assistant') => void;

const WIDTH = 800;
const HEIGHT = 128;
const MID = 64;
const MARGIN = 16;
const span = WIDTH - MARGIN * 2;

const Facet = memo(function Facet({ x, width, end, bottom, found, selected }: {
  x: number; width: number; end: number; bottom: boolean; found: boolean; selected: boolean;
}): JSX.Element {
  const depth = Math.min(width * .13, 4.4);
  const sign = bottom ? 1 : -1;
  const origin = MID + 2 * sign;
  const amplitude = end - origin;
  const edge = Math.min(3, Math.abs(amplitude)*.1) * sign;
  // la cresta tiene el mismo molde para todos: únicamente la altura representa el texto.
  const ridge = [[.02,.05],[.09,.29],[.22,.37],[.30,.67],[.43,.74],[.57,1],[.65,.79],[.76,.73],[.86,.38],[.97,.23]] as const;
  const front = ridge.map(([u,v]) => [x + u*width, origin + v*amplitude]);
  const back = front.map(([u,v]) => [u! + depth,v! + edge]);
  const line = (points: readonly number[][]) => points.map(point => point.join(',')).join(' ');
  const foot = origin - sign;
  const contours = [.24,.46,.68].map(level => {
    const profile = ridge.map(([u,v]) => [x+u*width, origin+(.10+level*.90)*v*amplitude]);
    return 'M'+line(profile);
  }).join('');
  return <g className={bottom ? 'tl-response-bar' : 'tl-question-bar'} data-found={found} data-selected={selected}>
    <polygon className="tl-cap" points={line([...front,...[...back].reverse()])} />
    <polygon className="tl-front" points={line([[x,foot],...front,[x+width,foot]])} />
    <polygon className="tl-cheek" points={line([front[5]!,...front.slice(6),[x+width,foot],[x+width*.76,foot]])} />
    <polygon className="tl-edge" points={line([front[9]!,back[9]!,[x+width+depth,foot+edge],[x+width,foot]])} />
    <path className="tl-terraces" d={contours} />
    <polyline className="tl-ridgeline" points={line(front)} />
    {found && <path className="tl-hit-pin" d={`M${x+width*.5-2.7} ${bottom?123.5:4.5}l2.7 -2.7 2.7 2.7 -2.7 2.7z`} />}
  </g>;
});

const SpectrumBars = memo(function SpectrumBars({ series, searching, activeColumn, role }: {
  series: Series; searching: boolean; activeColumn: number; role: 'user'|'assistant'|undefined;
}) {
  const step = span / series.columns.length;
  const width = Math.min(104, step * .83);
  function height(length: number): number {
    return length && 2 + 49 * (length / series.maximum);
  }
  return <>{series.columns.map((column, i) => {
    const x = MARGIN + step * (i + .5) - width / 2;
    return <g key={i}>
      {column.user > 0 && <Facet x={x} width={width} end={MID - 2 - height(column.user)} bottom={false}
        found={searching && column.userMatch} selected={activeColumn===i && role==='user'} />}
      {column.assistant > 0 && <Facet x={x} width={width} end={MID + 2 + height(column.assistant)} bottom
        found={searching && column.assistantMatch} selected={activeColumn===i && role==='assistant'} />}
    </g>;
  })}</>;
});

export function ThreadSpectrum({ series, current, currentRole, searching, onPick }: {
  series: Series; current: string | undefined; currentRole: 'user'|'assistant'|undefined; searching: boolean; onPick: Pick;
}): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  const dragging = useRef<number | null>(null);
  const pattern = useId();
  const { turns } = series;
  const activeIndex = turns.findIndex(turn => turn.id === current);
  const activeTurn = turns[activeIndex];
  const valid = useMemo(() => turns.filter(turn => turn.hits.length), [turns]);
  const position = turns.length ? MARGIN + span * (activeIndex + .5) / turns.length : MARGIN;
  const pickAt = (event: PointerEvent<HTMLInputElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const positionX = (event.clientX - box.left) / box.width;
    const positionY = (event.clientY - box.top) / box.height;
    const requested = Math.floor((positionX * WIDTH - MARGIN) / span * turns.length);
    const target = nearestSpectrumTurn(turns, requested);
    if (target) onPick(target, positionY > .5 ? 'assistant' : 'user');
  };
  const numbering = turns.length ? turns[0]!.number + '–' + turns[turns.length - 1]!.number : '';
  return <div className="tl-instrument">
    <div className="tl-rail-caption"><span><i className="tl-upper-key" />Tus mensajes</span>
      {activeTurn && <strong>Turno {activeTurn.number}</strong>}</div>
    <div className="tl-field">
      <svg className="tl-glass" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><pattern id={pattern} width="32" height="16" patternUnits="userSpaceOnUse">
          <path d="M32 0H0v16" className="tl-graticule" />
          <circle cx="16" cy="8" r=".65" className="tl-grain" />
        </pattern></defs>
        <rect width={WIDTH} height={HEIGHT} fill={`url(#${pattern})`} />
        <path d={`M0 ${MID}H${WIDTH}`} className="tl-horizon" />
        <SpectrumBars series={series} searching={searching} role={currentRole}
          activeColumn={turns.length ? Math.floor(activeIndex * series.columns.length / turns.length) : -1} />
        {activeTurn && <g className="tl-headstock" style={{ transform: `translateX(${position}px)` }}>
          <path d="M-9 0H9V128H-9z" className="tl-beam" />
          <path d="M0 3V125" className="tl-needle" />
          <path d="M-5 0H5L0 6zM-4 128H4L0 123z" className="tl-tip" />
        </g>}
      </svg>
      <input ref={field} className="tl-scrub" type="range" aria-label="Recorrer turnos del hilo" aria-describedby={pattern + '-guide'}
        aria-valuetext={activeTurn ? 'Turno ' + activeTurn.number : 'Sin resultados'}
        min={0} max={Math.max(turns.length - 1, 0)} step={1} value={Math.max(activeIndex, 0)} disabled={!valid.length}
        onChange={event => { const target = nearestSpectrumTurn(turns, Number(event.target.value)); if (target) onPick(target); }}
        onKeyDown={event => {
          const index = valid.findIndex(t => t.id === current);
          const offsets: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };
          const offset = offsets[event.key];
          if (offset === undefined && event.key !== 'Home' && event.key !== 'End') return;
          event.preventDefault();
          const indexNext = event.key === 'Home' ? 0 : event.key === 'End' ? valid.length - 1 : index + (offset ?? 0);
          const target = valid[Math.max(0, Math.min(valid.length - 1, indexNext))];
          if (target) onPick(target);
        }}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          field.current?.focus({ preventScroll: true });
          dragging.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId);
          pickAt(event);
        }}
        onPointerMove={event => { if (event.pointerId === dragging.current) pickAt(event); }}
        onLostPointerCapture={() => { dragging.current = null; }}
        onPointerUp={() => { dragging.current = null; }}
        onPointerCancel={() => { dragging.current = null; }} />
    </div>
    <div className="tl-rail-caption"><span><i className="tl-lower-key" />Respuestas</span>
      {searching && <span className="tl-match-key">◆ Mensaje coincidente</span>}
      <span>{series.columns.length < turns.length ? 'Máximos por tramo · ' : ''}Turnos {numbering || '—'}</span></div>
    <div className="tl-guide" id={pattern + '-guide'}>Arrastra la aguja para leer. La altura indica la longitud del texto.</div>
  </div>;
}
