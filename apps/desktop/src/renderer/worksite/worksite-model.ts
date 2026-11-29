import type { WorksiteFrame, WorksiteRecording } from '@luxy/shared';

type Change = NonNullable<WorksiteFrame['changes']>[number];
export interface FileMoment {
  path: string;
  read: boolean;
  failed: boolean;
  lastEvent: number | null;
  change: Change | null;
}

export const frameNames: Record<WorksiteFrame['kind'], string> = {
  start: 'Inicio', read: 'Lectura', edit: 'Edición', test: 'Comprobación',
  error: 'Fallo', phase: 'Etapa', finish: 'Fin',
};

export function pathsAt(recording: WorksiteRecording, index: number): FileMoment[] {
  const files = new Map<string, FileMoment>();
  function file(path: string): FileMoment {
    let value = files.get(path);
    if (!value) {
      value = { path, read: false, failed: false, lastEvent: null, change: null };
      files.set(path, value);
    }
    return value;
  }
  for (const path of recording.catalog) file(path);
  for (let i = 0; i <= index && i < recording.frames.length; i++) {
    const frame = recording.frames[i]!;
    if (frame.path) {
      const target = file(frame.path);
      target.lastEvent = i;
      if (frame.kind === 'read') target.read = true;
      if (frame.kind === 'error') target.failed = true;
      if (frame.kind === 'test' || frame.kind === 'edit') target.failed = false;
    }
    for (const change of frame.changes ?? []) {
      const target = file(change.path);
      target.change = change;
      target.lastEvent = i;
    }
  }
  return [...files.values()];
}

export function eventPath(frame: WorksiteFrame | undefined): string {
  return frame?.path ?? frame?.changes?.[0]?.path ?? '';
}

/** cuenta sólo lecturas confirmadas en esta racha; una fase intermedia no equivale a una edición. */
export function consecutiveReads(frames: readonly WorksiteFrame[], index: number): number {
  let count = 0;
  for (let i = Math.min(index, frames.length - 1); i >= 0; i--) {
    const frame = frames[i]!;
    if (frame.kind === 'phase') continue;
    if (frame.kind !== 'read' || frame.changes?.length) break;
    count++;
  }
  return count;
}

export function neighborhood(path: string): string {
  const parts = path.split('/');
  return parts.length === 1 ? 'Raíz' : parts.slice(0, -1).join('/');
}

export function shortTime(at: string): string {
  return new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function eventTime(first: string, current: string): string {
  const seconds = Math.max(0, Math.floor((Date.parse(current) - Date.parse(first)) / 1000));
  return String(Math.floor(seconds / 60)) + ':' + String(seconds % 60).padStart(2, '0');
}

export function frameForFile(frames: WorksiteFrame[], path: string, index: number, direction: 1 | -1): number | null {
  for (let i = index + direction; i >= 0 && i < frames.length; i += direction) {
    if (frames[i]?.changes?.some(change => change.path === path)) return i;
  }
  return null;
}
