import { clipAtWord, redact, WORKSITE_LIMITS, worksiteRecordingSchema, type WorksiteFrame, type WorksiteRecording } from '@luxy/shared';
import { filesInStat } from '../pages/job-impact.js';
import type { StudioDetail } from '../useStudio.js';
import { parseStudioDecision } from '../studio-decision.js';

/** el resumen del cierre pertenece a su fecha. Nunca lo anticipamos en un fotograma anterior. */
export function recordedEvents(detail: StudioDetail): WorksiteRecording {
  const frames: WorksiteFrame[] = [];
  const { job } = detail;
  const meta = job.metadata;
  const result: WorksiteRecording = { version: 1, frames, limited: false, catalog: [], catalogOmitted: 0 };
  if (job.metadata['studioMode'] === 'conversation' || job.metadata['studioMode'] === 'evaluation' ||
      parseStudioDecision(meta)?.state === 'discarded') return result;
  const stamp = (raw: string | null): string | null => raw && Number.isFinite(Date.parse(raw)) ? new Date(raw).toISOString() : null;
  const start = stamp(job.createdAt);
  if (start) frames.push({ at: start, kind: 'start', label: 'Trabajo creado' });
  const end = stamp(job.completedAt);
  const stat = end && typeof meta['diffStat'] === 'string' ? meta['diffStat'] : '';
  const paths = [...new Set(filesInStat(stat).map(file => file.path)
    .filter(path => worksiteRecordingSchema.shape.catalog.element.safeParse(path).success))];
  const included = paths.slice(0, WORKSITE_LIMITS.catalog);
  result.catalogOmitted = paths.length - included.length;
  // los fragmentos del proveedor pueden contener la respuesta. Sólo se conservan los hitos públicos del trabajo.
  const events = detail.events.filter(e => ['phase', 'test_result', 'warning', 'error'].includes(e.type));
  const space = WORKSITE_LIMITS.frames - frames.length - Math.max(1, Math.ceil(included.length / WORKSITE_LIMITS.changes));
  if (events.length > space || (detail.events[0]?.sequence ?? 0) > 1) result.limited = true;
  for (const event of events.slice(-space)) {
    const at = stamp(event.createdAt);
    if (!at) continue;
    const label = clipAtWord(redact(event.message).trim(), WORKSITE_LIMITS.label);
    if (!label) continue;
    const kind = event.type === 'test_result' ? (/ -> fallo \(/i.test(label) ? 'error' : 'test') :
      event.type === 'error' ? 'error' : 'phase';
    frames.push({ at, kind, label });
  }
  if (end) {
    const failed = job.status === 'failed' || job.status === 'interrupted';
    for (let offset = 0; offset < Math.max(1, included.length); offset += WORKSITE_LIMITS.changes) {
      const changes = included.slice(offset, offset + WORKSITE_LIMITS.changes)
        .map(path => ({ path, patch: null, added: null, removed: null }));
      const last = offset + WORKSITE_LIMITS.changes >= included.length;
      frames.push({ at: end, kind: last ? (failed ? 'error' : 'finish') : 'edit', changes,
        label: !last ? 'Archivos del resumen final' : failed ? 'El trabajo terminó con una incidencia' :
          job.status === 'cancelled' ? 'Trabajo cancelado' : 'Cierre del trabajo' });
    }
  }
  return result;
}
