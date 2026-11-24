import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateIdentity, signLocalCutReceipt } from '@luxy/remote-crypto';
import { SessionAudit, describeAuditEntry, type AuditEvent } from './session-audit.js';

const deviceId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const event = { kind: 'requested', deviceId, sessionId } as const;
let directory: string;
let store: SessionAudit;
let file: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'luxy-remote-audit-'));
  file = join(directory, 'remote-session-audit.json');
  store = new SessionAudit(directory);
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe('historial local de sesiones', () => {
  it('conserva las 128 entradas más recientes de tareas intercaladas, también al reabrir', async () => {
    const second = new SessionAudit(directory);
    expect(store.read()).toEqual([]);
    await Promise.all(
      Array.from({ length: 135 }, (_, i) =>
        Promise.resolve().then(() => (i % 2 ? second : store).record(event, i)),
      ),
    );
    const entries = new SessionAudit(directory).read();
    expect(entries.map((r) => r.at)).toEqual(Array.from({ length: 128 }, (_, i) => i + 7));
    expect(entries.map((r) => r.event)).toEqual(Array.from({ length: 128 }, () => event));
  });
  it.each([
    'sdp',
    'signature',
    'publicKey',
    'name',
    'clipboard',
    'keys',
    'ticket',
    'message',
    'screen',
  ])('rechaza %s sin persistirlo', (field) => {
    store.record(event, 0);
    expect(() =>
      store.record({ ...event, [field]: 'marcador-privado' } as AuditEvent, 1),
    ).toThrow();
    expect(readFileSync(file, 'utf8')).not.toContain('marcador-privado');
    expect(store.read()).toHaveLength(1);
  });
  it('puede reabrir el máximo de 128 resultados firmados sin cambiar sus firmas', () => {
    const receipt = signLocalCutReceipt({ hostId: crypto.randomUUID(), peerId: deviceId, sessionId, at: 1, input: 'pending', capture: 'unknown' }, generateIdentity().privateKey);
    const cleanup = { ...event, kind: 'cleanup', input: receipt.input, capture: receipt.capture, receipt } as const;
    writeFileSync(file, JSON.stringify(Array.from({ length: 128 }, (_, i) => ({ at: i, event: cleanup }))));
    store.record(cleanup, 128);
    const events = new SessionAudit(directory).read();
    expect(events).toHaveLength(128);
    expect(events[0]?.at).toBe(1);
    expect(events.at(-1)?.event).toEqual(cleanup);
    for (const changes of [{ deviceId: crypto.randomUUID() }, { sessionId: crypto.randomUUID() }, { input: 'clear' as const }, { capture: 'closed' as const }]) {
      expect(() => store.record({ ...cleanup, ...changes })).toThrow();
    }
  });
  it('rechaza causas libres, identificadores y fechas inválidas', () => {
    expect(() => store.record({ ...event, deviceId: 'nombre privado' }, 1)).toThrow();
    expect(() =>
      store.record({ ...event, kind: 'ended', cause: 'URL privada' } as unknown as AuditEvent),
    ).toThrow();
    expect(() => store.record(event, Infinity)).toThrow();
  });
  it.each([
    ['JSON truncado', '{'],
    ['excede el límite', ' '.repeat(65537)],
  ])('preserva el archivo si %s', (_case, invalid) => {
    writeFileSync(file, invalid);
    expect(() => store.record(event, 1)).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(invalid);
  });
  it('muestra permisos efectivos y confirmación local y remota por separado', () => {
    expect(
      describeAuditEntry({ at: 0, event: { ...event, kind: 'allowed', permission: 'view' } }),
    ).toContain('solo ver');
    expect(
      describeAuditEntry({ at: 0, event: { ...event, kind: 'allowed', permission: 'control' } }),
    ).toContain('ver y controlar');
    expect(
      describeAuditEntry({
        at: 0,
        event: { kind: 'revocation', deviceId, local: true, gateway: false },
      }),
    ).toContain('guardado local confirmado · registro del gateway pendiente');
    expect(
      describeAuditEntry({ at: 0, event: { ...event, kind: 'ended', cause: 'system_lock' } }),
    ).toContain('bloqueo de Windows');
  });
  it('conserva los eventos históricos y muestra la limpieza únicamente cuando se ha observado', () => {
    const old = [
      { at: 0, event: { ...event, kind: 'ended', cause: 'device_revoked' } },
      { at: 1, event: { deviceId, kind: 'revocation', local: true, gateway: true } },
    ];
    writeFileSync(file, JSON.stringify(old));
    store.record({ ...event, kind: 'cleanup', input: 'pending', capture: 'unknown' }, 2);
    const [ended, revoked, cleanup] = store.read();
    expect([ended, revoked]).toEqual(old);
    expect(describeAuditEntry(ended!)).toContain('Veto de sesión aplicado');
    expect(describeAuditEntry(revoked!)).not.toContain('captura');
    expect(describeAuditEntry(cleanup!)).toContain(
      'liberación de entrada pendiente · cierre local de captura sin confirmar',
    );
    expect(describeAuditEntry(cleanup!)).toContain(sessionId);
  });
});
