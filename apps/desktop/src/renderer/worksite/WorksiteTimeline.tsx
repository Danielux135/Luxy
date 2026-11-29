import { useId, type JSX } from 'react';
import type { WorksiteFrame } from '@luxy/shared';
import { eventTime, frameNames, shortTime } from './worksite-model.js';

interface Props {
  frames: WorksiteFrame[]; index:number; playing:boolean; following:boolean; live:boolean;
  go:(index:number)=>void; play:()=>void; follow:()=>void;
}

export function WorksiteTimeline({frames,index,playing,following,live,go,play,follow}: Props): JSX.Element {
  const id=useId(), frame=frames[index], first=frames[0];
  if(!frame || !first) return <p className="ws-timeline-empty">Aún no se ha registrado ningún instante.</p>;
  return <section className="ws-timeline" aria-label="Reproducción del trabajo" data-kind={frame.kind}>
    <div className="ws-time-event"><span className="ws-event-kind"><i/>{frameNames[frame.kind]}</span>
      <p aria-live={playing || following && live ? 'off':'polite'}>{frame.label}</p><time dateTime={frame.at}>{shortTime(frame.at)}</time></div>
    <div className="ws-scrub-row">
      <button type="button" className="ws-play" disabled={frames.length<2} onClick={play}
        aria-label={playing?'Pausar recorrido':'Reproducir recorrido'} title={playing?'Pausar recorrido':'Reproducir recorrido'}>
        {playing?<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3h3v10H4zm5 0h3v10H9z"/></svg>:<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5 14 8 4 13.5z"/></svg>}</button>
      <div className="ws-track">
        <div className="ws-steps" aria-hidden="true">{frames.map((item,i)=><i key={i} data-kind={item.kind} data-past={i<=index} style={{left:(frames.length===1?0:i*100/(frames.length-1))+'%'}}/>)}</div>
        <label htmlFor={id} className="ws-sr">Recorrer instantes del trabajo</label>
        <input id={id} type="range" min={0} max={Math.max(0,frames.length-1)} step={1} value={index} disabled={frames.length<2}
          aria-valuetext={(index+1)+' de '+frames.length+'. '+frameNames[frame.kind]+'. '+frame.label+' '+shortTime(frame.at)}
          onChange={e=>go(Number(e.target.value))}/>
      </div>
      <span className="ws-elapsed" title="Tiempo desde el inicio">{eventTime(first.at,frame.at)}</span>
    </div>
    <div className="ws-time-actions"><button type="button" aria-label="Instante anterior" title="Instante anterior" disabled={index<=0} onClick={()=>go(index-1)}>‹</button>
      <label><span className="ws-sr">Ir a un instante</span><select value={index} onChange={e=>go(Number(e.target.value))}>
        {frames.map((item,i)=><option key={i} value={i}>{i+1} de {frames.length} · {frameNames[item.kind]} · {item.label}</option>)}</select></label>
      <button type="button" aria-label="Instante siguiente" title="Instante siguiente" disabled={index>=frames.length-1} onClick={()=>go(index+1)}>›</button>
      <button type="button" className="ws-follow" data-follow={following&&live} disabled={following&&index===frames.length-1} onClick={follow}>
        {live ? following?'Siguiendo en vivo':'Seguir en vivo' : 'Ir al final'}</button></div>
  </section>;
}
