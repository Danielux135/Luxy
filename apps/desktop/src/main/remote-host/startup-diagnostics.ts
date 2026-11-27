import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { captureDiagnosticStageSchema } from '../../shared/capture-ipc.js';

const captureProgress = [
  'display_requested', 'display_acquired', 'peer_created', 'offer_created', 'local_description_set',
] as const;
const stageSchema = z.enum([
  'allowed', 'accept_sending', 'accept_sent', 'displays_requested', 'displays_ready',
  'window_requested', 'window_ready', 'capture_start_requested', 'offer_received',
  'offer_sending', 'offer_sent', 'answer_received', 'answer_verified', 'answer_dispatch_requested',
  'remote_ice_received', 'local_ice_sent', 'direct_ipv4_address_unavailable', 'direct_ipv4_port_ready',
  'direct_ipv4_port_unavailable', 'direct_ipv4_candidate_sent', 'connected',
  ...captureDiagnosticStageSchema.extract(captureProgress).options,
]);
const causeSchema = z.enum([
  'accept_send_failed', 'transport_closed', 'transport_failed', 'permission_expired',
  'display_list_failed', 'no_display', 'window_failed', 'capture_start_failed',
  'offer_sign_failed', 'offer_send_failed', 'capture_reported_error', 'peer_connection_failed',
  'answer_rejected', 'viewer_ended', 'session_closed', ...captureDiagnosticStageSchema.exclude(captureProgress).options,
]);
const exceptionSchema = z.enum([
  'NotAllowedError', 'SecurityError', 'NotFoundError', 'NotReadableError',
  'InvalidStateError', 'AbortError', 'OperationError', 'TypeError', 'RangeError',
]);
const duration = z.number().int().nonnegative().safe();
const reportSchema = z.object({
  startedAt: z.number().int().min(0).max(8.64e15),
  steps: z.array(z.object({ ms: duration, stage: stageSchema }).strict()).max(stageSchema.options.length),
  failure: z.object({ ms: duration, cause: causeSchema, exception: exceptionSchema.optional() }).strict().optional(),
}).strict();
type Report = z.infer<typeof reportSchema>;
export type HostDiagnosticStage = z.infer<typeof stageSchema>;
export type HostDiagnosticCause = z.infer<typeof causeSchema>;
export interface HostStartupTrace {
  mark(stage: HostDiagnosticStage): void;
  fail(cause: HostDiagnosticCause, error?: unknown): void;
}

const marker = 'luxy-remote-diagnostics-v1';
const fileName = 'remote-startup-diagnostic.json';

function knownException(error: unknown): z.infer<typeof exceptionSchema> | undefined {
  try {
    if (error instanceof Error) {
      const name = exceptionSchema.safeParse(error.name);
      if (name.success) return name.data;
    }
  } catch { /* una excepción de otro componente puede tener un acceso a name que falla */ }
  return undefined;
}

/** Conserva sólo el último arranque aceptado. El proceso normal nunca crea este registro. */
export class HostStartupDiagnostics {
  private latest?: Report;
  private queued?: string;
  private writer?: Promise<void>;
  private diskError = false;

  private constructor(private readonly directory: string) {}

  static forPackage(packaged: boolean, resources: string, directory: string): HostStartupDiagnostics | undefined {
    if (!packaged) return undefined;
    const path = join(resources, marker + '.flag');
    try {
      const expected = marker + '\n';
      if (statSync(path).size === expected.length && readFileSync(path, 'utf8') === expected)
        return new HostStartupDiagnostics(directory);
    } catch { /* la distribución habitual carece del marcador */ }
    return undefined;
  }

  newAttempt(): HostStartupTrace {
    let report: Report | undefined;
    let start = 0;
    const elapsed = () => Math.max(0, Math.round(performance.now() - start));
    const finished = (r: Report) => !!r.failure || r.steps.some(s => s.stage === 'connected');
    return {
      mark: (value) => {
        const stage = stageSchema.safeParse(value);
        if (!stage.success) return;
        if (!report) {
          if (stage.data !== 'allowed') return;
          start = performance.now();
          report = { startedAt: Date.now(), steps: [] };
          this.latest = report;
        }
        if (this.latest !== report || finished(report) || report.steps.some(s => s.stage === stage.data)) return;
        report.steps.push({ ms: elapsed(), stage: stage.data });
        this.queueWrite(report);
      },
      fail: (value, error) => {
        if (!report || this.latest !== report || finished(report)) return;
        const cause = causeSchema.safeParse(value);
        if (!cause.success) return;
        const exception = knownException(error);
        report.failure = { ms: elapsed(), cause: cause.data, ...(exception ? { exception } : {}) };
        this.queueWrite(report);
      },
    };
  }

  async describe(): Promise<string> {
    let report = this.latest;
    if (!report) {
      const saved = await this.readSaved();
      const current = this.latest ?? saved;
      if (typeof current === 'string') return current;
      report = current;
    }
    const lines = [
      'Último arranque aceptado · ' + new Date(report.startedAt).toLocaleString('es-ES'),
      ...report.steps.map(step => '+' + step.ms + ' ms · ' + step.stage),
    ];
    if (report.failure) {
      const { ms, cause, exception } = report.failure;
      lines.push('Primer fallo · +' + ms + ' ms · ' + cause + (exception ? ' · ' + exception : ''));
    }
    if (this.diskError) lines.push('La traza está en memoria. No se pudo guardar en disco.');
    return lines.join('\n');
  }

  private async readSaved(): Promise<Report | string> {
    const path = join(this.directory, fileName);
    try {
      if ((await stat(path)).size > 16 * 1024) return 'El diagnóstico guardado es ilegible.';
      return reportSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    } catch (error) {
      return (error as NodeJS.ErrnoException)?.code === 'ENOENT'
        ? 'Todavía no se ha registrado un intento aceptado.'
        : 'El diagnóstico guardado es ilegible.';
    }
  }

  /** Sólo la salida definitiva espera la última escritura pendiente. */
  async drain(): Promise<void> {
    while (this.writer) await this.writer;
  }

  private queueWrite(report: Report): void {
    this.queued = JSON.stringify(report);
    this.writer ??= this.writeLatest();
  }

  /** agrupa los hitos en memoria y serializa las escrituras, sin esperar disco en la sesión */
  private async writeLatest(): Promise<void> {
    const path = join(this.directory, fileName);
    while (this.queued !== undefined) {
      const contents = this.queued;
      this.queued = undefined;
      const temp = path + '.' + randomUUID() + '.tmp';
      try {
        await mkdir(this.directory, { recursive: true });
        await writeFile(temp, contents, { flag: 'wx', mode: 0o600 });
        await rename(temp, path);
        this.diskError = false;
      } catch {
        this.diskError = true;
        await unlink(temp).catch(() => {});
      }
    }
    this.writer = undefined;
  }
}
