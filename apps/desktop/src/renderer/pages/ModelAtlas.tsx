import { useId, useMemo, useRef, useState, type JSX, type PointerEvent } from 'react';
import { atlasCamera, atlasCoordinates, atlasPoint, atlasScale, speedForAtlasRow, type AtlasPoint, type AtlasSpeeds } from './model-atlas.js';
import type { DirectoryRow } from './catalog-directory.js';
import type { CatalogOrigin } from '../useCatalog.js';
import { responseTime, when } from './evaluation-format.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import './model-atlas.css';

const initialBearing = 32;
const initialTilt = 30;
const clampTilt = (tilt: number) => Math.max(12, Math.min(40, tilt));
const number = new Intl.NumberFormat('es-ES', { maximumSignificantDigits: 4 });
const ticks = [0, .25, .5, .75, 1];
type Camera = ReturnType<typeof atlasCamera>;
function segment(project: Camera, from: [number, number, number], to: [number, number, number]): string {
  const a = project(...from), b = project(...to);
  return `M${a.x},${a.y}L${b.x},${b.y}`;
}

function AtlasPlot({ points, scale, current, select }: { points: AtlasPoint[]; scale: ReturnType<typeof atlasScale>; current: string | null; select: (id: string) => void }): JSX.Element {
  const [bearing, setBearing] = useState(initialBearing);
  const [tilt, setTilt] = useState(initialTilt);
  const drag = useRef<{ id: number; x: number; y: number; bearing: number; tilt: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const help = useId();
  const project = atlasCamera(bearing, tilt);
  const placed = points.flatMap(point => {
    const v = atlasCoordinates(point, scale);
    return v ? [{ point, pos: project(v.x, v.y, v.z), base: project(v.x, v.y, 0) }] : [];
  }).sort((a, b) => Number(a.point.id === current) - Number(b.point.id === current) || a.pos.depth - b.pos.depth);
  const missing = points.filter(point => !point.complete);
  const turn = (amount: number) => setBearing(old => (old + amount + 360) % 360);
  const center = () => { setBearing(initialBearing); setTilt(initialTilt); };
  function move(e: PointerEvent<SVGSVGElement>) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.moved && (Math.hypot(dx, dy) < 5 || (e.pointerType === 'touch' && Math.abs(dx) <= Math.abs(dy)))) return;
    if (!start.moved) { start.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
    skipClick.current = true; setBearing((start.bearing + dx * .6) % 360); setTilt(clampTilt(start.tilt - dy * .22));
  }
  function end(e: PointerEvent<SVGSVGElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
  return <div className="ma-map">
    <div className="ma-map-head"><span>Espacio de medidas</span><div role="group" aria-label="Giro del atlas">
      <button type="button" aria-label="Girar a la izquierda" onClick={() => turn(-20)}>↶</button>
      <button type="button" onClick={center}>Centrar</button>
      <button type="button" aria-label="Girar a la derecha" onClick={() => turn(20)}>↷</button>
    </div></div>
    <svg viewBox={missing.length ? '0 0 410 340' : '0 0 410 280'} role="group" tabIndex={0} aria-label="Nube tridimensional de modelos" aria-describedby={help}
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turn(e.key === 'ArrowLeft' ? -15 : 15); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setTilt(old => clampTilt(old + (e.key === 'ArrowUp' ? 4 : -4))); }
        else if (e.key === 'Home') { e.preventDefault(); center(); } }}
      onPointerDown={e => { if (!e.isPrimary || e.button !== 0) return; skipClick.current = false;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, bearing, tilt, moved: false }; }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onPointerLeave={e => { if (!drag.current?.moved) end(e); }}
      onClickCapture={e => { if (skipClick.current && e.detail !== 0) { skipClick.current = false; e.stopPropagation(); } }}>
      <g className="ma-grid" aria-hidden="true">{ticks.map(t => <path key={t} d={segment(project,[t,0,0],[t,1,0]) + segment(project,[0,t,0],[1,t,0])} />)}</g>
      {(['X','Y','Z'] as const).map((label, i) => {
        const target: [number,number,number] = [0,0,0]; target[i] = 1;
        const p = project(...target);
        return <g key={label} className="ma-axis" aria-hidden="true"><path d={segment(project,[0,0,0],target)} /><text x={p.x + 5} y={p.y - 5}>{label}</text></g>;
      })}
      {placed.map(({point, pos, base}) => <g key={point.id} className="ma-point" role="button" tabIndex={0}
        aria-pressed={point.id === current} aria-label={`Seleccionar ${point.id}`} onClick={() => select(point.id)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(point.id); } }}>
        <title>{point.id}</title><path d={`M${base.x},${base.y}L${pos.x},${pos.y}`} />
        <circle className="ma-target" cx={pos.x} cy={pos.y} r="13"/><circle className="ma-star" cx={pos.x} cy={pos.y} r={point.id === current ? 6 : 4.5}/>
      </g>)}
      {missing.length > 0 && <g className="ma-orbit">
        <path d="M25 266H385"/><text x="25" y="282">Órbita sin escala</text><ellipse cx="205" cy="310" rx="147" ry="16"/>
        {missing.map((p, i) => {
          const angle = (bearing / 180 + i * 2 / missing.length) * Math.PI;
          return <g key={p.id} role="button" aria-label={`Seleccionar ${p.id}, datos incompletos`} aria-pressed={current === p.id}
            tabIndex={-1} onClick={() => select(p.id)} transform={`translate(${205 + Math.cos(angle) * 147} ${310 + Math.sin(angle) * 16})`}>
            <title>{p.id} · Sin coordenadas completas</title><circle className="ma-target" r="10"/><circle className="ma-hollow" r="4.5"/>
          </g>;
        })}</g>}
    </svg>
    <p id={help}>Arrastra para girar e inclinar. Con teclado: ← → giran, ↑ ↓ inclinan e Inicio centra la vista.</p>
    {!placed.length && <p className="ma-empty">Ningún modelo de esta página reúne los tres datos.</p>}
    {missing.length > 0 && <div className="ma-rail" role="group" aria-label="Modelos sin coordenadas completas">
      <strong>Sin coordenadas completas</strong><p>Los círculos huecos no ocupan una posición en los ejes.</p>
      <div>{missing.map(p => <button key={p.id} type="button" aria-pressed={p.id === current} onClick={() => select(p.id)}>
        <i aria-hidden="true" />{p.id}</button>)}</div></div>}
  </div>;
}

