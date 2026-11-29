import type { StudioJob } from '@luxy/shared';
import type { ConversationSummary } from '../conversation.js';
import type { PendingJob } from '../useAgent.js';
import { jobTitle, needsDeskReview } from './desk-priority.js';

export const ATLAS_LANES = {
  thread: { label: 'Conversaciones', singular: 'Conversación', icon: 'chat' },
  job: { label: 'Trabajos', singular: 'Trabajo', icon: 'tasks' },
  review: { label: 'Por revisar', singular: 'Revisión', icon: 'edit' },
} as const;
type Lane = keyof typeof ATLAS_LANES;

type Entry = {
  id: string;
  kind: Lane;
  title: string;
  detail: string;
  day: string | null;
  stamp: number;
};

export type AtlasStation = {
  id: string;
  kind: Lane;
  column: number;
  range: string;
  entries: Entry[];
};

type Project = { alias: string; entries: Entry[] };
const MAX_COLUMNS = 6;
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

function dated(at: string): Pick<Entry, 'day' | 'stamp'> {
  const date = new Date(at);
  const stamp = date.getTime();
  if (!Number.isFinite(stamp)) return { day: null, stamp: -Infinity };
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return { day: `${date.getFullYear()}-${month}-${day}`, stamp };
}

function recentFirst(left: Entry, right: Entry): number {
  return right.stamp - left.stamp || left.id.localeCompare(right.id);
}

export function buildProjectAtlas(jobs: StudioJob[], threads: ConversationSummary[], pending: PendingJob[]) {
  const groups = new Map<string, Project>();
  const threadJobIds = new Set<string>();
  let unreadable = 0;
  function add(alias: string, entry: Entry): void {
    const project: Project = groups.get(alias) ?? { alias, entries: [] };
    project.entries.push(entry);
    groups.set(alias, project);
  }

  for (const thread of threads) {
    for (const row of thread.jobs) threadJobIds.add(row.id);
    // el último turno sitúa el hilo entero en un solo proyecto, también en una comparación.
    const latest = thread.jobs.at(-1);
    if (!latest) continue;
    add(latest.projectAlias, {
      kind: 'thread', id: thread.id, title: thread.title,
      detail: thread.archivedAt ? 'Archivada' : 'Activa', ...dated(thread.updatedAt),
    });
  }
  const seen = new Set<string>();
  for (const job of jobs) {
    if (seen.has(job.id) || threadJobIds.has(job.id)) continue;
    seen.add(job.id);
    if (job.metadata['studioMode'] === 'conversation') {
      ++unreadable;
      continue;
    }
    add(job.projectAlias, {
      kind: needsDeskReview(job, pending) ? 'review' : 'job',
      id: job.id, title: jobTitle(job.prompt, job.shortId), detail: job.shortId, ...dated(job.createdAt),
    });
  }
  const projects = [...groups.values()];
  for (const project of projects) project.entries.sort(recentFirst);
  projects.sort((a, b) => recentFirst(a.entries[0]!, b.entries[0]!) || a.alias.localeCompare(b.alias));
  return { projects, unreadable };
}

export function atlasProject(projects: Project[], alias: string | null): Project | null {
  return projects.find((project) => project.alias === alias) ?? projects[0] ?? null;
}

export function atlasDay(day: string | null, withYear = false): string {
  if (!day) return 'Sin fecha';
  return (withYear ? fullDate : shortDate).format(new Date(day + 'T12:00:00'));
}

/** cada columna reúne días consecutivos con actividad; los registros sin fecha tienen la suya */
export function atlasChart(project: Project) {
  const days = [...new Set(project.entries.flatMap((entry) => entry.day ? [entry.day] : []))].sort();
  const hasUndated = project.entries.some((entry) => !entry.day);
  const columns = Math.min(days.length, MAX_COLUMNS - Number(hasUndated));
  const dayColumns = new Map(days.map((day, index) => [day, Math.floor(index * columns / days.length)]));
  const spans = Array.from({ length: columns }, () => ({ first: '', last: '' }));
  for (const [day, column] of dayColumns) {
    const span = spans[column]!;
    if (!span.first) span.first = day;
    span.last = day;
  }
  const stations = new Map<string, AtlasStation>();
  for (const entry of project.entries) {
    const column = entry.day ? dayColumns.get(entry.day) ?? columns : columns;
    const span = spans[column];
    const range = span && span.first !== span.last
      ? `${atlasDay(span.first, true)} – ${atlasDay(span.last, true)}`
      : atlasDay(span?.first ?? null, true);
    const id = JSON.stringify([entry.kind, span?.first ?? null, span?.last ?? null]);
    const station: AtlasStation = stations.get(id) ?? { id, kind: entry.kind, column, range, entries: [] };
    station.entries.push(entry);
    stations.set(id, station);
  }
  return {
    stations: [...stations.values()],
    columns: columns + Number(hasUndated),
    lastDatedColumn: columns - 1,
    first: days[0] ?? null,
    last: days.at(-1) ?? null,
    hasUndated,
  };
}

export function atlasStation(stations: AtlasStation[], id: string | null): AtlasStation | null {
  return stations.find((station) => station.id === id) ?? null;
}
