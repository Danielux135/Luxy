import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { SESSION_END_CAUSES } from '@luxy/remote-protocol';
import { z } from 'zod';
import { localCutReceiptSchema } from '@luxy/remote-crypto';

const causes = [...SESSION_END_CAUSES, 'system_lock', 'system_suspend', 'config_changed'] as const;
export type AuditEndCause = (typeof causes)[number];
const ids = { deviceId: z.string().uuid(), sessionId: z.string().uuid() };
const eventSchema = z.discriminatedUnion('kind', [
  z.object({ ...ids, kind: z.literal('requested') }).strict(),
  z
    .object({ ...ids, kind: z.literal('allowed'), permission: z.enum(['view', 'control']), remembered: z.literal(true).optional(), audio: z.literal(true).optional(), files: z.array(z.enum(['file_receive', 'file_send'])).min(1).max(2).optional() })
    .strict(),
  z.object({ ...ids, kind: z.literal('connected') }).strict(),
  z
    .object({
      ...ids,
      kind: z.literal('ended'),
      cause: z.enum(causes),
      cleanup: z.literal('pending').optional(),
    })
    .strict(),
  z
    .object({
      ...ids,
      kind: z.literal('cleanup'),
      input: z.enum(['no_control', 'clear', 'pending', 'unknown']),
      capture: z.enum(['closed', 'unknown']),
      receipt: localCutReceiptSchema.optional(),
    })
    .strict(),
  z.object({ ...ids, kind: z.literal('input_released') }).strict(),
  z
    .object({
      deviceId: ids.deviceId,
      sessionId: ids.sessionId.nullable(),
      kind: z.literal('revocation_veto'),
    })
    .strict(),
  z
    .object({
      deviceId: ids.deviceId,
      kind: z.literal('revocation'),
      sessionId: ids.sessionId.nullable().optional(),
      local: z.boolean(),
      gateway: z.boolean(),
    })
    .strict(),
]).refine((event) => {
  if (event.kind !== 'cleanup' || !event.receipt) return true;
  return event.receipt.peerId === event.deviceId && event.receipt.sessionId === event.sessionId &&
    event.receipt.input === event.input && event.receipt.capture === event.capture;
}, 'El recibo no corresponde a este resultado local.');
export type AuditEvent = z.infer<typeof eventSchema>;
type SessionEvent = Exclude<AuditEvent, { kind: 'revocation' | 'revocation_veto' }>;
type WithoutIds<T> = T extends unknown ? Omit<T, 'deviceId' | 'sessionId'> : never;
export type SessionAuditEvent = WithoutIds<SessionEvent>;
const entrySchema = z
  .object({ at: z.number().int().min(0).max(8.64e15), event: eventSchema })
  .strict();
export type AuditEntry = z.infer<typeof entrySchema>;
const LIMIT = 128;
const entriesSchema = z.array(entrySchema).max(LIMIT);
const causeLabels: Record<AuditEndCause, string> = {
  user_ended_local: 'corte local',
  user_ended_remote: 'corte del visor',
  user_rejected: 'solicitud rechazada o caducada',
  timeout_idle: 'inactividad',
  timeout_max_duration: 'duración máxima',
  permission_expired: 'permiso caducado',
  device_revoked: 'aparato revocado',
  transport_failed: 'conexión perdida',
  host_shutdown: 'salida de Luxy',
  protocol_error: 'error de sesión',
  system_lock: 'bloqueo de Windows',
  system_suspend: 'suspensión',
  config_changed: 'cambio de gateway',
};

export function describeAuditEntry({ at, event }: AuditEntry): string {
  let summary: string;
  switch (event.kind) {
    case 'requested':
      summary = 'Solicitud recibida';
      break;
    case 'allowed':
      summary =
        event.permission === 'control' ? 'Autorizado ver y controlar' : event.audio || event.files?.length ? 'Autorizado ver' : 'Autorizado solo ver';
      if (event.audio) summary += ' · escuchar el sonido del equipo';
      if (event.remembered) summary += ' · permiso recordado y autenticador verificado';
      if (event.files?.includes('file_receive')) summary += ' · recibir archivos';
      if (event.files?.includes('file_send')) summary += ' · enviar archivos';
      break;
    case 'connected':
      summary = 'Sesión conectada';
      break;
    case 'ended':
      summary = 'Veto de sesión aplicado por ' + causeLabels[event.cause];
      if (event.cleanup) summary += ' · comprobación de limpieza pendiente en ese instante';
      break;
    case 'cleanup': {
      const input = {
        no_control: 'esta sesión no tenía control',
        clear: 'sin liberaciones pendientes',
        pending: 'liberación de entrada pendiente',
        unknown: 'liberación de entrada sin confirmar',
      }[event.input];
      summary =
        'Limpieza local · ' +
        input +
        ' · cierre local de captura ' +
        (event.capture === 'closed' ? 'completado' : 'sin confirmar');
      break;
    }
    case 'input_released':
      summary = 'Reintento local · Windows aceptó los eventos de liberación pendientes';
      break;
    case 'revocation_veto':
      summary = 'Veto aplicado al aparato en esta ejecución de Luxy';
      break;
    case 'revocation':
      summary =
        'Revocación del aparato · guardado local ' +
        (event.local ? 'confirmado' : 'pendiente') +
        ' · registro del gateway ' +
        (event.gateway ? 'confirmado' : 'pendiente');
      break;
  }
  const session = event.sessionId
    ? ' · sesión ' + event.sessionId
    : event.sessionId === null
      ? ' · sin sesión activa de este aparato'
      : '';
  return (
    new Date(at).toLocaleString('es-ES') +
    ' · ' +
    summary +
    ' · aparato ' +
    event.deviceId +
    session
  );
}

/** El proceso principal tiene una sola instancia. Leer, actualizar y reemplazar sin await
 * serializa las operaciones incluso cuando llegan varios callbacks al mismo tiempo. */
export class SessionAudit {
  private readonly file: string;
  constructor(private readonly directory: string) {
    this.file = join(directory, 'remote-session-audit.json');
  }

  read(): AuditEntry[] {
    if (!existsSync(this.file)) return [];
    if (statSync(this.file).size > 128 * 1024) throw new Error('Historial de Remote ilegible.');
    return entriesSchema.parse(JSON.parse(readFileSync(this.file, 'utf8')));
  }

  record(event: AuditEvent, at = Date.now()): void {
    const entry = entrySchema.parse({ at, event });
    const previous = this.read();
    const entries = [...previous.slice(1 - LIMIT), entry];
    mkdirSync(this.directory, { recursive: true });
    const temporary = this.file + '.' + randomUUID() + '.tmp';
    try {
      writeFileSync(temporary, JSON.stringify(entries), { flag: 'wx', mode: 0o600 });
      renameSync(temporary, this.file);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
}
