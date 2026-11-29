import { describe, expect, it } from 'vitest';
import type { AtlasStation } from './project-atlas.js';
import { ORBIT_GEOMETRY, orbitPoint, orbitProject, stepOrbit } from './orbit-layout.js';

describe('carta orbital de actividad', () => {
  it('sigue la prioridad en su proyecto incluso si otro hilo tiene el mismo identificador, y respeta la selección vigente', () => {
    const row = { id: 'mismo', title: 'Trabajo', detail: '', day: null, stamp: 0 };
    const projects = [{ alias: 'chat', entries: [{ ...row, kind: 'thread' as const }] },
      { alias: 'obra', entries: [{ ...row, kind: 'review' as const }] }];
    const target = { page: 'jobs' as const, id: 'mismo' };
    expect(orbitProject(projects, 'chat', target)?.alias).toBe('chat');
    expect(orbitProject(projects, 'eliminado', target)?.alias).toBe('obra');
    expect(orbitProject(projects, null, { page: 'approvals' })?.alias).toBe('chat');
    expect(orbitProject([], null, target)).toBeNull();
  });
  it.each([1, 2, 3, 4, 5, 6])('sitúa cada estación dentro del plano y separa los tres tipos con %i tramos', (columns) => {
    const points = [];
    for (const lane of Object.keys(ORBIT_GEOMETRY) as AtlasStation['kind'][]) {
      for (let column = 0; column < columns; column++) {
        const point = orbitPoint(lane, column, columns);
        expect(point.x).toBeGreaterThan(25);
        expect(point.x).toBeLessThan(595);
        expect(point.y).toBeGreaterThan(25);
        expect(point.y).toBeLessThan(380);
        points.push(point);
      }
    }
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(58);
    }
  });
  it('recorre en ambos sentidos, vuelve al principio y cambia de origen sin conservar una estación desaparecida', () => {
    const rows: AtlasStation[] = ['a', 'b'].map((id, column) => ({ id, column, kind: 'thread', range: '', entries: [] }));
    expect(stepOrbit(rows, null, -1)?.id).toBe('b');
    expect(stepOrbit(rows, 'b', 1)?.id).toBe('a');
    expect(stepOrbit(rows, 'a', -1)?.id).toBe('b');
    expect(stepOrbit(rows, 'otra', 1)?.id).toBe('a');
    expect(stepOrbit([], 'b', -1)).toBeNull();
  });
});
