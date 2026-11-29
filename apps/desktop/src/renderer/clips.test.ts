import { describe, expect, it } from 'vitest';
import { accessibleClips, addDeskClip, composeClips, MAX_DESK_CLIPS, moveDeskClip, type ClipSource } from './clips.js';
import { workspaceJob } from './workspace-job.fixture.js';

const source: ClipSource = { conversationId: 'thread', turnId: 'turn', jobId: 'source-one',
  threadTitle: 'Notas de diseño', question: '¿Qué cambiarías?', model: 'Modelo A', text: 'Primera idea.' };

describe('recortes de Studio', () => {
  it('acepta la selección, conserva la fuente y distingue dos respuestas con el mismo texto', () => {
    const first = addDeskClip([], { ...source, text: ' Primera idea. ' }, 'a').clips;
    expect(first[0]).toEqual({ ...source, id: 'a', shortened: false });
    expect(addDeskClip(first, source, 'b').clips).toBe(first);
    expect(addDeskClip(first, { ...source, text: '  ' }, 'c').clips).toBe(first);
    expect(addDeskClip(first, { ...source, jobId: 'two' }, 'd').clips).toHaveLength(2);
  });
  it('identifica el extracto cuando se supera su espacio y avisa al llenar la mesa', () => {
    const short = 'a '.repeat(549) + 'ab';
    expect(addDeskClip([], { ...source, text: short }, 'a').clips[0]?.shortened).toBe(false);
    const long = addDeskClip([], { ...source, text: short + ' palabra' }, 'b').clips[0];
    expect(long?.shortened).toBe(true);
    expect(long?.text.length).toBeLessThanOrEqual(1100);
    const full = Array.from({ length: MAX_DESK_CLIPS }, (_, i) => ({ ...source, id: String(i), text: String(i), shortened: false }));
    const overflow = addDeskClip(full, source, 'extra');
    expect(overflow.clips).toBe(full);
    expect(overflow.message).toContain('llena');
  });
  it('solo reutiliza fuentes que siguen asociadas a la misma pregunta y conversación', () => {
    const [clip] = addDeskClip([], source, 'a').clips;
    const jobs = [workspaceJob()];
    expect(accessibleClips([clip!], jobs)).toEqual([clip]);
    expect(accessibleClips([clip!], [])).toEqual([]);
    for (const stale of [{ turnId: 'otro' }, { conversationId: 'otro' }, { jobId: 'otro' }]) {
      expect(accessibleClips([{ ...clip!, ...stale }], jobs)).toEqual([]);
    }
  });
  it('respeta el orden elegido y atribuye las dos fuentes en el borrador', () => {
    const first = addDeskClip([], source, 'a').clips;
    const pair = addDeskClip(first, { ...source, text: 'Otra idea.', model: 'Modelo B' }, 'b').clips;
    expect(moveDeskClip(pair, 'a', -1)).toBe(pair);
    expect(moveDeskClip(pair, 'missing', 1)).toBe(pair);
    const moved = moveDeskClip(pair, 'b', -1);
    expect(moved.map((item) => item.id)).toEqual(['b','a']);
    expect(composeClips(moved)).toBe('[1] Notas de diseño · Modelo B\nOtra idea.\n\n[2] Notas de diseño · Modelo A\nPrimera idea.');
  });
});
