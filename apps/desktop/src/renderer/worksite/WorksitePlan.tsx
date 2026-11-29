import { useId, useMemo, useRef, useState, type JSX, type KeyboardEvent, type PointerEvent } from 'react';
import type { WorksiteFrame } from '@luxy/shared';
import { arrangeDistricts, fileHeight, outline, projection, type Plot } from './worksite-geometry.js';
import type { FileMoment } from './worksite-model.js';

interface Props {
  files: FileMoment[];
  frame: WorksiteFrame | undefined;
  selected: string;
  onSelect: (path: string) => void;
}

type Project = ReturnType<typeof projection>;
const initialBearing = 38;

function volume(project: Project,x:number,y:number,w:number,d:number,z:number) {
  return [project(x,y,z),project(x+w,y,z),project(x+w,y+d,z),project(x,y+d,z)];
}

function Building({plot, project, selected, highlighted, onSelect}: {
  plot: Plot; project: Project; selected:boolean; highlighted:boolean; onSelect:(path:string)=>void;
}): JSX.Element {
  const {file,x,y,width:w,depth:d}=plot;
  const h=fileHeight(file);
  const base=volume(project,x,y,w,d,0), top=volume(project,x,y,w,d,h);
  const sides = base.flatMap((a,i) => {
    const j=(i+1)%4, b=base[j]!;
    if(b.x>=a.x) return [];
    return [{i,j,a,b}];
  });
  const tone=file.failed?'error':file.change && file.change.patch!==''?'edit':file.read?'read':'still';
  const center=project(x+w/2,y+d/2,h);
  function choose(){onSelect(file.path);}
  return <g className="ws-building" data-path={file.path} data-tone={tone} data-selected={selected} data-current={highlighted}
    role="button" tabIndex={selected ? 0 : -1} aria-label={'Inspeccionar '+file.path} aria-pressed={selected}
    onClick={choose} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose();}}}>
    <title>{file.path}</title>
    <path className="ws-shadow" d={outline(volume(project,x+3,y+4,w,d,-1))}/>
    <path className="ws-socket" d={outline(volume(project,x-1.8,y-1.8,w+3.6,d+3.6,.2))}/>
    {sides.map(side=><g key={side.i}>
      <path className={'ws-wall ws-wall--'+(side.i%2)} d={outline([side.a,side.b,top[side.j]!,top[side.i]!])}/>
      {Array.from({length:Math.max(1,Math.floor(h/8))},(_,floor)=>{
        const z=4+floor*7;
        const ax=side.a.x+(side.b.x-side.a.x)*.14, bx=side.a.x+(side.b.x-side.a.x)*.86;
        const ay=side.a.y+(side.b.y-side.a.y)*.14-z, by=side.a.y+(side.b.y-side.a.y)*.86-z;
        return <path key={floor} className="ws-window" d={outline([{x:ax,y:ay},{x:bx,y:by}],false)}/>;
      })}
    </g>)}
    <path className="ws-roof" d={outline(top)}/>
    <path className="ws-roof-inset" d={outline(volume(project,x+2.3,y+2.3,w-4.6,d-4.6,h+.2))}/>
    {file.path.endsWith('.md') ? <path className="ws-ridge" d={outline([
      project(x+3,y+3,h+.3),project(x+w-3,y+3,h+.3),project(x+w-3,y+d/2,h+3.5),project(x+3,y+d/2,h+3.5),
    ])}/> : file.path.includes('.test.') ? <path className="ws-ridge-lines" d={[4,7,10].map(offset=>
      outline([project(x+4,y+offset,h+.4),project(x+w-4,y+offset,h+.4)],false)).join(' ')}/>
      : <path className="ws-ridge" d={outline(volume(project,x+3,y+3,5,4,h+1.3))}/>}
    {file.read && !file.change && !file.failed && <path className="ws-light" d={outline([project(x+4,y+5,h+.3),project(x+w-4,y+5,h+.3)],false)}/>}
    {selected && <path className="ws-selection" d={outline(volume(project,x-3,y-3,w+6,d+6,1))}/>}
    {file.failed && <g className="ws-incident" transform={'translate('+center.x+' '+(center.y-1)+')'}>
      <path d="M0 0V-8 M-5 -8l5 -9 5 9z"/><path className="ws-incident-bang" d="M0 -14v2m0 1v.4"/>
    </g>}
  </g>;
}

