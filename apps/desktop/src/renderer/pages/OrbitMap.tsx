import { useId, useRef, type JSX, type KeyboardEvent } from 'react';
import { ATLAS_LANES, type AtlasStation } from './project-atlas.js';
import { ORBIT_GEOMETRY, orbitPoint } from './orbit-layout.js';

const lanes = Object.keys(ORBIT_GEOMETRY) as AtlasStation['kind'][];
const meridians = [-60, -35, -13, 13, 35, 60];
const ticks = Array.from({ length: 60 }, (_, index) => index);
const grid = Array.from({ length: 5 }, (_, index) => index);

export function OrbitMap({ stations, columns, selected, project, onSelect, onStep }: {
  stations: AtlasStation[]; columns: number; selected: AtlasStation | null; project: string | null;
  onSelect: (id: string | null) => void; onStep: (delta: -1 | 1) => string | null;
}): JSX.Element {
  const id = useId().replaceAll(':', '');
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const target = selected ? orbitPoint(selected.kind, selected.column, columns) : null;
  function keys(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = onStep(event.key === 'ArrowRight' ? 1 : -1);
      if (next) buttons.current.get(next)?.focus({ preventScroll: true });
    }
    if (event.key === 'Escape') { event.preventDefault(); onSelect(null); }
  }
  return <div className="orbit-map" role="group" aria-label="Carta orbital de actividad" onKeyDown={keys}>
    <div className="orbit-map__camera" style={{ transform: target
      ? `translate(${(310 - target.x) * .022}%, ${(208 - target.y) * .032}%) scale(1.035)` : undefined }}>
      <svg className="orbit-ink" viewBox="0 0 620 408" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={id + 'globe'} cx="31%" cy="23%" r="79%">
            <stop offset="0" stopColor="var(--globe-lit)"/><stop offset=".35" stopColor="var(--globe-mid)"/>
            <stop offset=".79" stopColor="var(--globe-deep)"/><stop offset="1" stopColor="var(--globe-edge)"/>
          </radialGradient>
          <radialGradient id={id + 'field'}><stop offset="0" stopColor="var(--globe-mid)" stopOpacity=".27"/>
            <stop offset="1" stopColor="var(--globe-mid)" stopOpacity="0"/></radialGradient>
          <clipPath id={id + 'clip'}><circle cx="310" cy="208" r="48"/></clipPath>
        </defs>
        <ellipse cx="310" cy="208" rx="246" ry="163" fill={`url(#${id}field)`}/>
        <g className="orbit-graticule">
          <path d="M15 208H605 M310 7V400" strokeDasharray="2 8"/>
          <g transform="rotate(-18 310 208)">
            <ellipse cx="310" cy="208" rx="283" ry="168" strokeDasharray="1 5"/>
            {grid.map((i) => <path key={i} d={`M${75 + i * 114} 192v32 M294 ${59 + i * 74}h32`}/>)}
            {ticks.map((i) => {
              const a = i * Math.PI / 30;
              const len = i % 5 === 0 ? 7 : 3;
              return <path key={i} d={`M${310 + 283 * Math.cos(a)} ${208 + 168 * Math.sin(a)} l${len * Math.cos(a)} ${len * Math.sin(a)}`}/>;
            })}
          </g>
        </g>
        <g transform="rotate(-18 310 208)" className="orbit-tracks">
          {lanes.map((lane) => {
            const ring = ORBIT_GEOMETRY[lane];
            const occupied = stations.some((station) => station.kind === lane);
            return <g key={lane} data-lane={lane} data-occupied={occupied} data-muted={selected !== null && selected.kind !== lane}>
              <ellipse cx="310" cy="208" rx={ring.rx} ry={ring.ry} className="orbit-track"/>
              {occupied && <ellipse cx="310" cy="208" rx={ring.rx} ry={ring.ry} pathLength="1" className="orbit-trace"/>}
            </g>;
          })}
        </g>
        {target && <path key={selected?.id} className="orbit-bearing" pathLength="1" d={`M310 208 L${target.x} ${target.y}`}/>}
        <g className="orbit-globe">
          <circle cx="310" cy="208" r="54" className="orbit-globe__edge"/>
          <circle cx="310" cy="208" r="48" fill={`url(#${id}globe)`}/>
          <g clipPath={`url(#${id}clip)`} className="orbit-globe__etch" transform="rotate(-18 310 208)">
            {meridians.map((degree) => <ellipse key={degree} cx="310" cy="208" rx={Math.abs(degree) * .66} ry="48" transform={`rotate(${degree / 5} 310 208)`}/>)}
            {[-36, -20, 0, 20, 36].map((latitude) => <ellipse key={latitude} cx="310" cy={208 + latitude} rx={Math.sqrt(2304 - latitude ** 2)} ry="7"/>)}
          </g>
          <path d="M255 235 Q310 229 368 178" className="orbit-globe__rim"/>
        </g>
      </svg>
      {stations.map((station) => {
        const { x, y } = orbitPoint(station.kind, station.column, columns);
        const count = station.entries.length;
        const label = `${ATLAS_LANES[station.kind].label}, ${station.range}, ${count} ${count === 1 ? 'registro' : 'registros'}`;
        return <button key={station.id} type="button" className="atlas-stop orbit-node" data-lane={station.kind}
          ref={(button) => { if (button) buttons.current.set(station.id, button); else buttons.current.delete(station.id); }}
          aria-label={label} title={label} aria-pressed={selected?.id === station.id}
          style={{ left: x * 100 / 620 + '%', top: y * 100 / 408 + '%' }}
          data-align={x > 440 ? 'end' : x < 180 ? 'start' : 'center'}
          onClick={() => onSelect(selected?.id === station.id ? null : station.id)}><span>{count}</span>
          <small aria-hidden="true" className="orbit-tip">{ATLAS_LANES[station.kind].label} · {station.range}</small>
        </button>;
      })}
    </div>
    <span className="orbit-map__project">{project ?? 'Sin proyecto'}<i aria-hidden="true"/></span>
  </div>;
}
