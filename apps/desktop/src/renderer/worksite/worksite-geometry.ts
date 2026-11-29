import type { FileMoment } from './worksite-model.js';
import { neighborhood } from './worksite-model.js';

interface Point { x: number; y: number }
export interface Plot { file: FileMoment; x: number; y: number; width: number; depth: number }
export interface District { name: string; x: number; y: number; width: number; depth: number; plots: Plot[] }

export const MAP_PAGE_SIZE = 20;
const pitch = 0.52;

export function arrangeDistricts(files: FileMoment[]): District[] {
  const groups = new Map<string, FileMoment[]>();
  for (const file of files) {
    const name = neighborhood(file.path);
    const group = groups.get(name);
    if (group) group.push(file); else groups.set(name,[file]);
  }
  const districts: District[] = [...groups].map(([name,members]) => {
    const cols = Math.ceil(Math.sqrt(members.length));
    const rows = Math.ceil(members.length / cols);
    const width = 17 + cols * 23, depth = 20 + rows * 23;
    const plots = members.map((file,i) => ({
      file, x: 8 + (i % cols) * 23, y: 8 + Math.floor(i / cols) * 23, width: 17, depth: 16,
    }));
    return {name, x:0, y:0, width, depth, plots};
  });
  const across = Math.max(1, Math.ceil(Math.sqrt(districts.length)));
  const down = Math.ceil(districts.length / across);
  const colWidths = Array.from({length:across},(_,col)=>Math.max(0,...districts.filter((_,i)=>i%across===col).map(d=>d.width)));
  const rowDepths = Array.from({length:down},(_,row)=>Math.max(0,...districts.filter((_,i)=>Math.floor(i/across)===row).map(d=>d.depth)));
  const gutter=15;
  function offset(sizes: number[], slot: number): number {
    return -(sizes.reduce((a,b)=>a+b,0) + gutter*(sizes.length-1))/2 + sizes.slice(0,slot).reduce((a,b)=>a+b,0) + gutter*slot;
  }
  return districts.map((d,i)=>{
    const x=offset(colWidths,i%across), y=offset(rowDepths,Math.floor(i/across));
    return {...d,x,y,plots:d.plots.map(plot=>({...plot,x:x+plot.x,y:y+plot.y}))};
  });
}

export function projection(bearing: number) {
  const radians=bearing * Math.PI/180, c=Math.cos(radians), s=Math.sin(radians);
  return (x:number,y:number,z=0): Point => ({x:x*c-y*s, y:(x*s+y*c)*pitch-z});
}

export function outline(points: Point[], closed=true): string {
  return points.map((p,i)=>(i===0?'M':'L')+p.x.toFixed(2)+' '+p.y.toFixed(2)).join('')+(closed?'Z':'');
}

export function fileHeight(file: FileMoment): number {
  const change=file.change;
  if (!change || (change.added===null && change.removed===null)) return 12;
  const lines=(change.added??0)+(change.removed??0);
  return 12 + (lines ? Math.min(45,9+7*Math.log2(1+lines)) : 0);
}