function AtlasSheet({ point, origin, loading, error }: { point: AtlasPoint; origin: string; loading: boolean; error: string | null }): JSX.Element {
  const speed = point.speed;
  const catalog = point.catalogDate ? <small>{origin} · catálogo leído el <time dateTime={point.catalogDate}>{when(point.catalogDate)}</time></small> : <small>Sin declaración fechada de {origin}.</small>;
  return <section className="ma-sheet" aria-label={'Mediciones de ' + point.id} aria-live="polite">
    <span>Ficha del punto</span><h4>{point.id}</h4>
    <dl><div><dt>X · Velocidad efectiva</dt><dd>{speed ? `${number.format(speed.rate)} tokens/s` : 'Sin dato'}</dd>
      {speed ? <small>Laboratorio · {speed.shortId} · {speed.provider} · <time dateTime={speed.date}>{when(speed.date)}</time><br/>
        {speed.tokens} tokens de salida en {responseTime(speed.durationMs)}.</small> : <small>{loading ? 'Leyendo las mediciones…' : error ? 'Historial no disponible.' : 'Sin medición fechada atribuible en la muestra.'}</small>}</div>
      <div><dt>Y · Contexto que declara</dt><dd>{point.context === null ? 'Sin dato' : `${point.context.toLocaleString('es-ES')} tokens`}</dd>{catalog}</div>
      <div><dt>Z · Capacidades que declara</dt><dd>{point.capabilities ? `${point.capabilityCount}: ${point.capabilities.join(' · ')}` : 'Sin dato'}</dd>{catalog}
        {point.reasoning === false && <small>El origen declara «no» para razonamiento.</small>}
        {point.efforts.length > 0 && <small>Niveles declarados: {point.efforts.join(', ')}.</small>}</div></dl>
  </section>;
}

export function ModelAtlas({ rows, matches, pageRows, selected, select, origin, fetchedAt, providers, speeds, loading, error }: {
  rows: DirectoryRow[]; matches: DirectoryRow[]; pageRows: DirectoryRow[]; selected: string | null; select: (id: string) => void;
  origin: CatalogOrigin; fetchedAt: string | undefined; providers: readonly string[];
  speeds: AtlasSpeeds; loading: boolean; error: string | null;
}): JSX.Element {
  const all = useMemo(() => rows.map(row => atlasPoint(row, fetchedAt,
    loading || error ? null : speedForAtlasRow(row, providers, speeds))), [rows, providers, fetchedAt, speeds, loading, error]);
  const scale = useMemo(() => atlasScale(all), [all]);
  const index = useMemo(() => new Map(all.map(p => [p.id, p])), [all]);
  const shown = pageRows.flatMap(row => { const p = index.get(row.apiModel); return p ? [p] : []; });
  const solid = useMemo(() => matches.filter(row => index.get(row.apiModel)?.complete), [matches, index]);
  const point = shown.find(p => p.id === selected) ?? shown.find(p => p.complete) ?? shown[0];
  return <section className="model-atlas" aria-label="Atlas de modelos 3D">
    <header><div className="butterfly-heading"><h3>Atlas de modelos 3D</h3>
      <ButterflyPerch place="panel" scene={point?.id}/></div><p>{origin.displayName} · Modelos de la página actual. Un punto sólido tiene las tres coordenadas.</p>
      {!loading && !error && <p>{solid.length} de {matches.length} modelos del filtro tienen los tres datos.{' '}
        {solid[0] && !shown.some(p => p.complete) && <button type="button" className="btn btn--quiet" onClick={() => { if (solid[0]) select(solid[0].apiModel); }}>Ir a un punto sólido</button>}</p>}</header>
    {loading ? <p className="ma-status" role="status">Leyendo las mediciones de Laboratorio…</p> : <>
      {error && <p className="ma-status" role="alert">No se pudo consultar Laboratorio: {error}. Las declaraciones del catálogo siguen disponibles.</p>}
      {shown.length ? <div className="ma-layout"><AtlasPlot points={shown} scale={scale} current={point?.id ?? null} select={select}/>
        {point && <AtlasSheet point={point} origin={origin.displayName} loading={loading} error={error}/>}</div>
        : <p className="ma-status" role="status">Ningún modelo coincide con los filtros del directorio.</p>}
    </>}
    <details><summary>Cómo leer los ejes</summary><p>X: última prueba válida de rapidez en este equipo y proveedor, en tokens de salida por segundo de duración total, incluida la espera. No es velocidad de generación pura. Y: contexto declarado en tokens. Z: número de capacidades afirmativas, contando los alias conocidos una sola vez. No es una puntuación de calidad.</p>
      <p>X e Y usan escala logarítmica; Z es lineal. La escala se mantiene al filtrar y cambiar de página dentro del mismo origen. La ficha identifica el proveedor registrado en la ejecución, no certifica su URL histórica. Se usa la muestra de historial disponible, sin lanzar pruebas.</p></details>
  </section>;
}
