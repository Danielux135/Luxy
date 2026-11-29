import type { JSX } from 'react';
import type { WorksiteFrame } from '@luxy/shared';
import { frameForFile, shortTime, type FileMoment } from './worksite-model.js';
import { Icon } from '../ui/Icon.js';

interface Props {
  files: FileMoment[];
  selected: FileMoment | undefined;
  frames: WorksiteFrame[];
  cursor: number;
  select: (path:string)=>void;
  go: (index:number)=>void;
}

export function WorksiteInspector({files,selected,frames,cursor,select,go}: Props): JSX.Element {
  const path=selected?.path??'';
  const change=selected?.change;
  const previous=frameForFile(frames,path,cursor,-1);
  const next=frameForFile(frames,path,cursor,1);
  const recorded=selected?.lastEvent;
  return <aside className="ws-inspector" aria-label="Inspector del edificio">
    <div className="ws-inspector-head"><Icon name="folder" size={18}/><h3>Archivo</h3></div>
    <label className="ws-file-select"><span className="ws-sr">Inspeccionar archivo</span>
      <select value={path} disabled={!files.length} onChange={e=>select(e.target.value)}>
        {!files.length && <option value="">Sin archivos registrados</option>}
        {files.map(file=><option key={file.path} value={file.path}>{file.path}</option>)}
      </select></label>
    {selected && <>
      <div className="ws-evidence"><h4>Cambios hasta aquí</h4>
        {change && <div className="ws-counts" aria-label="Líneas respecto al inicio">
          {change.added!==null && <span className="ws-added">+{change.added}</span>}
          {change.removed!==null && <span className="ws-removed">−{change.removed}</span>}
        </div>}
      </div>
      {change?.patch ? <div className="ws-patch" role="region" aria-label={'Diferencia de '+path} tabIndex={0}>
        <code>{change.patch.split('\n').map((line,i)=>{
          const tone=line.startsWith('@@')?'hunk':line.startsWith('+')&&!line.startsWith('+++')?'add':line.startsWith('-')&&!line.startsWith('---')?'remove':'context';
          return <span key={i} data-tone={tone}>{line||' '}</span>;
        })}</code>
      </div> : <p className="ws-no-diff">{!change?'Este archivo aún no tiene una diferencia registrada en este instante.':change.patch===null?'La grabación indica un cambio, pero no conserva el texto de la diferencia.':'La diferencia guardada está vacía en este instante.'}</p>}
      {recorded!==null && recorded!==undefined && <p className="ws-last">Última señal del archivo a las {shortTime(frames[recorded]!.at)}.</p>}
      {(previous!==null || next!==null) && <div className="ws-file-history">
        <button type="button" disabled={previous===null} onClick={()=>{if(previous!==null)go(previous);}}>‹ Cambio anterior</button>
        <button type="button" disabled={next===null} onClick={()=>{if(next!==null)go(next);}}>Cambio siguiente ›</button></div>}
    </>}
  </aside>;
}
