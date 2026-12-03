import { useEffect, useMemo, useState, type JSX } from 'react';
import type { WorksiteRecording } from '@luxy/shared';
import { Icon } from '../ui/Icon.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import { consecutiveReads, eventPath, pathsAt } from './worksite-model.js';
import { MAP_PAGE_SIZE } from './worksite-geometry.js';
import { WorksitePlan } from './WorksitePlan.js';
import { WorksiteInspector } from './WorksiteInspector.js';
import { WorksiteTimeline } from './WorksiteTimeline.js';
import './worksite.css';

interface Props {
  recording: WorksiteRecording;
  live:boolean;
  sample?:boolean;
  canDecide:boolean;
  busy:boolean;
  decide:(action:'commit'|'discard')=>void;
  notice?:string;
  jobLabel?:string;
  reviewId?:string | null;
}

export function Worksite({recording,live,sample=false,canDecide,busy,decide,notice,jobLabel,reviewId}:Props): JSX.Element {
  const {frames}=recording;
  const last=frames.length-1;
  const [position,setPosition]=useState<number|null>(()=>{
    if(!sample) return null;
    const issue=frames.findIndex(frame=>frame.kind==='error');
    return issue<0?0:issue;
  });
  const [pinned,setPinned]=useState('');
  const [playing,setPlaying]=useState(false);
  const index=position===null?last:Math.min(position,last);
  const frame=frames[index];
  const files=useMemo(()=>pathsAt(recording,index),[recording,index]);
  const recent=useMemo(()=>{
    for(let i=index;i>=0;i--){const path=eventPath(frames[i]);if(path)return path;}
    return '';
  },[frames,index]);
  const selected=files.find(file=>file.path===pinned)||files.find(file=>file.path===recent)||files[0];
  const pageIndex=Math.floor(Math.max(0,files.findIndex(file=>file.path===selected?.path))/MAP_PAGE_SIZE);
  const pages=Math.ceil(files.length/MAP_PAGE_SIZE);
  const page=useMemo(()=>files.slice(pageIndex*MAP_PAGE_SIZE,(pageIndex+1)*MAP_PAGE_SIZE),[files,pageIndex]);
  const canReview=!sample && canDecide && !live && index===last && index>=0;
  function go(next:number){setPlaying(false);setPosition(Math.max(0,Math.min(last,next)));}
  function follow(){setPlaying(false);setPosition(null);setPinned('');}
  function play(){
    if(playing){setPlaying(false);return;}
    if(index>=last)setPosition(0);else setPosition(index);
    setPinned('');setPlaying(true);
  }
  useEffect(()=>{
    if(!playing)return;
    if(index>=last){setPlaying(false);return;}
    const timer=window.setTimeout(()=>setPosition(index+1),1050);
    return ()=>window.clearTimeout(timer);
  },[playing,index,last]);
  const scope=sample ? 'Las decisiones se habilitan en un trabajo real.'
    : live ? 'Podrás revisar el trabajo completo cuando termine.'
    : !canDecide ? 'Este trabajo no admite una decisión desde la obra.'
    : index!==last ? 'Vuelve al final para decidir sobre los cambios completos del trabajo.'
    : 'La decisión afecta a todos los archivos del trabajo.';
  const reads = consecutiveReads(frames,index);
  return <section className="ws" aria-label="Obra del trabajo">
    <header className="ws-head">
      <div><h2>La obra en directo</h2><p>{jobLabel && <>{jobLabel} · </>}{files.length} {files.length===1?'archivo en el plano':'archivos en el plano'} · {frames.length} {frames.length===1?'instante registrado':'instantes registrados'}</p></div>
      <span className="ws-recording" data-live={live}><i/>{sample?'Ejemplo':live?'En vivo':'Grabación'}</span>
    </header>
    {notice && <p className="ws-notice" role="status">{notice}</p>}
    {reads >= 3 && <p className="ws-notice">{reads} lecturas confirmadas seguidas sin edición registrada.</p>}
    <div className="ws-workbench">
      <div className="ws-stage">
        {files.length>0 ? <WorksitePlan files={page} frame={frame} selected={selected?.path??''} onSelect={setPinned}/>
          : <div className="ws-empty"><Icon name="folder" size={26}/><p>La grabación aún no identifica archivos.</p></div>}
        <div className="ws-map-key"><span><i data-tone="read"/>Lectura</span><span><i data-tone="edit"/>Edición</span>
          <span><i data-tone="test"/>Prueba</span><span><i data-tone="error"/>Fallo</span>
          {pages>1 && <div className="ws-page"><button type="button" aria-label="Grupo anterior de archivos" disabled={pageIndex<=0} onClick={()=>setPinned(files[(pageIndex-1)*MAP_PAGE_SIZE]!.path)}>‹</button>
            <span>Plano {pageIndex+1}/{pages}</span><button type="button" aria-label="Grupo siguiente de archivos" disabled={pageIndex+1>=pages} onClick={()=>setPinned(files[(pageIndex+1)*MAP_PAGE_SIZE]!.path)}>›</button></div>}
        </div>
      </div>
      <WorksiteInspector files={files} selected={selected} frames={frames} cursor={index} select={setPinned} go={go}/>
    </div>
    <WorksiteTimeline frames={frames} index={index} playing={playing} following={position===null} live={live} go={go} follow={follow} play={play}/>
    {(recording.limited||recording.catalogOmitted>0) && <p className="ws-notice">
      {recording.catalogOmitted>0?`El catálogo omite ${recording.catalogOmitted} archivos. `:''}{recording.limited?'La grabación conserva solo parte del recorrido.':''}</p>}
    <footer className="ws-review">{canReview && reviewId && <ButterflyPerch place="approval" job={reviewId}/>}<div><strong>Revisión del trabajo</strong><p>{scope}</p></div>
      <div><button type="button" disabled={!canReview||busy} onClick={()=>{if(canReview&&!busy)decide('discard');}}>Descartar trabajo</button>
        <button type="button" className="ws-apply" disabled={!canReview||busy} onClick={()=>{if(canReview&&!busy)decide('commit');}}>Aplicar cambios</button></div></footer>
  </section>;
}
