import { useEffect, useMemo, useRef, useState, type CSSProperties, type JSX } from 'react';
import { compareReplay, replayStops, replayTime, type ReplayTrack } from '../evaluation-replay.js';
import { Icon } from '../ui/Icon.js';
import { useMotionPreference } from '../motion-preference.js';
import './evaluation-replay.css';

function Track({ track, maximum }: { track: ReplayTrack; maximum: number }): JSX.Element {
  const at = (ms: number): string => (maximum ? ms / maximum * 100 : 0) + '%';
  return <article className="replay-lane" data-slot={track.slot} aria-label={'Modelo ' + track.slot + ', ' + track.model}>
    <header><b>{track.slot}</b><strong>{track.model}</strong></header>
    <div className="replay-rail" aria-hidden="true">
      {track.end !== null && <>
        <i className="replay-run" style={{ width:at(track.end) }}/>
        <i className="replay-finish" style={{ left:at(track.end) }}/>
      </>}
      {track.first !== null && <i className="replay-first" style={{ left:at(track.first) }}/>}
      <i className="replay-needle"/>
    </div>
    <dl><div><dt>Primer texto</dt><dd>{replayTime(track.first)}</dd></div>
      <div><dt>Final</dt><dd>{replayTime(track.end)}</dd></div></dl>
  </article>;
}

export function EvaluationReplay({ tracks }: { tracks: readonly ReplayTrack[] }): JSX.Element {
  const stops = useMemo(() => replayStops(tracks), [tracks]);
  const maximum = stops.at(-1) ?? 0;
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const clock = useRef<{ at: number; from: number } | null>(null);
  const reduced = useMotionPreference() !== 'full';
  const stopAt = (time: number): void => {
    clock.current = null;
    setPlaying(false);
    setCursor(time);
  };
  const play = (): void => {
    if (playing) { stopAt(shown); return; }
    const from = shown === maximum ? 0 : shown;
    clock.current = { at: performance.now(), from };
    setCursor(from);
    setPlaying(true);
  };
  useEffect(() => {
    const start = clock.current;
    if (!playing || !start) return;
    let frame = 0, timer = 0;
    const update = (): void => {
      if (clock.current !== start) return;
      const now = Math.min(maximum, start.from + Math.max(0,Math.floor(performance.now() - start.at)));
      const previous = stops.filter((time) => time <= now).at(-1) ?? 0;
      setCursor(reduced ? previous : now);
      if (now === maximum) { clock.current = null; setPlaying(false); return; }
      if (reduced) {
        const next = stops.find((time) => time > now) ?? maximum;
        timer = window.setTimeout(update, Math.min(2_147_483_647, Math.max(1, next - now)));
      } else frame = window.requestAnimationFrame(update);
    };
    update();
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, [playing, reduced, stops, maximum]);
  const stopIndex = Math.max(0, stops.findIndex((time) => time > cursor) - 1);
  const index = cursor >= maximum ? stops.length - 1 : stopIndex;
  const shown = reduced ? stops[index]! : cursor;
  const previous = stops.filter((time) => time < shown).at(-1);
  const next = stops.find((time) => time > shown);
  const known = tracks.some((track) => track.end !== null);
  const comparisons = [compareReplay(tracks,'first'),compareReplay(tracks,'end')].filter(Boolean);
  const labels = tracks.flatMap((track) => [
    ...(track.first === stops[index] ? ['Primer texto '+track.slot] : []),
    ...(track.end === stops[index] ? ['Final '+track.slot] : []),
  ]);
  return <section className="evaluation-replay" aria-label="Cronología de la comparación"
    style={{ '--replay-position':(maximum ? shown/maximum*100 : 0)+'%' } as CSSProperties}>
    <header className="replay-head"><div><h3>Cronología de la comparación</h3>
      <p>Las dos pistas parten del inicio de su propia ejecución.</p></div>
      <div className="replay-clock"><output aria-live="off" aria-label="Tiempo del cursor">{known ? replayTime(shown) : 'Sin dato'}</output>
        {known && <small aria-live={playing ? 'off' : 'polite'}>{labels.join(' · ') || 'Inicio de las pistas'}</small>}</div></header>
    <div className="replay-tracks">
      {tracks.map((track) => <Track key={track.slot} track={track} maximum={maximum}/>)}
      {known && <div className="replay-axis" aria-label="Escala temporal"><span>0 ms</span><span>{replayTime(maximum)}</span></div>}
    </div>
    {known ? <>
      <label className="replay-scrub"><span>{reduced ? 'Hito del cursor' : 'Posición del cursor'}</span>
        <input type="range" min={0} max={reduced ? stops.length-1 : maximum} value={reduced ? index : shown}
          step={1} disabled={!maximum} aria-valuetext={replayTime(shown)}
          onChange={(event) => stopAt(reduced ? stops[Number(event.target.value)]! : Number(event.target.value))}/>
      </label>
      <div className="replay-controls">
        <button type="button" className="btn btn--primary" disabled={!maximum} onClick={play}>
          {playing ? 'Pausar' : shown === maximum && maximum > 0 ? 'Volver a reproducir' : 'Reproducir'}
        </button>
        <button type="button" className="btn" disabled={previous === undefined}
          onClick={() => {if(previous !== undefined) stopAt(previous);}}><Icon name="back" size={14}/> Hito anterior</button>
        <button type="button" className="btn" disabled={next === undefined}
          onClick={() => {if(next !== undefined) stopAt(next);}}>Hito siguiente <Icon name="chevron" size={14}/></button>
      </div>
    </> : <p className="replay-empty">Sin tiempos guardados para esta pareja.</p>}
    {comparisons.length > 0 && <p className="replay-difference">{comparisons.join(' ')}</p>}
  </section>;
}
