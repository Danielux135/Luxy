import type { workbenchSpotlight } from './desk-priority.js';
import { atlasProject, type AtlasStation, type buildProjectAtlas } from './project-atlas.js';

type Projects = ReturnType<typeof buildProjectAtlas>['projects'];
type Destination = ReturnType<typeof workbenchSpotlight>['destination'];

export function orbitProject(projects: Projects, alias: string | null, target: Destination) {
  const picked = projects.find((project) => project.alias === alias);
  if (picked) return picked;
  const priority = projects.find((project) => project.entries.some((entry) => entry.id === target.id &&
    (entry.kind === 'thread' ? target.page === 'chat' : target.page === 'jobs')));
  return priority ?? atlasProject(projects, null);
}

export const ORBIT_GEOMETRY = {
  thread: { rx: 126, ry: 76, offset: -12, singleAngle: 148 },
  job: { rx: 192, ry: 113, offset: 18, singleAngle: -55 },
  review: { rx: 255, ry: 148, offset: -18, singleAngle: 25 },
} as const;

const tilt = -18 * Math.PI / 180;
export function orbitPoint(kind: AtlasStation['kind'], column: number, columns: number) {
  const ring = ORBIT_GEOMETRY[kind];
  const degrees = columns <= 1 ? ring.singleAngle : -145 + 283 * column / (columns - 1) + ring.offset;
  const angle = degrees * Math.PI / 180;
  const x = ring.rx * Math.cos(angle);
  const y = ring.ry * Math.sin(angle);
  return { x: 310 + x * Math.cos(tilt) - y * Math.sin(tilt), y: 208 + x * Math.sin(tilt) + y * Math.cos(tilt) };
}

export function stepOrbit(stations: AtlasStation[], selected: string | null, delta: -1 | 1): AtlasStation | null {
  if (!stations.length) return null;
  const current = stations.findIndex((station) => station.id === selected);
  if (current < 0) return delta === 1 ? stations[0]! : stations[stations.length - 1]!;
  return stations[(current + delta + stations.length) % stations.length] ?? null;
}
