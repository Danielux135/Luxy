import { describe, expect, it } from 'vitest';
import { compareReplay, measuredFirstText, replayStops, replayTime, type ReplayTrack } from './evaluation-replay.js';

const a: ReplayTrack = {slot:'A',model:'uno',first:300,end:1500};
const b: ReplayTrack = {slot:'B',model:'dos',first:450,end:1250};
describe('repetición de las mediciones de Laboratorio', () => {
  it('usa sólo el primer texto medido con el mismo reloj que el resultado, incluidos cero y el final exacto', () => {
    const read = (first: unknown, duration: unknown) => measuredFirstText({ firstOutputMs:first, durationMs:duration },1500);
    expect(read(0,1500)).toBe(0);
    expect(read(1500,1500)).toBe(1500);
    expect(read(1501,1500)).toBeNull();
    expect(read(500,1501)).toBeNull();
    for(const input of [undefined,null,'500',-1,1.4,Infinity]) expect(read(input,1500)).toBeNull();
    expect(measuredFirstText({},100)).toBeNull();
  });
  it('ordena ambas pistas por tiempo relativo y agrupa marcas simultáneas sin inventar lo que falta', () => {
    expect(replayStops([a,b])).toEqual([0,300,450,1250,1500]);
    expect(replayStops([a,{...b,first:null,end:a.end}])).toEqual([0,300,1500]);
    expect(replayStops([{...a,first:null,end:null}])).toEqual([0]);
  });
  it('conserva los milisegundos y distingue ausencia, empate y qué modelo tardó menos', () => {
    expect(replayTime(null)).toBe('Sin dato');expect(replayTime(0)).toBe('0 ms');
    expect(replayTime(1001)).toBe('1,001 s');
    expect(compareReplay([a,b],'first')).toBe('A tardó 150 ms menos en mostrar el primer texto.');
    expect(compareReplay([a,b],'end')).toBe('B tardó 250 ms menos en terminar.');
    expect(compareReplay([a,{...b,first:a.first}],'first')).toContain('lo mismo');
    expect(compareReplay([a,{...b,end:null}],'end')).toBeNull();
  });
});
