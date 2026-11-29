import type { IslandActivity, IslandMode } from '../../shared/island.js';

const compactWidths: Record<IslandActivity, number> = { idle: 214, work: 254, remote: 240, reply: 232 };
const sizes = { peek: [356, 200], compose: [520, 570] } as const;

export function islandBounds(mode: IslandMode, area: { x: number; y: number; width: number; height: number }, activity: IslandActivity) {
  const [w, h] = mode === 'compact' ? [compactWidths[activity], 46] as const : sizes[mode];
  const width = Math.max(1, Math.min(w, area.width - 8));
  const height = Math.max(1, Math.min(h, area.height - 12));
  return { width, height, x: area.x + Math.floor((area.width - width) / 2), y: area.y + Math.min(7, area.height - height) };
}
