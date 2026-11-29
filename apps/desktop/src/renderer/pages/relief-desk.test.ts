import { describe, expect, it } from 'vitest';
import type { DeskOperation, threadTimeline } from './daily-desk.js';
import { reliefArchive, reliefDate, reliefDrawerPage, reliefSelection, reliefTurn } from './relief-desk.js';

const timeline: ReturnType<typeof threadTimeline> = { days: [], entries: [
  { id: 'same', turnId: 'recent', title: 'Hilo', project: 'ensayo', preview: 'Reciente', day: null, at: 2 },
  { id: 'same', turnId: 'earlier', title: 'Hilo', project: 'ensayo', preview: 'Anterior', day: null, at: 1 },
] };
const job = (index: number): DeskOperation => ({ key: String(index), title: 'Prueba ' + index, project: 'ensayo', state: 'Preparando',
  at: '2026-02-08', target: { page: 'jobs', id: String(index) } });

describe('elementos reales en el relieve de Inicio', () => {
  it('representa cada hilo una vez y retoma el último turno exacto', () => {
    const shelves = reliefArchive(timeline, { reviews: [], ongoing: [] });
    expect(shelves.map((shelf) => shelf.pieces)).toEqual([1, 0, 0]);
    expect(reliefSelection(shelves, null, null).item).toMatchObject({ detail: 'Reciente', target: { page: 'thread', id: 'same', turnId: 'recent' } });
  });
  it.each([0, 4, 5, 6, 100])('dibuja como máximo cinco de %i piezas y conserva el acceso a todas', (count) => {
    const jobs = Array.from({ length: count }, (_, i) => job(i));
    const shelves = reliefArchive(timeline, { reviews: [], ongoing: jobs });
    expect(shelves[2]?.pieces).toBe(Math.min(5, count));
    const selected = reliefSelection(shelves, 'tasks', String(count - 1));
    expect(selected.count).toBe(count);
    expect(selected.item?.target).toEqual(jobs.at(-1)?.target);
  });
  it('abre por id una aprobación que solo ha llegado al equipo', () => {
    const local: DeskOperation = { ...job(1), target: { page: 'approvals', id: 'local' } };
    const shelves = reliefArchive({ days: [], entries: [] }, { reviews: [local], ongoing: [] });
    expect(reliefSelection(shelves, null, null)).toMatchObject({ zone: 'reviews', item: { target: local.target } });
    expect(reliefSelection(shelves, 'threads', null)).toMatchObject({ zone: 'threads', item: null, count: 0 });
  });
  it('si se retira el registro seleccionado vuelve a una entrada disponible de la misma zona', () => {
    const shelves = reliefArchive(timeline, { reviews: [job(1), job(2)], ongoing: [] });
    expect(reliefSelection(shelves, 'reviews', 'old')).toMatchObject({ index: 0, count: 2, item: { key: '1' } });
    expect(reliefSelection([], null, 'old')).toMatchObject({ index: 0, count: 0, item: null });
  });
  it('despliega las fichas de cinco en cinco con destinos reales y retiene la última página parcial', () => {
    const shelves = reliefArchive(timeline, { reviews: [], ongoing: Array.from({ length: 12 }, (_, i) => job(i)) });
    const items = shelves[2]?.items ?? [];
    const middle = reliefDrawerPage(items, 7);
    expect(middle.rows.map((row) => row.key)).toEqual(['5', '6', '7', '8', '9']);
    expect(middle.previous?.key).toBe('0');
    expect(middle.next?.key).toBe('10');
    expect(reliefDrawerPage(items, 12)).toMatchObject({ start: 10, next: null, rows: [{key:'10'}, {key:'11'}] });
    expect(reliefDrawerPage([], 2)).toEqual({ rows: [], start: 0, next: null, previous: null });
  });
  it('muestra procedencia fechada y distingue una fecha ausente', () => {
    expect(reliefDate(new Date(2026, 1, 8, 12).getTime())).toMatch(/8.+feb.+2026/);
    expect(reliefDate(-Infinity)).toBe('Sin fecha');
  });
  it('separa clic, desplazamiento táctil y giro de cámara con límites en ambos ejes', () => {
    const origin = { yaw: 0, pitch: 0 };
    expect(reliefTurn(origin, 6, 0, false, false)).toBeNull();
    expect(reliefTurn(origin, 7, 0, false, false)?.yaw).toBeGreaterThan(0);
    expect(reliefTurn(origin, 8, 16, true, false)).toBeNull();
    expect(reliefTurn(origin, 16, 8, true, false)).toEqual({ yaw: 3.52, pitch: -1.28 });
    expect(reliefTurn(origin, 0, 3, true, true)?.pitch).toBeLessThan(0);
    expect(reliefTurn({ yaw: 20, pitch: 10 }, 1000, -600, false, true)).toEqual({ yaw: 38, pitch: 14 });
    expect(reliefTurn({ yaw: -20, pitch: -10 }, -1000, 600, false, true)).toEqual({ yaw: -38, pitch: -15 });
  });
});
