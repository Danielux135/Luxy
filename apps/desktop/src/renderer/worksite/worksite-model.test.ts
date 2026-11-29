import { describe, expect, it } from 'vitest';
import { consecutiveReads, eventPath, eventTime, frameForFile, neighborhood, pathsAt } from './worksite-model.js';
import { worksiteExample } from './worksite-example.js';

describe('el archivo en un instante de la obra', () => {
  it('cuenta las lecturas sin edición y vuelve a cero al observar una modificación', () => {
    const read = { at: '2026-01-01T12:00:00Z', kind: 'read' as const, path:'src/a.ts', label:'Lectura' };
    const frames = [read, {...read, kind:'phase' as const}, read, read, {...read,kind:'edit' as const},read];
    expect(consecutiveReads(frames,3)).toBe(3);
    expect(consecutiveReads(frames,4)).toBe(0);
    expect(consecutiveReads(frames,5)).toBe(1);
  });
  it('conserva la última diferencia conocida antes de la posición elegida y distingue falta de evidencia de un archivo limpio', () => {
    const path = 'src/units.ts';
    const start = pathsAt(worksiteExample,0).find(file => file.path === path);
    const edits = worksiteExample.frames.flatMap((frame, index) => frame.changes?.some(change => change.path === path) ? [index] : []);
    expect(start?.change).toBeNull();
    expect(edits.length).toBe(2);
    expect(eventPath(worksiteExample.frames[edits[0]!])).toBe(path);
    const first = pathsAt(worksiteExample,edits[0]!).find(file => file.path === path)?.change;
    expect(first?.patch).toContain('toFixed');
    const second = pathsAt(worksiteExample,edits[1]!).find(file => file.path === path)?.change;
    expect(second?.patch).not.toBe(first?.patch);
    expect(frameForFile(worksiteExample.frames,path,edits[1]!,-1)).toBe(edits[0]);
    expect(frameForFile(worksiteExample.frames,path,edits[0]!,1)).toBe(edits[1]);
  });
  it('no adelanta al pasado ficheros aparecidos en un evento posterior', () => {
    const late = {at:'2026-01-01T12:01:30Z',kind:'edit' as const,label:'Archivo nuevo',changes:[{path:'docs/new.md',patch:'',added:0,removed:0}]};
    const recording = {...worksiteExample, frames:[...worksiteExample.frames,late]};
    expect(pathsAt(recording,recording.frames.length-2).some(file=>file.path==='docs/new.md')).toBe(false);
    const file=pathsAt(recording,recording.frames.length-1).find(item=>item.path==='docs/new.md');
    expect(file?.change?.patch).toBe('');
    expect(neighborhood('docs/new.md')).toBe('docs');
    expect(neighborhood('main.ts')).toBe('Raíz');
    expect(eventTime('2026-01-01T12:00:00Z',late.at)).toBe('1:30');
  });
});
