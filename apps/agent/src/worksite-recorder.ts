import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { WORKSITE_LIMITS } from '@luxy/shared';
import type { WorksiteRecording, WorksiteFrame } from '@luxy/shared';
import { absentFile, localWorksitePath, observeFile, worksitePaths, type FileObservation } from './worksite-source.js';
import { worksiteChange } from './worksite-diff.js';

const SAMPLE_MS = 5000;
const PERIODIC_LIMIT = 60;
type Save = (recording: WorksiteRecording) => Promise<void>;
type Change = NonNullable<WorksiteFrame['changes']>[number];
type Label = Pick<WorksiteFrame, 'kind' | 'label'> & { path?: string };
interface Entry { base: FileObservation; last: FileObservation; }

function failureCandidates(stdout: string, stderr: string): Set<string> {
  const names = new Set<string>();
  for (const stream of [stdout, stderr]) {
    // se inspecciona el principio y el final por separado: un corte no puede fabricar una ruta.
    const sections = stream.length <= 64_000 ? [stream] :
      [stream.substring(0, 32_000).replace(/[^\n]*$/, ''), stream.substring(stream.length - 32_000).replace(/^[^\n]*\n?/, '')];
    for (const section of sections) {
      for (const line of stripVTControlCharacters(section).split(/\r?\n/)) {
        const checked = /^\s*(?:FAIL|FAILED)\s+(.+?)(?=\s+>|::|\s+\[|\s+-\s|$)/.exec(line);
        const compiler = /^\s*(.+?)(?:\(\d+,\d+\)|:\d+:\d+)[\s:-]+error TS\d+\b/.exec(line);
        const candidate = (checked?.[1] ?? compiler?.[1])?.trim();
        if (candidate && candidate.length <= WORKSITE_LIMITS.path && names.size < 32) names.add(candidate);
      }
    }
  }
  return names;
}

/** una grabación pertenece al worktree que ya validó el ejecutor. Ningún dato de aquí viaja por deps.emit. */
export class WorksiteRecorder {
  private readonly entries = new Map<string, Entry>();
  private readonly recording: WorksiteRecording = { version: 1, catalog: [], catalogOmitted: 0, frames: [], limited: false };
  private readonly stopSampling = new AbortController();
  private timer: ReturnType<typeof setInterval> | null = null;
  private pending = Promise.resolve();
  private closing = false;
  private queued = 0;
  private samples = 0;
  private dirty = false;

  private constructor(private readonly root: string, private readonly save: Save,
    private readonly reportFailure: () => void, private readonly clock: () => Date) {}

  static async open(root: string, save: Save, reportFailure: () => void, clock = () => new Date()): Promise<WorksiteRecorder> {
    const recorder = new WorksiteRecorder(root, save, reportFailure, clock);
    await recorder.scan(true);
    recorder.frame({ kind: 'start', label: 'Estado inicial del worktree' });
    await recorder.persist();
    recorder.timer = setInterval(() => {
      if (recorder.queued || recorder.closing) return;
      if (++recorder.samples > PERIODIC_LIMIT || recorder.capacityReached()) {
        recorder.limit(); recorder.stopTimer();
        void recorder.enqueue(async () => { await recorder.persist(); });
        return;
      }
      void recorder.enqueue(async () => { await recorder.scan(false); await recorder.persist(); });
    }, SAMPLE_MS);
    recorder.timer.unref();
    return recorder;
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private limit(): void {
    if (!this.recording.limited) { this.recording.limited = true; this.dirty = true; }
  }

  private capacityReached(): boolean { return this.recording.frames.length >= WORKSITE_LIMITS.frames - 1; }

  private enqueue(op: () => Promise<void>): Promise<void> {
    this.queued++;
    this.pending = this.pending.then(op).catch(() => { this.limit(); this.reportFailure(); })
      .finally(() => { this.queued--; });
    return this.pending;
  }

  private frame(data: Label, changes?: Change[]): void {
    if (data.kind !== 'finish' && this.capacityReached()) { this.limit(); return; }
    const frame: WorksiteFrame = { at: this.clock().toISOString(), ...data, ...(changes?.length ? { changes } : {}) };
    this.recording.frames.push(frame);
    this.dirty = true;
    // se reserva espacio para el último instante, incluso con un parche de muchos caracteres UTF-8.
    if (Buffer.byteLength(JSON.stringify(this.recording)) > WORKSITE_LIMITS.bytes - (data.kind === 'finish' ? 128 : 768)) {
      this.recording.frames.pop(); this.limit();
    }
  }

  private async persist(): Promise<void> {
    if (!this.dirty) return;
    await this.save(this.recording);
    this.dirty = false;
  }

  private async scan(initial: boolean, event?: Label): Promise<void> {
    const listing = await worksitePaths(this.root, this.stopSampling.signal, event?.path);
    if (listing.limited) this.limit();
    const allowed = new Set(listing.paths);
    const changes: Change[] = [];
    let omitted = 0;
    let namesBudget = WORKSITE_LIMITS.bytes - 768 - Buffer.byteLength(JSON.stringify(this.recording));
    for (const path of listing.paths) {
      let entry = this.entries.get(path);
      if (!entry && this.entries.size >= WORKSITE_LIMITS.catalog) { omitted++; continue; }
      const observation = observeFile(this.root, path, event?.kind === 'edit' ? undefined : entry?.last);
      if (!observation) continue;
      if (!entry) {
        const nameBytes = Buffer.byteLength(JSON.stringify(path)) + 1;
        if (nameBytes > namesBudget) { omitted++; continue; }
        namesBudget -= nameBytes;
        entry = { base: initial ? observation : absentFile, last: initial ? observation : absentFile };
        this.entries.set(path, entry);
        // los archivos nuevos entran por su primer cambio para que al rebobinar no aparezcan antes de existir.
        if (initial) this.recording.catalog.push(path);
        this.dirty = true;
      }
      if (!initial) this.compare(path, entry, observation, changes);
    }
    this.recording.catalogOmitted = Math.max(omitted, this.recording.catalogOmitted);
    if (omitted) this.limit();
    // un archivo nuevo que desaparece ya no figura en ls-files. Los que ahora están ignorados
    // tampoco figuran, pero siguen existiendo y se excluyen sin volver a leer sus bytes.
    if (!initial && !listing.limited) {
      for (const [path, entry] of this.entries) {
        if ((!event?.path || event.path === path) && !allowed.has(path) && this.missing(path)) this.compare(path, entry, absentFile, changes);
      }
    }
    const confirmed = event?.path && (!this.entries.has(event.path) ||
      (!allowed.has(event.path) && !changes.some((change) => change.path === event.path))) ? undefined : event;
    if (changes.length) {
      this.frame(confirmed ?? { kind: 'edit', label: 'Cambios observados en el worktree' }, changes);
    } else if (confirmed) this.frame(confirmed);
  }

  private missing(path: string): boolean {
    // observeFile es la única lectura de contenido; aquí solo se autoriza una comprobación de existencia.
    try { return localWorksitePath(this.root, path) === path && !existsSync(join(this.root, path)); }
    catch { return false; }
  }

  private compare(path: string, entry: Entry, observation: FileObservation, changes: Change[]): void {
    if (entry.last.fingerprint !== observation.fingerprint) {
      if (changes.length >= WORKSITE_LIMITS.changes) { this.limit(); return; }
      const change = worksiteChange(path, entry.base, observation);
      if (change.patch === null) this.limit();
      changes.push(change);
    }
    entry.last = observation;
  }

  async tool(kind: 'read' | 'edit', candidate: string): Promise<void> {
    if (this.closing) return;
    if (this.capacityReached()) { this.limit(); return; }
    const path = localWorksitePath(this.root, candidate);
    if (!path) return;
    await this.enqueue(async () => {
      // la comprobación de Git se repite porque una herramienta previa puede haber cambiado .gitignore.
      await this.scan(false, { kind, path, label: kind === 'read' ? 'Lectura confirmada' : 'Edición confirmada' });
      await this.persist();
    });
  }

  note(kind: 'test' | 'error' | 'phase', label: string): void {
    if (this.closing) return;
    if (this.queued >= WORKSITE_LIMITS.frames || this.capacityReached()) { this.limit(); return; }
    void this.enqueue(async () => { this.frame({ kind, label }); await this.persist(); });
  }

  async check(passed: boolean, stdout: string, stderr: string): Promise<void> {
    if (this.closing || this.capacityReached()) return;
    const candidates = passed ? new Set<string>() : failureCandidates(stdout, stderr);
    await this.enqueue(async () => {
      const confirmed = new Set<string>();
      if (candidates.size) {
        const allowed = new Set((await worksitePaths(this.root, this.stopSampling.signal)).paths);
        for (const candidate of candidates) {
          const path = localWorksitePath(this.root, candidate);
          if (path && this.entries.has(path) && allowed.has(path) && !this.missing(path)) confirmed.add(path);
        }
      }
      if (confirmed.size) {
        for (const path of confirmed) this.frame({ kind: 'error', label: 'Comprobación fallida', path });
      } else this.frame({ kind: passed ? 'test' : 'error', label: passed ? 'Comprobación superada' : 'Comprobación fallida' });
      await this.persist();
    });
  }

  async close(cancelled: boolean): Promise<void> {
    if (this.closing) return this.pending;
    this.closing = true;
    this.stopTimer();
    await this.enqueue(async () => { if (!this.capacityReached()) await this.scan(false); });
    await this.enqueue(async () => {
      this.frame({ kind: 'finish', label: cancelled ? 'Observación detenida por cancelación' : 'Fin de la observación' });
      await this.persist();
    });
    this.stopSampling.abort();
  }
}
