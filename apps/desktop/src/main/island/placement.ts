import type { Rectangle } from 'electron';
import type { IslandActivity, IslandCorner, IslandMode, IslandPosition } from '../../shared/island.js';

const compactWidths: Record<IslandActivity, number> = { idle: 214, work: 254, remote: 240, reply: 232 };
const sizes = { peek: [356, 200], compose: [520, 570] } as const;

function travel(area: Rectangle, size: Pick<Rectangle, 'width' | 'height'>) {
  const dx = Math.max(0, area.width - size.width), dy = Math.max(0, area.height - size.height);
  const mx = Math.min(4, Math.floor(dx / 2)), my = Math.min(7, Math.floor(dy / 2));
  return { x: area.x + mx, y: area.y + my, dx: dx - 2 * mx, dy: dy - 2 * my };
}

function fraction(value: number): number { return Math.min(1, Math.max(0, value)); }

export function islandPosition(bounds: Rectangle, area: Rectangle, displayId: number): IslandPosition {
  const range = travel(area, bounds);
  return { displayId, x: range.dx ? fraction((bounds.x - range.x) / range.dx) : 0.5,
    y: range.dy ? fraction((bounds.y - range.y) / range.dy) : 0 };
}

const corners = {
  'top-left': { x: 0, y: 0 }, 'top-right': { x: 1, y: 0 },
  'bottom-left': { x: 0, y: 1 }, 'bottom-right': { x: 1, y: 1 },
} satisfies Record<IslandCorner, { x: number; y: number }>;

export function islandCorner(corner: IslandCorner, displayId: number): IslandPosition {
  return { displayId, ...corners[corner] };
}

export function islandPositionCorner(position: IslandPosition | null): IslandCorner | null {
  if (!position) return null;
  return (Object.keys(corners) as IslandCorner[]).find(key => corners[key].x === position.x && corners[key].y === position.y) ?? null;
}

export function islandBounds(mode: IslandMode, area: Rectangle, activity: IslandActivity,
  position?: Pick<IslandPosition, 'x' | 'y'> | null): Rectangle {
  const [w, h] = mode === 'compact' ? [compactWidths[activity], 46] as const : sizes[mode];
  const width = Math.max(1, Math.min(w, area.width - 8));
  const height = Math.max(1, Math.min(h, area.height - 12));
  const range = travel(area, { width, height });
  return { width, height, x: range.x + Math.round(range.dx * (position?.x ?? 0.5)),
    y: range.y + Math.round(range.dy * (position?.y ?? 0)) };
}
