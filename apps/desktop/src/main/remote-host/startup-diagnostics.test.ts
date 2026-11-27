import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostStartupDiagnostics, type HostDiagnosticCause, type HostDiagnosticStage } from './startup-diagnostics.js';

const gates = vi.hoisted(() => ({
  afterRead: undefined as (() => Promise<void>) | undefined,
  beforeRename: undefined as (() => Promise<void>) | undefined,
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return {
    ...actual,
    readFile: async (...args: Parameters<typeof actual.readFile>) => {
      const bytes = await actual.readFile(...args);
      if (gates.afterRead) await gates.afterRead();
      return bytes;
    },
    rename: async (...args: Parameters<typeof actual.rename>) => {
      if (gates.beforeRename) await gates.beforeRename();
      return actual.rename(...args);
    },
  };
});

function latch() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

let directory: string;
let resources: string;
let logs: string;
let marker: string;
let file: string;
beforeEach(async () => {
  gates.afterRead = undefined;
  gates.beforeRename = undefined;
  directory = await mkdtemp(join(tmpdir(), 'luxy-test-startup-'));
  resources = join(directory, 'resources');
  logs = join(directory, 'logs');
  marker = join(resources, 'luxy-remote-diagnostics-v1.flag');
  file = join(logs, 'remote-startup-diagnostic.json');
  await mkdir(resources);
});
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

async function tagged() {
  await writeFile(marker, 'luxy-remote-diagnostics-v1\n');
  return HostStartupDiagnostics.forPackage(true, resources, logs)!;
}

describe('diagnóstico local del arranque atendido', () => {
  it('exige el marcador exacto en una distribución empaquetada', async () => {
    expect(HostStartupDiagnostics.forPackage(true, resources, logs)).toBeUndefined();
    await writeFile(marker, 'luxy-remote-diagnostics-v2\n');
    expect(HostStartupDiagnostics.forPackage(true, resources, logs)).toBeUndefined();
    const enabled = await tagged();
    expect(HostStartupDiagnostics.forPackage(false, resources, logs)).toBeUndefined();
    expect(await enabled.describe()).toContain('Todavía no');
    const trace = enabled.newAttempt();
    trace.mark('offer_sent');
    trace.fail('transport_closed');
    expect(await enabled.describe()).toContain('Todavía no');
    await enabled.drain();
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('guarda la primera causa, ignora valores ajenos al catálogo y descarta el contenido', async () => {
    const enabled = await tagged();
    const trace = enabled.newAttempt();
    const secret = 'SENTINEL_PRIVATE_TEXT';
    trace.mark('allowed');
    trace.mark(secret as HostDiagnosticStage);
    trace.mark('accept_sending');
    trace.mark('accept_sending');
    trace.fail(secret as HostDiagnosticCause);
    trace.fail('accept_send_failed', Object.assign(new Error(secret), { name: secret }));
    trace.fail('transport_closed');
    trace.mark('offer_sent');
    await enabled.drain();
    const raw = await readFile(file, 'utf8');
    const data = JSON.parse(raw);
    expect(Object.keys(data).sort()).toEqual(['failure', 'startedAt', 'steps']);
    expect(data.steps).toEqual([
      { ms: expect.any(Number), stage: 'allowed' },
      { ms: expect.any(Number), stage: 'accept_sending' },
    ]);
    expect(data.failure).toEqual({ ms: expect.any(Number), cause: 'accept_send_failed' });
    expect(raw).not.toContain(secret);
    const restarted = HostStartupDiagnostics.forPackage(true, resources, logs)!;
    expect(await restarted.describe()).toBe(await enabled.describe());
    expect(await restarted.describe()).toContain('Primer fallo');
  });

  it('persiste la negociación y sólo la primera candidata de cada sentido, sin datos del par', async () => {
    const diag = await tagged();
    const trace = diag.newAttempt();
    const stages = ['allowed', 'answer_received', 'answer_verified', 'answer_dispatch_requested',
      'remote_ice_received', 'local_ice_sent'] as const;
    for (const stage of stages) trace.mark(stage);
    trace.mark('remote_ice_received');
    trace.mark('local_ice_sent');
    trace.fail('viewer_ended');
    trace.mark('connected');
    await diag.drain();
    const data = JSON.parse(await readFile(file, 'utf8'));
    expect(data.steps).toEqual(stages.map(stage => ({ ms: expect.any(Number), stage })));
    expect(data.failure).toEqual({ ms: expect.any(Number), cause: 'viewer_ended' });
    const retry = diag.newAttempt();
    retry.mark('allowed');
    retry.fail('answer_rejected');
    retry.fail('session_closed');
    await diag.drain();
    expect((await diag.describe()).split('\n').at(-1)).toMatch(/ · answer_rejected$/);
  });

  it('una petición rechazada o un callback antiguo no sustituyen el último intento aceptado', async () => {
    const diag = await tagged();
    const first = diag.newAttempt();
    first.mark('allowed');
    first.fail('no_display');
    diag.newAttempt().fail('session_closed');
    expect(await diag.describe()).toContain('no_display');
    const second = diag.newAttempt();
    second.mark('allowed');
    first.mark('connected');
    first.fail('window_failed');
    second.mark('display_requested');
    second.fail('display_denied', Object.assign(new Error('secret'), { name: 'NotAllowedError' }));
    await diag.drain();
    const raw = await readFile(file, 'utf8');
    expect(raw).toContain('NotAllowedError');
    expect(raw).not.toMatch(/window_failed|no_display|connected|secret/);
  });

  it.each(['mark', 'fail'] as const)(
    'el callback %s de un intento aún abierto no reemplaza en disco al más reciente',
    async (method) => {
      const diag = await tagged();
      const first = diag.newAttempt();
      first.mark('allowed');
      const second = diag.newAttempt();
      second.mark('allowed');
      second.fail('display_denied');
      if (method === 'mark') first.mark('connected');
      else first.fail('no_display');
      await diag.drain();
      const restarted = HostStartupDiagnostics.forPackage(true, resources, logs)!;
      const text = await restarted.describe();
      expect(text).toContain('display_denied');
      expect(text).not.toMatch(/connected|no_display/);
    },
  );

  it.each(['valid', 'invalid'])(
    'un intento aceptado durante una lectura previa de disco (%s) prevalece en la consulta en curso',
    async (caseName) => {
      const diag = await tagged();
      await mkdir(logs);
      await writeFile(file, caseName === 'valid'
        ? JSON.stringify({ startedAt: 1, steps: [{ ms: 0, stage: 'allowed' }], failure: { ms: 3, cause: 'no_display' } })
        : '{');
      const pending = latch();
      const resume = latch();
      gates.afterRead = () => { pending.release(); return resume.wait; };
      const reading = diag.describe();
      try {
        await pending.wait;
        const current = diag.newAttempt();
        current.mark('allowed');
        current.fail('window_failed');
      } finally {
        resume.release();
        await diag.drain();
      }
      const text = await reading;
      expect(text).toContain('window_failed');
      expect(text).not.toMatch(/no_display|ilegible/);
    },
  );

  it('al salir drena también el último fallo encolado durante una escritura anterior', async () => {
    const diag = await tagged();
    const first = latch();
    const next = latch();
    const releaseFirst = latch();
    const releaseNext = latch();
    let writes = 0;
    gates.beforeRename = () => {
      if (++writes === 1) { first.release(); return releaseFirst.wait; }
      next.release();
      return releaseNext.wait;
    };
    const trace = diag.newAttempt();
    trace.mark('allowed');
    await first.wait;
    const done = vi.fn();
    const quitting = diag.drain().then(done);
    try {
      trace.fail('window_failed');
      releaseFirst.release();
      await next.wait;
      expect(done).not.toHaveBeenCalled();
      expect(JSON.parse(await readFile(file, 'utf8')).failure).toBeUndefined();
    } finally {
      releaseFirst.release();
      releaseNext.release();
      await quitting;
    }
    expect(JSON.parse(await readFile(file, 'utf8')).failure.cause).toBe('window_failed');
  });

  it('una sesión conectada conserva el resultado de arranque cuando más tarde se cierra', async () => {
    const diag = await tagged();
    const trace = diag.newAttempt();
    trace.mark('allowed');
    trace.mark('offer_sent');
    trace.mark('connected');
    trace.fail('session_closed');
    await diag.drain();
    const data = JSON.parse(await readFile(file, 'utf8'));
    expect(data.steps.map((s: { stage: string }) => s.stage)).toEqual(['allowed', 'offer_sent', 'connected']);
    expect(data.failure).toBeUndefined();
  });

  it('un fallo de persistencia mantiene el informe en memoria sin exponer el error', async () => {
    const diag = await tagged();
    await writeFile(logs, 'obstáculo de prueba');
    const trace = diag.newAttempt();
    trace.mark('allowed');
    trace.fail('window_failed');
    await diag.drain();
    const text = await diag.describe();
    expect(text).toContain('window_failed');
    expect(text).toContain('en memoria');
    expect(text).not.toContain(directory);
  });

  it('la consulta no devuelve datos adicionales de un archivo manipulado o excesivo', async () => {
    const diag = await tagged();
    await mkdir(logs);
    const secret = 'SENTINEL_UNTRUSTED';
    await writeFile(file, JSON.stringify({ startedAt: 1, steps: [{ ms: 9, stage: 'allowed', value: secret }] }));
    expect(await diag.describe()).toBe('El diagnóstico guardado es ilegible.');
    const valid = JSON.stringify({ startedAt: 1, steps: [{ ms: 0, stage: 'allowed' }] });
    await writeFile(file, valid + ' '.repeat(17 * 1024));
    expect(await diag.describe()).toBe('El diagnóstico guardado es ilegible.');
  });
});
