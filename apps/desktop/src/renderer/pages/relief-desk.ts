import { deskThreads, type DeskOperation, type threadTimeline } from './daily-desk.js';

export const RELIEF_ZONES = [
  { id: 'threads', label: 'Continuar hilos', action: 'Retomar hilo', empty: 'Aún no hay hilos activos.' },
  { id: 'reviews', label: 'Revisar cambios', action: 'Abrir revisión', empty: 'No hay cambios pendientes en la actividad cargada.' },
  { id: 'tasks', label: 'Tareas en curso', action: 'Ver tarea', empty: 'No hay tareas en curso en la actividad cargada.' },
] as const;
export type ReliefZone = typeof RELIEF_ZONES[number]['id'];
type Target = DeskOperation['target'] | { page: 'thread'; id: string; turnId: string };
type Item = { key: string; title: string; project: string; detail: string; at: number; target: Target };
type Shelf = { id: ReliefZone; items: Item[]; pieces: number };
const VISIBLE_PIECES = 5;

export function reliefArchive(timeline: ReturnType<typeof threadTimeline>, operations: { reviews: DeskOperation[]; ongoing: DeskOperation[] }): Shelf[] {
  const threads: Item[] = deskThreads(timeline, null).rows.map((row) => ({
    key: row.id, title: row.title, project: row.project, detail: row.preview, at: row.at,
    target: { page: 'thread', id: row.id, turnId: row.turnId },
  }));
  const operation = (row: DeskOperation): Item => ({ ...row, at: Date.parse(row.at), detail: row.state });
  const contents = { threads, reviews: operations.reviews.map(operation), tasks: operations.ongoing.map(operation) };
  return RELIEF_ZONES.map(({ id }) => ({ id, items: contents[id], pieces: Math.min(contents[id].length, VISIBLE_PIECES) }));
}

export function reliefSelection(shelves: Shelf[], requested: ReliefZone | null, key: string | null) {
  const shelf = shelves.find((item) => item.id === requested) ?? shelves.find((item) => item.items.length) ?? shelves[0];
  const index = Math.max(0, shelf?.items.findIndex((item) => item.key === key) ?? 0);
  return { zone: shelf?.id ?? 'threads', item: shelf?.items[index] ?? null, index, count: shelf?.items.length ?? 0 };
}

export function reliefDrawerPage(items: Item[], index: number) {
  const start = Math.floor(Math.max(0, Math.min(index, items.length - 1)) / VISIBLE_PIECES) * VISIBLE_PIECES;
  return { rows: items.slice(start, start + VISIBLE_PIECES), start,
    previous: items[start - VISIBLE_PIECES] ?? null, next: items[start + VISIBLE_PIECES] ?? null };
}

const shortStamp = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
export function reliefDate(stamp: number): string {
  return Number.isFinite(stamp) ? shortStamp.format(stamp) : 'Sin fecha';
}

/** el gesto horizontal conserva el desplazamiento vertical nativo de una pantalla táctil */
export function reliefTurn(start: { yaw: number; pitch: number }, dx: number, dy: number, touch: boolean, moving: boolean) {
  if (!moving && (Math.hypot(dx, dy) < 7 || (touch && Math.abs(dx) <= Math.abs(dy)))) return null;
  return { yaw: Math.max(-38, Math.min(38, start.yaw + dx * .22)), pitch: Math.max(-15, Math.min(14, start.pitch - dy * .16)) };
}