export function WorksitePlan({files, frame, selected, onSelect}: Props): JSX.Element {
  const [bearing,setBearing]=useState(initialBearing);
  const [zoom,setZoom]=useState(1);
  const pointer=useRef<{id:number;x:number;start:number;dragged:boolean}|null>(null);
  const stopClick=useRef(false);
  const help=useId(), pattern=useId();
  const districts=useMemo(()=>arrangeDistricts(files),[files]);
  const project=projection(bearing);
  const plots=districts.flatMap(d=>d.plots).sort((a,b)=>project(a.x+a.width/2,a.y+a.depth/2).y-project(b.x+b.width/2,b.y+b.depth/2).y);
  const ground=districts.flatMap(d=>volume(project,d.x,d.y,d.width,d.depth,0));
  const left=Math.min(-24,...ground.map(p=>p.x)),right=Math.max(24,...ground.map(p=>p.x));
  const north=Math.min(-15,...ground.map(p=>p.y)),south=Math.max(15,...ground.map(p=>p.y));
  const span=right-left+24, height=south-north+74;
  const centerX=(left+right)/2,centerY=(north+south)/2-17;
  const selectedPlot=plots.find(plot=>plot.file.path===selected);
  const anchor=selectedPlot && project(selectedPlot.x+selectedPlot.width/2,selectedPlot.y+selectedPlot.depth/2,fileHeight(selectedPlot.file)+4);
  const current=frame?.path ?? frame?.changes?.[0]?.path;
  function key(event: KeyboardEvent<HTMLDivElement>){
    if(event.target instanceof HTMLButtonElement) return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight') {
      event.preventDefault();setBearing(value=>value+(event.key==='ArrowRight'?15:-15));
    } else if((event.key==='ArrowUp'||event.key==='ArrowDown')&&files.length) {
      event.preventDefault();const i=files.findIndex(f=>f.path===selected);onSelect(files[(i+(event.key==='ArrowDown'?1:-1)+files.length)%files.length]!.path);
    } else if(event.key==='Home') {event.preventDefault();setBearing(initialBearing);setZoom(1);}
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const drag=pointer.current;if(!drag||drag.id!==event.pointerId||event.buttons!==1) return;
    const dx=event.clientX-drag.x;
    if(Math.abs(dx)>5 && !drag.dragged){drag.dragged=true;event.currentTarget.setPointerCapture(event.pointerId);}
    if(drag.dragged)setBearing(drag.start+dx*.55);
  }
  function end(){stopClick.current=pointer.current?.dragged??false;pointer.current=null;}
  return <div className="ws-plan" data-kind={frame?.kind} onKeyDown={key}>
    <details className="ws-plan-guide"><summary>Leer el plano</summary>
      <p>Cada barrio agrupa una carpeta. Pulsa un edificio para inspeccionar su archivo.</p>
      <p>La luz indica lectura. La altura crece según las líneas añadidas y retiradas que se conocen. El rayado señala una prueba y el triángulo un fallo.</p>
      <p>Arrastra para girar. También puedes usar las flechas.</p>
    </details>
    <div className="ws-plan-controls" role="group" aria-label="Orientación de la maqueta">
      <button type="button" aria-label="Girar a la izquierda" title="Girar a la izquierda" onClick={()=>setBearing(v=>v-30)}>↶</button>
      <button type="button" className="ws-bearing" aria-label="Restablecer orientación y escala" title="Restablecer orientación y escala" onClick={()=>{setBearing(initialBearing);setZoom(1);}}>
        <i style={{transform:'rotate('+bearing+'deg)'}}/>{Math.round(((bearing%360)+360)%360)}°</button>
      <button type="button" aria-label="Girar a la derecha" title="Girar a la derecha" onClick={()=>setBearing(v=>v+30)}>↷</button>
      <button type="button" aria-label={zoom===1?'Acercar maqueta':'Ver toda la maqueta'} aria-pressed={zoom>1} title={zoom===1?'Acercar maqueta':'Ver toda la maqueta'}
        onClick={()=>setZoom(v=>v===1?1.23:1)}>{zoom===1?'+':'−'}</button>
    </div>
    <svg className="ws-model" viewBox={[centerX-span/2/zoom,centerY-height/2/zoom,span/zoom,height/zoom].join(' ')}
      role="group" tabIndex={0} aria-label="Maqueta tridimensional de archivos" aria-describedby={help}
      onPointerDown={e=>{if(e.button===0){pointer.current={id:e.pointerId,x:e.clientX,start:bearing,dragged:false};stopClick.current=false;}}}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onClickCapture={e=>{if(stopClick.current){stopClick.current=false;e.stopPropagation();}}}>
      <defs><pattern id={pattern} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
        <path className="ws-scan-stroke" d="M0 0V6"/></pattern></defs>
      {districts.map(d=>{
        const top=volume(project,d.x,d.y,d.width,d.depth,0),base=volume(project,d.x,d.y,d.width,d.depth,-3.5);
        return <g key={d.name} className="ws-block" aria-hidden="true">
          <path className="ws-bed" d={outline(base)}/>
          <path className="ws-block-top" d={outline(top)}/>
          <path className="ws-block-inset" d={outline(volume(project,d.x+3,d.y+3,d.width-6,d.depth-6,.1))}/>
          {frame?.kind==='test' && <path key={frame.at} className="ws-scan" fill={'url(#'+pattern+')'} d={outline(top)}/>}
        </g>;
      })}
      {plots.map(plot=><Building key={plot.file.path} plot={plot} project={project} selected={selected===plot.file.path} highlighted={current===plot.file.path} onSelect={onSelect}/>)}
      {districts.map(d=>{
        const front=volume(project,d.x,d.y,d.width,d.depth,0).sort((a,b)=>b.y-a.y)[0]!;
        return <text key={d.name} className="ws-map-label" x={front.x} y={front.y+8} aria-hidden="true">{d.name}</text>;
      })}
      {selectedPlot && anchor && <g className="ws-annotation" data-error={selectedPlot.file.failed} aria-hidden="true">
        <path d={outline([anchor,{x:anchor.x+5,y:anchor.y-8},{x:anchor.x+10,y:anchor.y-8}],false)}/>
        <foreignObject x={anchor.x+10} y={anchor.y-14} width={Math.max(24,Math.min(85,right+15-anchor.x))} height={14}>
          <span>{selected.split('/').at(-1)}</span>
        </foreignObject></g>}
    </svg>
    <p id={help} className="ws-sr">Cada barrio es una carpeta y cada edificio es un archivo. Las flechas izquierda y derecha giran el plano; arriba y abajo seleccionan archivos. Inicio restablece la vista.</p>
  </div>;
}
