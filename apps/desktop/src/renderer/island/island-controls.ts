import type { IslandState } from '../../shared/island.js';

const activityCopy = {
  idle: { compact: 'Disponible', title: 'Isla de Luxy', action: 'Abrir Luxy' },
  work: { compact: 'Trabajo activo', title: 'Trabajo en curso', action: 'Ver trabajo' },
  remote: { compact: 'Sesión remota', title: 'Sesión remota', action: 'Ver sesión' },
  reply: { compact: 'Respuesta lista', title: 'Nueva respuesta', action: 'Ver respuesta' },
} satisfies Record<IslandState['activity'], { compact: string; title: string; action: string }>;

export function islandActivityCopy(activity: IslandState['activity']) {
  return activityCopy[activity];
}

/** una actualización del catálogo conserva la elección sólo mientras siga disponible. */
export function currentTarget(options: readonly string[], selected: string): string {
  if (!selected) return options[0] ?? '';
  return options.includes(selected) ? selected : '';
}
