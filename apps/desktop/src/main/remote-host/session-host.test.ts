import { describe, expect, it, vi } from 'vitest';
import {
  InMemorySignaling,
  SESSION_END_CAUSES,
  USER_PROMPT_TIMEOUT_MS,
  nextEnvelope,
  signalingMessage,
  type Capability,
  type ControlMessage,
  type SessionEndCause,
  type SignalingChannel,
  type RemoteAccessChallenge,
} from '@luxy/remote-protocol';
import { generateIdentity, signSdp, verifySdp, verifyLocalCutReceipt } from '@luxy/remote-crypto';
import type { ToCapture } from '../../shared/capture-ipc.js';
import type { CapturableDisplay } from './display-sources.js';
import { DIRECT_UDP_PORT } from './direct-candidate.js';
import { withLocalFileConsent } from './file-consent.js';
import { InputDispatcher } from './input-dispatcher.js';
import {
  SessionHost,
  SessionHostSlot,
  type CaptureHostPort,
  type InputDispatcherPort,
  type SessionDecision,
  type SessionHostOptions,
  type SessionIndicatorPort,
  type SessionScheduler,
} from './session-host.js';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const HOST_ID = '22222222-2222-4222-8222-222222222222';
const MOBILE_ID = '33333333-3333-4333-8333-333333333333';
const SDP = 'v=0\r\na=fingerprint:sha-256 AA:BB:CC\r\n';

function display(id = 'monitor-1', sourceId = 'screen:1:0'): CapturableDisplay {
  return {
    id,
    label: id,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    physical: { x: 0, y: 0, width: 1920, height: 1080 },
    scaleFactor: 1,
    primary: true,
    rotation: 0,
    sourceId,
  };
}

class FakeCapture implements CaptureHostPort {
  readonly sent: ToCapture[] = [];
  readonly calls: string[] = [];
  displays: CapturableDisplay[] = [display()];
  selected: (() => string | null) | null = null;

  async refreshDisplays(): Promise<CapturableDisplay[]> {
    this.calls.push('refresh');
    return this.displays;
  }

  resolveSource(monitorId: string | null): CapturableDisplay | null {
    if (monitorId === null) return this.displays.find((entry) => entry.primary) ?? null;
    const found = this.displays.find((entry) => entry.id === monitorId);
    return found?.sourceId === null ? null : found ?? null;
  }

  bindCaptureSession(selected: () => string | null): void {
    this.calls.push('install');
    this.selected = selected;
  }

  async ensureWindow(port?: typeof DIRECT_UDP_PORT): Promise<typeof DIRECT_UDP_PORT | null | void> {
    this.calls.push('window');
    return port ?? null;
  }

  send(message: ToCapture): void {
    this.calls.push(`send:${message.type}`);
    this.sent.push(message);
  }

  async dispose(_reason: string): Promise<void> {
    this.calls.push('dispose');
  }
}

class FakeDispatcher implements InputDispatcherPort {
  pressedCount() { return 0; }
  readonly dispatched: ControlMessage[] = [];
  readonly calls: string[] = [];
  displays: readonly CapturableDisplay[] = [];
  monitorId: string | null = null;

  updateDisplays(displays: readonly CapturableDisplay[]): void {
    this.calls.push('update-displays');
    this.displays = displays;
    if (this.monitorId !== null && !displays.some((entry) => entry.id === this.monitorId)) {
      this.monitorId = null;
    }
  }

  currentMonitorId(): string | null {
    return this.monitorId;
  }

  dispatch(message: ControlMessage): { ok: boolean } {
    this.calls.push(`dispatch:${message.type}`);
    this.dispatched.push(message);
    if (message.type === 'monitor.select') this.monitorId = message.monitorId;
    return { ok: true };
  }

  releaseAll(): void {
    this.calls.push('release');
  }
}

class FakeIndicator implements SessionIndicatorPort {
  readonly show = vi.fn();
  readonly update = vi.fn();
  readonly hide = vi.fn();
}

class FakeScheduler implements SessionScheduler {
  handler: (() => void) | null = null;

  setInterval(handler: () => void): unknown {
    this.handler = handler;
    return handler;
  }

  clearInterval(): void {
    this.handler = null;
  }
}

interface Harness {
  host: SessionHost;
  transport: InMemorySignaling;
  mobileChannel: SignalingChannel;
  capture: FakeCapture;
  dispatcher: FakeDispatcher;
  indicator: FakeIndicator;
  scheduler: FakeScheduler;
  mobileIdentity: ReturnType<typeof generateIdentity>;
  hostIdentity: ReturnType<typeof generateIdentity>;
  active: { value: boolean };
  now: { value: number };
  order: string[];
}

async function harness(
  granted: readonly Capability[] = ['view', 'control'],
  overrides: Partial<SessionHostOptions> = {},
): Promise<Harness> {
  const transport = new InMemorySignaling();
  const mobileChannel = await transport.open(SESSION_ID, MOBILE_ID);
  const hostIdentity = generateIdentity();
  const mobileIdentity = generateIdentity();
  const capture = new FakeCapture();
  const dispatcher = new FakeDispatcher();
  const indicator = new FakeIndicator();
  const scheduler = new FakeScheduler();
  const active = { value: true };
  const now = { value: Date.now() };
  const order: string[] = [];

  const originalRelease = dispatcher.releaseAll.bind(dispatcher);
  dispatcher.releaseAll = () => {
    order.push('release');
    originalRelease();
  };
  const originalDispose = capture.dispose.bind(capture);
  capture.dispose = async (reason: string) => {
    order.push('dispose');
    await originalDispose(reason);
  };

  const host = new SessionHost({
    hostDeviceId: HOST_ID,
    deviceName: 'Pixel de Daniel',
    policy: {
      devicePermissions: granted,
      unattended: true,
      deviceActive: true,
      idleTimeoutMs: 1_000,
    },
    privateKey: hostIdentity.privateKey,
    pinnedPublicKey: mobileIdentity.publicKey,
    signaling: transport,
    captureHost: capture,
    dispatcher,
    indicator,
    askUser: async (_request, available) => ({ accepted: true, granted: available }),
    isDeviceActive: () => active.value,
    now: () => now.value,
    scheduler,
    ...overrides,
  });

  return {
    host,
    transport,
    mobileChannel,
    capture,
    dispatcher,
    indicator,
    scheduler,
    mobileIdentity,
    hostIdentity,
    active,
    now,
    order,
  };
}

async function start(h: Harness, requested: readonly Capability[] = ['view', 'control']): Promise<void> {
  const result = await h.host.start({
    sessionId: SESSION_ID,
    deviceId: MOBILE_ID,
    requested,
  });
  expect(result.ok).toBe(true);
}

describe('ciclo de la solicitud atendida', () => {
  it('cancela el diálogo al caducar, descarta su respuesta tardía y permite otro intento', async () => {
    let reply: ((decision: SessionDecision) => void) | undefined;
    const askUser = vi.fn<SessionHostOptions['askUser']>()
      .mockImplementationOnce(() => new Promise<SessionDecision>(resolve => { reply = resolve; }))
      .mockResolvedValueOnce({ accepted: false, granted: [] });
    const request = { sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] };
    const h = await harness(['view'], { askUser });
    const waiting = h.host.start(request);
    await vi.waitFor(() => expect(askUser).toHaveBeenCalledOnce());
    const signal = askUser.mock.calls[0]![2];

    h.now.value += USER_PROMPT_TIMEOUT_MS - 1;
    await h.host.checkNow();
    expect(signal.aborted).toBe(false);
    h.now.value += 1;
    await h.host.checkNow();
    expect(signal.aborted).toBe(true);

    reply?.({ accepted: true, granted: ['view'] });
    expect((await waiting).ok).toBe(false);
    expect(h.capture.sent).toEqual([]);
    expect(h.indicator.show).not.toHaveBeenCalled();

    const next = await harness(['view'], { askUser });
    expect((await next.host.start(request)).ok).toBe(false);
    const nextSignal = askUser.mock.calls[1]![2];
    expect(nextSignal).not.toBe(signal);
    expect(nextSignal.aborted).toBe(false);
  });
});

describe('permiso recordado antes de la captura', () => {
  const request = { sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'], mode: 'unattended' };
  it('rechaza una solicitud sin verificador aunque la política antigua diga unattended', async () => {
    const askUser = vi.fn();
    const h = await harness(['view'], { askUser });
    expect((await h.host.start(request)).ok).toBe(false);
    expect(askUser).not.toHaveBeenCalled();
    expect(h.capture.sent).toEqual([]);
    expect(h.indicator.show).not.toHaveBeenCalled();
  });
  it.each([true, false])('comprueba consumo único, aviso y apertura de captura (vigente=%s)', async valid => {
    const check = vi.fn(async () => ({ factor: { credentialId: 'abc', spki: 'test' }, consume: () => valid }));
    const askUser = vi.fn();
    const h = await harness(['view'], {
      askUser,
      remembered: {
        verifier: () => ({
          issue: () => ({ expiresAt: Date.now() + 30000 }) as RemoteAccessChallenge,
          check,
          cancel: vi.fn(),
        }),
        enroll: vi.fn(),
      },
    });
    h.mobileChannel.subscribe(message => {
      if (message.kind === 'session.challenge') {
        expect(h.capture.sent).toEqual([]);
        void h.mobileChannel.send(signalingMessage('session.proof', SESSION_ID, MOBILE_ID, { simulated: true }));
      }
    });
    h.indicator.show.mockImplementation(() => expect(h.capture.sent).toEqual([]));
    try {
      expect((await h.host.start(request)).ok).toBe(valid);
      expect(askUser).not.toHaveBeenCalled();
      expect(check).toHaveBeenCalledOnce();
      expect(h.indicator.show).toHaveBeenCalledTimes(valid ? 1 : 0);
      expect(h.capture.sent.some(m => m.type === 'start')).toBe(valid);
    } finally { await h.host.end('user_ended_local'); }
  });
});

async function activate(h: Harness, requested?: readonly Capability[]): Promise<void> {
  await start(h, requested);
  await h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
  const answer = signSdp(h.mobileIdentity.privateKey, 'answer', SESSION_ID, SDP);
  await h.mobileChannel.send(signalingMessage('sdp.answer', SESSION_ID, MOBILE_ID, answer));
  await settle();
  await h.host.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
  expect(h.host.snapshot()?.state).toBe('active');
}

function controlRaw(
  message: ControlMessage,
  counter: { seq: number },
  now = Date.now(),
): string {
  return JSON.stringify({ ...nextEnvelope(SESSION_ID, counter), ts: now, msg: message });
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('destino del sonido autorizado', () => {
  it.each([true, false])('aplica una única elección al canal de audio, muteHost=%s', async muteHost => {
    const h = await harness(['view', 'audio']);
    try {
      await activate(h, ['view', 'audio']);
      expect(h.capture.sent.find(m => m.type === 'start')).toMatchObject({ audio: true });
      const counter = { seq: 0 };
      for (const [channel, choice] of [['input', !muteHost], ['control', muteHost], ['control', !muteHost]] as const) {
        await h.host.handleCaptureMessage({ type: 'control', channel,
          raw: controlRaw({ type: 'audio.start', muteHost: choice }, counter, h.now.value) });
      }
      expect(h.capture.sent.filter(m => m.type === 'audio.start')).toEqual([{ type: 'audio.start', muteHost }]);
    } finally { await h.host.end('user_ended_local'); }
  });
  it('solo ver conserva vídeo y bloquea tanto la captura de sonido como el silencio local', async () => {
    const h = await harness(['view', 'audio'], {
      askUser: async () => ({ accepted: true, granted: ['view'] }),
    });
    try {
      await activate(h, ['view', 'audio']);
      expect(h.capture.sent.find(m => m.type === 'start')).toMatchObject({ audio: false });
      await h.host.handleCaptureMessage({ type: 'control', channel: 'control',
        raw: controlRaw({ type: 'audio.start', muteHost: true }, { seq: 0 }, h.now.value) });
      expect(h.capture.sent.some(m => m.type === 'audio.start')).toBe(false);
    } finally { await h.host.end('user_ended_local'); }
  });
});

describe('consentimiento local de archivos', () => {
  it('el ratón y Enter remotos no pueden confirmar el diálogo local de archivos', async () => {
    const h = await harness();
    await activate(h);
    const counter = { seq: 0 };
    const key = { type: 'key.press', key: 'enter', modifiers: [] } as const;
    const sendKey = () => h.host.handleCaptureMessage({ type: 'control', channel: 'control',
      raw: controlRaw({ ...key, modifiers: [] }, counter, h.now.value) });
    let allow!: () => void;
    try {
      const prompt = withLocalFileConsent(false, () => new Promise<boolean>(r => { allow = () => r(true); }));
      await sendKey();
      await h.host.handleCaptureMessage({ type: 'control', channel: 'control',
        raw: controlRaw({ type: 'mouse.button', button: 'left', action: 'down', x: .25, y: .5 }, counter, h.now.value) });
      expect(h.order).toContain('release');
      expect(h.dispatcher.dispatched).toEqual([]);
      allow(); await prompt;
      await sendKey();
      expect(h.dispatcher.dispatched).toHaveLength(1);
    } finally { allow?.(); await h.host.end('user_ended_local'); }
  });
});

describe('corte por par y sesión exactos', () => {
  it('rechaza otro par, otra sesión y otra orden sobre el cierre ya iniciado', async () => {
    const h = await harness();
    const slot = new SessionHostSlot();
    slot.adopt(h.host);
    await activate(h);
    expect(slot.cutExact(HOST_ID, SESSION_ID, 'user_ended_local')).toBeNull();
    expect(slot.cutExact(MOBILE_ID, HOST_ID, 'user_ended_local')).toBeNull();
    expect(h.order).toEqual([]);
    const closing = slot.cutExact(MOBILE_ID, SESSION_ID, 'user_ended_local');
    expect(closing).not.toBeNull();
    expect(slot.activeIdFor(MOBILE_ID)).toBeNull();
    expect(slot.cutExact(MOBILE_ID, SESSION_ID, 'user_ended_local')).toBeNull();
    expect(await closing).toEqual({ input: 'clear', capture: 'closed' });
    expect(h.host.snapshot()?.endCause).toBe('user_ended_local');
    expect(h.order).toEqual(['release', 'dispose']);
  });
  it('devuelve el estado observado de entrada y captura aunque el transporte del visor no cierre', async () => {
    const h = await harness();
    const slot = new SessionHostSlot();
    slot.adopt(h.host);
    let release!: () => void;
    const network = new Promise<void>((ok) => {
      release = ok;
    });
    const blocked = vi.fn(() => network);
    const open = h.transport.open.bind(h.transport);
    vi.spyOn(h.transport, 'open').mockImplementation(async (sid, self) => {
      const ch = await open(sid, self);
      const send = ch.send.bind(ch);
      vi.spyOn(ch, 'send').mockImplementation((msg) =>
        msg.kind === 'session.end' ? blocked() : send(msg),
      );
      return ch;
    });
    await activate(h);
    vi.spyOn(h.dispatcher, 'pressedCount').mockReturnValue(1);
    vi.spyOn(h.capture, 'dispose').mockRejectedValue(new Error('captura ocupada'));
    try {
      expect(await slot.cutExact(MOBILE_ID, SESSION_ID, 'device_revoked')).toEqual({
        input: 'pending',
        capture: 'unknown',
      });
      expect(blocked).toHaveBeenCalledOnce();
      expect(h.host.isReleased()).toBe(false);
      expect(h.host.snapshot()?.endCause).toBe('device_revoked');
    } finally {
      release();
      await h.host.end('device_revoked');
    }
  });
});
describe('historial del host atendido', () => {
  it('el indicador firma una sola vez lo observado, incluso si la captura y la liberación fallan', async () => {
    const onAudit = vi.fn();
    const h = await harness(['view', 'control'], { onAudit });
    await activate(h);
    vi.spyOn(h.dispatcher, 'pressedCount').mockReturnValue(1);
    vi.spyOn(h.capture, 'dispose').mockRejectedValue(Error('dispositivo ocupado'));
    const closing = h.host.cutFromIndicator();
    await h.host.cutFromIndicator();
    await closing;
    const cleanups = onAudit.mock.calls.map(call => call[2]).filter(event => event.kind === 'cleanup');
    expect(cleanups).toHaveLength(1);
    const receipt = cleanups[0].receipt;
    expect(verifyLocalCutReceipt(receipt, {
      hostId: HOST_ID, peerId: MOBILE_ID, sessionId: SESSION_ID, hostKey: h.hostIdentity.publicKey,
    })).toEqual(expect.objectContaining({ input: 'pending', capture: 'unknown', at: h.now.value }));
    expect(await h.host.cutFromIndicator()).toBeUndefined();
    expect(onAudit.mock.calls.map(call => call[2]).filter(event => event.receipt)).toHaveLength(1);
  });
  it.each(['user_ended_local', 'user_ended_remote', 'device_revoked'] as const)(
    'el cierre genérico %s no se atribuye al indicador aunque llegue después su callback', async cause => {
      const onAudit = vi.fn();
      const h = await harness(['view'], { onAudit });
      await start(h, ['view']);
      await h.host.end(cause);
      await h.host.cutFromIndicator();
      expect(onAudit.mock.calls.map(call => call[2]).filter(event => event.kind === 'cleanup')).toEqual([
        { kind: 'cleanup', input: 'no_control', capture: 'closed' },
      ]);
    },
  );

  async function lease(h: Harness, remaining: () => number, stalledClose = false) {
    const open = h.transport.open.bind(h.transport);
    vi.spyOn(h.transport, 'open').mockImplementation(async (sid, self) => {
      const channel = await open(sid, self);
      vi.spyOn(channel, 'authorizationRemainingMs').mockImplementation(remaining);
      if (stalledClose) vi.spyOn(channel, 'close').mockImplementation(() => new Promise<void>(() => {}));
      return channel;
    });
  }

  it.each(['caducidad', 'revocación', 'corte local'] as const)('libera un arrastre después de invalidar la sesión por %s', async cause => {
    let remaining = 45_000, down = false;
    const release = vi.fn(() => {
      expect(h.host.hasLiveControl()).toBe(false);
      down = false;
    });
    const button = vi.fn(() => {
      if (!h.host.hasLiveControl()) throw new Error('El lote necesita la autorización en vigor');
      down = true;
    });
    const dispatcher = new InputDispatcher({
      ownedInput: { count: () => Number(down), releaseAll: release },
      mouseButton: button, moveTo: vi.fn(), scroll: vi.fn(), keyDown: vi.fn(), keyUp: vi.fn(), typeText: vi.fn(),
    }, []);
    const audit = vi.fn();
    const h: Harness = await harness(['view', 'control'], { dispatcher, onAudit: audit });
    await lease(h, () => remaining);
    await activate(h);
    const raw = controlRaw({ type: 'mouse.button', action: 'down', button: 'left', x: 0.25, y: 0.5 }, { seq: 0 }, h.now.value);
    await h.host.handleCaptureMessage({ type: 'control', channel: 'control', raw });
    expect(down).toBe(true);
    if (cause === 'corte local') await h.host.cutFromIndicator();
    else {
      if (cause === 'caducidad') remaining = 0;
      else h.active.value = false;
      await h.host.checkNow();
    }
    expect(h.host.snapshot()?.state).toBe('ended');
    expect(dispatcher.pressedCount()).toBe(0);
    expect(release.mock.calls).toEqual([[]]);
    expect(audit).toHaveBeenCalledWith(MOBILE_ID, SESSION_ID, expect.objectContaining({ kind: 'cleanup', input: 'clear' }));
    await h.host.handleCaptureMessage({ type: 'control', channel: 'control', raw });
    expect(button).toHaveBeenCalledOnce();
  });

  it('rechaza la primera entrada al reanudar en el límite, sin esperar al temporizador ni a la red', async () => {
    const h = await harness();
    const expires = h.now.value + 45000;
    await lease(h, () => Math.max(0, expires - h.now.value), true);
    await activate(h);
    h.now.value = expires;
    await h.host.handleCaptureMessage({ type: 'control', channel: 'control',
      raw: controlRaw({ type: 'key.text', text: 'fixture' }, { seq: 0 }, h.now.value) });
    await h.host.checkNow();
    expect(h.dispatcher.dispatched).toEqual([]);
    expect(h.host.snapshot()?.endCause).toBe('permission_expired');
    expect(h.order).toEqual(['release', 'dispose']);
    expect(h.host.isReleased()).toBe(true);
  });

  it('el watchdog corta una captura aunque no entren mensajes ni vuelva a responder el canal', async () => {
    vi.useFakeTimers();
    try {
      const h = await harness();
      const until = Date.now() + 235;
      await lease(h, () => Math.max(0, until - Date.now()), true);
      await activate(h);
      await vi.advanceTimersByTimeAsync(235);
      expect(h.host.snapshot()?.endCause).toBe('permission_expired');
      expect(h.order).toEqual(['release', 'dispose']);
    } finally { vi.useRealTimers(); }
  });

  it('sólo una autorización más larga actualiza el plazo absoluto del renderer', async () => {
    const h = await harness();
    let remaining = 12000;
    await lease(h, () => remaining);
    await activate(h);
    const first = h.capture.sent.find((m) => m.type === 'start');
    expect(first?.type === 'start' && first.deadline.wall).toBe(h.now.value + 12000);
    remaining = 9000;
    await h.host.checkNow();
    expect(h.capture.sent.filter(m => m.type === 'authorization')).toEqual([]);
    remaining = 40000;
    await h.host.checkNow();
    expect(h.capture.sent.at(-1)).toMatchObject({ type: 'authorization', sessionId: SESSION_ID, deadline: { wall: h.now.value + 40000 } });
    await h.host.end('user_ended_local');
  });

  it('una ventana de captura que termina de prepararse después de caducar nunca recibe start', async () => {
    const h = await harness();
    let remaining = 3000;
    await lease(h, () => remaining);
    vi.spyOn(h.capture, 'ensureWindow').mockImplementation(async () => { remaining = 0; });
    const result = await h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] });
    expect(result.ok).toBe(false);
    expect(h.capture.sent).toEqual([]);
    expect(h.host.snapshot()?.endCause).toBe('permission_expired');
  });
  it('atribuye una respuesta local caducada al rechazo aunque el reloj del host no haya disparado el intervalo', async () => {
    let time = 1_000;
    const onAudit = vi.fn();
    const h = await harness(['view'], {
      now: () => time, onAudit,
      askUser: async () => { time += 60_001; return { accepted: true, granted: ['view'] }; },
    });
    const result = await h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] });
    expect(result.ok).toBe(false);
    expect(onAudit.mock.calls.map(call => call[2])).toEqual([
      { kind: 'requested', control: { requested: false, permittedByPolicy: false } }, { kind: 'ended', cause: 'user_rejected' },
    ]);
    expect(h.capture.sent.some(order => order.type === 'start')).toBe(false);
  });

  it('registra por orden el consentimiento efectivo, la conexión y un solo cierre con su causa local', async () => {
    const onAudit = vi.fn();
    const h = await harness(['view', 'control'], {
      onAudit, policy: { deviceActive: true, devicePermissions: ['view', 'control'], unattended: false },
      askUser: async () => ({ accepted: true, granted: ['view'] }),
    });
    await activate(h);
    await Promise.all([h.host.end('user_ended_local', 'system_lock'), h.host.end('user_ended_local')]);
    expect(onAudit.mock.calls).toEqual([
      [MOBILE_ID, SESSION_ID, { kind: 'requested', control: { requested: true, permittedByPolicy: true } }],
      [MOBILE_ID, SESSION_ID, { kind: 'allowed', permission: 'view' }],
      [MOBILE_ID, SESSION_ID, { kind: 'connected' }], [MOBILE_ID, SESSION_ID, { kind: 'ended', cause: 'system_lock', cleanup: 'pending' }],
      [MOBILE_ID, SESSION_ID, { kind: 'cleanup', input: 'no_control', capture: 'closed' }],
    ]);
  });
  it.each([[true, false], [false, true]])('distingue en el historial el control pedido (%s) del permitido por la configuración (%s)', async (requested, permittedByPolicy) => {
    const onAudit = vi.fn();
    const h = await harness(permittedByPolicy ? ['view', 'control'] : ['view'], { onAudit });
    try {
      await start(h, requested ? ['view', 'control'] : ['view']);
      expect(onAudit.mock.calls[0]).toEqual([MOBILE_ID, SESSION_ID, { kind: 'requested', control: { requested, permittedByPolicy } }]);
      expect(onAudit).toHaveBeenCalledWith(MOBILE_ID, SESSION_ID, { kind: 'allowed', permission: 'view' });
    } finally { await h.host.end('user_ended_local'); }
  });
  it('deja constancia inmediata del veto si la ventana tarda en responder al cierre', async () => {
    const onAudit = vi.fn();
    const h = await harness(['view'], { onAudit });
    await activate(h);
    let finish!: () => void;
    vi.spyOn(h.capture, 'dispose').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const stopped = h.host.end('device_revoked');
    expect(h.host.activeIdFor(MOBILE_ID)).toBeNull();
    expect(onAudit).toHaveBeenLastCalledWith(MOBILE_ID, SESSION_ID, { kind: 'ended', cause: 'device_revoked', cleanup: 'pending' });
    finish(); await stopped;
    expect(onAudit).toHaveBeenLastCalledWith(MOBILE_ID, SESSION_ID, { kind: 'cleanup', input: 'no_control', capture: 'closed' });
  });
  it('atribuye al aparato A el error de captura y la liberación posterior aunque B use el teclado en sólo vista', async () => {
    let windowsAcceptsUp = false;
    const dispatcher = new InputDispatcher({
      moveTo() {}, scroll() {}, keyDown() {}, keyUp() {}, typeText() {},
      mouseButton(_button, action) { if (action === 'up' && !windowsAcceptsUp) throw new Error('marcador-nativo'); },
    }, []);
    const onAudit = vi.fn();
    const a = await harness(['view','control'], { dispatcher, onAudit });
    await activate(a);
    await a.host.handleCaptureMessage({ type: 'control', channel: 'control',
      raw: controlRaw({ type: 'mouse.button', button: 'left', action: 'down', x: 0.2, y: 0.2 }, { seq: 0 }, a.now.value) });
    expect(dispatcher.pressedCount()).toBe(1);
    vi.spyOn(a.capture, 'dispose').mockRejectedValue(new Error('marcador-captura'));
    expect(a.host.activeIdFor(MOBILE_ID)).toBe(SESSION_ID);
    const stopA = a.host.end('device_revoked');
    expect(a.host.activeIdFor(MOBILE_ID)).toBeNull();
    await stopA;
    expect(onAudit).toHaveBeenCalledWith(MOBILE_ID, SESSION_ID, { kind: 'cleanup', input: 'pending', capture: 'unknown' });
    const sidB = '44444444-4444-4444-8444-444444444444';
    const peerB = '55555555-5555-4555-8555-555555555555';
    const b = await harness(['view'], { dispatcher, onAudit });
    const slot = new SessionHostSlot();
    expect(slot.adopt(b.host)).toBe(true);
    expect((await b.host.start({ deviceId: peerB, sessionId: sidB, requested: ['view'] })).ok).toBe(true);
    expect(slot.activeIdFor(MOBILE_ID)).toBeNull();
    expect(slot.activeIdFor(peerB)).toBe(sidB);
    await slot.end('user_ended_local');
    expect(onAudit).toHaveBeenCalledWith(peerB, sidB, { kind: 'cleanup', input: 'no_control', capture: 'closed' });
    windowsAcceptsUp = true;
    dispatcher.releaseAll();
    dispatcher.releaseAll();
    expect(onAudit.mock.calls.filter(([, , event]) => event.kind === 'input_released')).toEqual([
      [MOBILE_ID, SESSION_ID, { kind: 'input_released' }],
    ]);
    expect(JSON.stringify(onAudit.mock.calls)).not.toContain('marcador');
  });

  it.each(['correcto', 'fallo al liberar', 'fallo al consultar'] as const)('muestra la confirmación real al cerrar con resultado %s', async (outcome) => {
    const onAudit = vi.fn();
    const h = await harness(['view','control'], { onAudit });
    await activate(h);
    if (outcome === 'fallo al liberar')
      vi.spyOn(h.dispatcher, 'releaseAll').mockImplementation(() => { throw new Error('fallo nativo'); });
    if (outcome === 'fallo al consultar')
      vi.spyOn(h.dispatcher, 'pressedCount').mockImplementation(() => { throw new Error('estado no disponible'); });
    await h.host.end('user_ended_local');
    expect(onAudit).toHaveBeenCalledWith(MOBILE_ID, SESSION_ID, {
      kind: 'cleanup', input: outcome === 'correcto' ? 'clear' : 'unknown', capture: 'closed',
    });
  });
  it('el rechazo local deja una solicitud y un cierre, sin acceso ni captura', async () => {
    const onAudit = vi.fn();
    const h = await harness(['view'], { onAudit, policy: { deviceActive: true, devicePermissions: ['view'], unattended: false },
      askUser: async () => ({ accepted: false, granted: [] }) });
    expect((await h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] })).ok).toBe(false);
    expect(onAudit.mock.calls.map(call => call[2])).toEqual([
      { kind: 'requested', control: { requested: false, permittedByPolicy: false } }, { kind: 'ended', cause: 'user_rejected' },
    ]);
    expect(h.capture.sent).toEqual([]);
  });
  it.each(['requested', 'allowed'] as const)('no concede acceso si falla la escritura de %s', async (failure) => {
    const h = await harness(['view'], { onAudit: (_device, _sid, event) => { if (event.kind === failure) throw Error('disco'); } });
    const received: string[] = [];
    h.mobileChannel.subscribe(message => received.push(message.kind));
    const result = await h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] });
    expect(result.ok).toBe(false);
    expect(received).not.toContain('session.accept');
    expect(h.capture.sent).toEqual([]);
  });
  it('si falla el historial al conectar se liberan las entradas aunque también falle el registro de cierre', async () => {
    const h = await harness(['view'], { onAudit: (_device, _sid, event) => {
      if (event.kind === 'connected' || event.kind === 'ended') throw Error('disco');
    } });
    await start(h, ['view']);
    await h.host.handleCaptureMessage({ type: 'state', state: 'connected', detail: 'marcador privado' });
    expect(h.host.snapshot()?.endCause).toBe('protocol_error');
    expect(h.indicator.show).not.toHaveBeenCalled();
    expect(h.order).toContain('release');
  });
});

describe('diagnóstico local de arranque', () => {
  const request = { sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] };
  const captureStages = [
    'allowed',
    'accept_sending',
    'accept_sent',
    'displays_requested',
    'displays_ready',
    'window_requested',
    'window_ready',
    'capture_start_requested',
  ];
  function trace() {
    return { mark: vi.fn(), fail: vi.fn() };
  }
  function interceptChannel(h: Harness, change: (channel: SignalingChannel) => void): void {
    const open = h.transport.open.bind(h.transport);
    vi.spyOn(h.transport, 'open').mockImplementation(async (sid, self) => {
      const channel = await open(sid, self);
      change(channel);
      return channel;
    });
  }

  it('empieza tras el permiso efectivo y sólo marca el envío cuando acaba el transporte', async () => {
    const diagnostic = trace();
    const h = await harness(undefined, { diagnostic });
    let acknowledge!: () => void;
    interceptChannel(h, (channel) => {
      const send = channel.send.bind(channel);
      vi.spyOn(channel, 'send').mockImplementation(async (message) => {
        if (message.kind === 'sdp.offer') {
          await new Promise<void>((resolve) => {
            acknowledge = resolve;
          });
        }
        return send(message);
      });
    });
    const received: string[] = [];
    h.mobileChannel.subscribe((message) => received.push(message.kind));
    await start(h);
    expect(h.capture.sent[0]).toMatchObject({ type: 'start', diagnostics: true });
    expect(diagnostic.mark.mock.calls.flat()).toEqual(captureStages);
    const renderer = [
      'display_requested',
      'display_acquired',
      'peer_created',
      'offer_created',
      'local_description_set',
    ] as const;
    for (const stage of renderer) await h.host.handleCaptureMessage({ type: 'diagnostic', stage });
    const pending = h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
    expect(diagnostic.mark.mock.calls.flat()).toEqual([
      ...captureStages,
      ...renderer,
      'offer_received',
      'offer_sending',
    ]);
    expect(received).toEqual(['session.accept']);
    acknowledge();
    await pending;
    expect(received).toEqual(['session.accept', 'sdp.offer']);
    expect(diagnostic.mark).toHaveBeenLastCalledWith('offer_sent');
    const answer = signSdp(h.mobileIdentity.privateKey, 'answer', SESSION_ID, SDP);
    await h.mobileChannel.send(signalingMessage('sdp.answer', SESSION_ID, MOBILE_ID, answer));
    await settle();
    expect(diagnostic.mark.mock.calls.slice(-3)).toEqual([
      ['answer_received'], ['answer_verified'], ['answer_dispatch_requested'],
    ]);
    expect(h.capture.sent.at(-1)).toEqual({ type: 'answer', sdp: SDP });
    expect(diagnostic.mark).not.toHaveBeenCalledWith('connected');
    await h.host.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
    expect(diagnostic.mark).toHaveBeenLastCalledWith('connected');
    await h.host.end('user_ended_local');
    expect(diagnostic.fail).not.toHaveBeenCalled();
  });

  it('un fin del visor después de la oferta no inventa una respuesta, ICE ni conexión', async () => {
    const diagnostic = trace();
    const h = await harness(['view'], { diagnostic });
    await start(h, ['view']);
    await h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
    await h.mobileChannel.send(signalingMessage('session.end', SESSION_ID, MOBILE_ID, { reason: 'user_ended_remote' }));
    await settle();
    expect(diagnostic.mark.mock.calls.flat()).toEqual([...captureStages, 'offer_received', 'offer_sending', 'offer_sent']);
    expect(diagnostic.fail.mock.calls).toEqual([['viewer_ended', undefined]]);
    expect(h.host.snapshot()?.endCause).toBe('user_ended_remote');
  });

  it.each(['formato', 'firma'] as const)('conserva el primer rechazo de la respuesta por %s', async (kind) => {
    const diagnostic = trace();
    const h = await harness(['view'], { diagnostic });
    await start(h, ['view']);
    const payload = kind === 'formato' ? {} : signSdp(h.hostIdentity.privateKey, 'answer', SESSION_ID, SDP);
    await h.mobileChannel.send(signalingMessage('sdp.answer', SESSION_ID, MOBILE_ID, payload));
    await settle();
    expect(diagnostic.mark).toHaveBeenLastCalledWith('answer_received');
    expect(diagnostic.fail.mock.calls).toEqual([['answer_rejected', undefined]]);
    expect(h.capture.sent.some(m => m.type === 'answer')).toBe(false);
    expect(h.host.snapshot()?.endCause).toBe('protocol_error');
  });

  it('entrega el fin de candidatos sin contarlo como ruta ofrecida por ninguno de los equipos', async () => {
    const diagnostic = trace();
    const h = await harness(['view'], { diagnostic });
    const ice = { candidate: '', sdpMid: '0', sdpMLineIndex: 0 };
    await start(h, ['view']);
    await h.mobileChannel.send(signalingMessage('ice.candidate', SESSION_ID, MOBILE_ID, ice));
    await settle();
    expect(h.capture.sent.at(-1)).toEqual({ type: 'ice', ...ice });
    await h.host.handleCaptureMessage({ type: 'ice', ...ice });
    expect(diagnostic.mark.mock.calls.flat()).toEqual(captureStages);
    await h.host.end('user_ended_local');
  });

  it('anuncia al par aceptado dos puertos locales efímeros, conserva IPv6 y espera la conexión real', async () => {
    const diagnostic = trace();
    const getDirectAddress = vi.fn(async () => '82.12.34.56');
    const h = await harness(['view'], { diagnostic, getDirectAddress });
    const window = vi.spyOn(h.capture, 'ensureWindow');
    const local = { candidate: 'candidate:1 1 udp 2122260223 192.168.1.44 51013 typ host', sdpMid: '0', sdpMLineIndex: 0 };
    const other = { ...local, candidate: local.candidate.replace('51013', '52114') };
    const v6 = { ...local, candidate: local.candidate.replace('192.168.1.44', '2001:db8:1::2') };
    const received: unknown[] = [];
    h.mobileChannel.subscribe(m => { if (m.kind === 'ice.candidate') received.push(m.payload); });
    await start(h, ['view']);
    expect(getDirectAddress).toHaveBeenCalledOnce();
    expect(window).toHaveBeenCalledWith();
    await h.mobileChannel.send(signalingMessage('ice.candidate', SESSION_ID, MOBILE_ID, local));
    await settle();
    expect(received).toEqual([]);
    await h.host.handleCaptureMessage({ type: 'ice', ...v6 });
    expect(received).toEqual([v6]);
    await h.host.handleCaptureMessage({ type: 'ice', ...local });
    await h.host.handleCaptureMessage({ type: 'ice', ...local });
    await h.host.handleCaptureMessage({ type: 'ice', ...other });
    expect(received).toEqual([v6, local, {
      ...local, candidate: expect.stringContaining(' 82.12.34.56 51013 typ srflx '),
    }, local, other, { ...other, candidate: expect.stringContaining(' 82.12.34.56 52114 typ srflx ') }]);
    expect(diagnostic.mark).toHaveBeenCalledWith('direct_ipv4_candidate_sent');
    expect(diagnostic.mark).not.toHaveBeenCalledWith('direct_ipv4_port_ready');
    expect(diagnostic.mark).not.toHaveBeenCalledWith('connected');
    expect(JSON.stringify(diagnostic.mark.mock.calls)).not.toMatch(/192\.168|82\.12|candidate:/);
    await h.host.end('user_ended_local');
    await h.host.handleCaptureMessage({ type: 'ice', ...local, sdpMid: '1' });
    expect(received).toHaveLength(6);
  });

  it.each(['ausente', 'privada', 'error'])(
    'la sesión conserva las candidatas normales con observación %s', async mode => {
      const getDirectAddress = vi.fn(async () => {
        if (mode === 'error') throw new Error('fixture');
        return mode === 'privada' ? '100.64.42.1' : null;
      });
      const diagnostic = trace();
      const h = await harness(['view'], { getDirectAddress, diagnostic });
      const window = vi.spyOn(h.capture, 'ensureWindow').mockResolvedValue(null);
      const received: unknown[] = [];
      h.mobileChannel.subscribe(m => { if (m.kind === 'ice.candidate') received.push(m.payload); });
      await start(h, ['view']);
      expect(window.mock.calls).toEqual([[]]);
      const local = { candidate: 'candidate:1 1 udp 2122260223 10.1.2.3 49352 typ host', sdpMid: '0', sdpMLineIndex: 0 };
      await h.host.handleCaptureMessage({ type: 'ice', ...local });
      expect(received).toEqual([local]);
      const routeSteps = diagnostic.mark.mock.calls.flat().filter(s => s.startsWith('direct_ipv4_'));
      expect(routeSteps).toEqual(['direct_ipv4_address_unavailable']);
      await h.host.end('user_ended_local');
    },
  );

  it.each([false, true])('el puerto fijo opcional conserva el anuncio automático; rango disponible=%s', async available => {
    const diagnostic = trace();
    const h = await harness(['view'], { getDirectAddress: async () => '82.12.34.56', diagnostic, useFixedPort: true });
    const window = vi.spyOn(h.capture, 'ensureWindow').mockResolvedValue(available ? DIRECT_UDP_PORT : null);
    const received: unknown[] = [];
    h.mobileChannel.subscribe(m => { if (m.kind === 'ice.candidate') received.push(m.payload); });
    await start(h, ['view']);
    expect(window.mock.calls).toEqual([[DIRECT_UDP_PORT]]);
    const port = available ? DIRECT_UDP_PORT : 51239;
    const local = { candidate: `candidate:1 1 udp 2122260223 10.1.2.3 ${port} typ host`, sdpMid: null, sdpMLineIndex: 0 };
    await h.host.handleCaptureMessage({ type: 'ice', ...local });
    expect(received).toEqual([local, { ...local, candidate: expect.stringContaining(` 82.12.34.56 ${port} typ srflx `) }]);
    expect(diagnostic.mark).toHaveBeenCalledWith(available ? 'direct_ipv4_port_ready' : 'direct_ipv4_port_unavailable');
    await h.host.end('user_ended_local');
  });

  it.each([false, true])('la consulta pendiente permite la captura y el ICE nativo sólo tras el consentimiento; revocación=%s', async revoked => {
    let release!: (address: string) => void;
    const getDirectAddress = vi.fn(() => new Promise<string>(r => { release = r; }));
    const denied = await harness(['view'], { getDirectAddress, askUser: async () => ({ accepted: false, granted: [] }) });
    expect((await denied.host.start(request)).ok).toBe(false);
    expect(getDirectAddress).not.toHaveBeenCalled();
    const h = await harness(['view'], { getDirectAddress });
    const received: unknown[] = [];
    h.mobileChannel.subscribe(m => { if (m.kind === 'ice.candidate') received.push(m.payload); });
    await start(h, ['view']);
    expect(getDirectAddress).toHaveBeenCalledOnce();
    expect(h.capture.sent.at(-1)?.type).toBe('start');
    const local = { candidate: 'candidate:1 1 udp 2122260223 10.1.2.3 51239 typ host', sdpMid: '0', sdpMLineIndex: 0 };
    const v6 = { ...local, candidate: local.candidate.replace('10.1.2.3', '2001:db8:1::2') };
    await h.host.handleCaptureMessage({ type: 'ice', ...local });
    await h.host.handleCaptureMessage({ type: 'ice', ...v6 });
    const end = { ...local, candidate: '' };
    const pending = h.host.handleCaptureMessage({ type: 'ice', ...end });
    expect(received).toEqual([local, v6]);
    h.active.value = !revoked;
    release('82.12.34.56');
    await pending;
    if (revoked) {
      expect(received).toEqual([local, v6]);
      expect(h.host.snapshot()?.endCause).toBe('device_revoked');
    } else {
      expect(received).toEqual([local, v6, { ...local, candidate: expect.stringContaining(' 82.12.34.56 51239 typ srflx ') }, end]);
    }
    await h.host.end('user_ended_local');
  });

  it.each([false, true])('ordena base, mapeo y fin con un acuse en vuelo; revocación=%s', async revoked => {
    const h = await harness(['view'], { getDirectAddress: async () => '82.12.34.56' });
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const writes: string[] = [];
    interceptChannel(h, channel => {
      const send = channel.send.bind(channel);
      vi.spyOn(channel, 'send').mockImplementation(async m => {
        if (m.kind === 'ice.candidate') {
          writes.push((m.payload as { candidate: string }).candidate);
          if (writes.length === 1) await gate;
        }
        return send(m);
      });
    });
    await start(h, ['view']);
    const local = { type: 'ice' as const, candidate: 'candidate:1 1 udp 2122260223 10.1.2.3 49352 typ host', sdpMid: '0', sdpMLineIndex: 0 };
    const base = h.host.handleCaptureMessage(local);
    const end = h.host.handleCaptureMessage({ ...local, candidate: '' });
    await settle();
    expect(writes).toEqual([local.candidate]);
    h.active.value = !revoked;
    release();
    await Promise.all([base, end]);
    expect(writes).toEqual(revoked ? [local.candidate] : [local.candidate, expect.stringContaining(' typ srflx '), '']);
    await h.host.end('user_ended_local');
  });

  it('marca ICE entrante validado y ICE saliente después del acuse, sin incluir su contenido', async () => {
    const diagnostic = trace();
    const h = await harness(['view'], { diagnostic });
    let acknowledge!: () => void;
    interceptChannel(h, (channel) => {
      const send = channel.send.bind(channel);
      vi.spyOn(channel, 'send').mockImplementation(async message => {
        if (message.kind === 'ice.candidate') await new Promise<void>(resolve => { acknowledge = resolve; });
        return send(message);
      });
    });
    await start(h, ['view']);
    const ice = { candidate: 'candidate:fixture-private', sdpMid: '0', sdpMLineIndex: 0 };
    await h.mobileChannel.send(signalingMessage('ice.candidate', SESSION_ID, MOBILE_ID, ice));
    await settle();
    expect(diagnostic.mark.mock.calls.at(-1)).toEqual(['remote_ice_received']);
    const pending = h.host.handleCaptureMessage({ type: 'ice', ...ice });
    expect(diagnostic.mark).not.toHaveBeenCalledWith('local_ice_sent');
    acknowledge();
    await pending;
    expect(diagnostic.mark.mock.calls.at(-1)).toEqual(['local_ice_sent']);
    await h.host.end('user_ended_local');
  });

  it('no activa diagnóstico antes de aceptar, ni pide trazas al renderer en el flujo ordinario', async () => {
    const diagnostic = trace();
    const denied = await harness(undefined, {
      diagnostic,
      askUser: async () => ({ accepted: false, granted: [] }),
    });
    expect((await denied.host.start(request)).ok).toBe(false);
    expect(diagnostic.mark).not.toHaveBeenCalled();
    expect(diagnostic.fail).not.toHaveBeenCalled();
    expect(denied.capture.sent).toEqual([]);
    const normal = await harness();
    await start(normal);
    expect(normal.capture.sent[0]).not.toHaveProperty('diagnostics');
    await normal.host.end('user_ended_local');
  });

  it.each(['session.accept', 'sdp.offer'] as const)(
    'registra el fallo de %s antes de la limpieza',
    async (kind) => {
      const diagnostic = trace();
      const h = await harness(undefined, { diagnostic });
      const error = new Error('contenido sintético reservado');
      interceptChannel(h, (channel) => {
        const send = channel.send.bind(channel);
        vi.spyOn(channel, 'send').mockImplementation((message) =>
          message.kind === kind ? Promise.reject(error) : send(message),
        );
      });
      if (kind === 'session.accept') {
        expect((await h.host.start(request)).ok).toBe(false);
        expect(h.capture.sent).toEqual([]);
      } else {
        await start(h);
        await h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
      }
      expect(diagnostic.fail.mock.calls).toEqual([
        [kind === 'session.accept' ? 'accept_send_failed' : 'offer_send_failed', error],
      ]);
      expect(diagnostic.mark).toHaveBeenLastCalledWith(
        kind === 'session.accept' ? 'accept_sending' : 'offer_sending',
      );
      expect(h.host.snapshot()?.endCause).toBe('transport_failed');
    },
  );

  it.each(['session.accept', 'sdp.offer'] as const)(
    'un cierre sincrónico durante %s conserva el primer indicio',
    async (kind) => {
      const diagnostic = trace();
      const h = await harness(undefined, { diagnostic });
      interceptChannel(h, (channel) => {
        const send = channel.send.bind(channel);
        vi.spyOn(channel, 'send').mockImplementation((message) => {
          if (message.kind !== kind) return send(message);
          void channel.close();
          void h.host.end('transport_failed');
          return Promise.reject(new Error('el envío pendiente se rechazó después del cierre'));
        });
      });
      if (kind === 'session.accept') expect((await h.host.start(request)).ok).toBe(false);
      else {
        await start(h);
        await h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
      }
      expect(diagnostic.fail.mock.calls).toEqual([['transport_closed', undefined]]);
      expect(diagnostic.mark).toHaveBeenLastCalledWith(
        kind === 'session.accept' ? 'accept_sending' : 'offer_sending',
      );
    },
  );

  it.each([
    ['display_list_failed', 'displays_requested'],
    ['no_display', 'displays_ready'],
    ['window_failed', 'window_requested'],
    ['capture_start_failed', 'capture_start_requested'],
  ] as const)('sitúa %s en el paso que lo produjo', async (cause, stage) => {
    const diagnostic = trace();
    const h = await harness(undefined, { diagnostic });
    const error = new Error('detalle sintético');
    if (cause === 'display_list_failed')
      vi.spyOn(h.capture, 'refreshDisplays').mockRejectedValueOnce(error);
    if (cause === 'no_display') h.capture.displays = [];
    if (cause === 'window_failed') vi.spyOn(h.capture, 'ensureWindow').mockRejectedValueOnce(error);
    if (cause === 'capture_start_failed')
      vi.spyOn(h.capture, 'send').mockImplementationOnce(() => {
        throw error;
      });
    expect((await h.host.start(request)).ok).toBe(false);
    expect(diagnostic.mark).toHaveBeenLastCalledWith(stage);
    expect(diagnostic.fail.mock.calls.map(([name]) => name)).toEqual([cause]);
    expect(h.capture.sent).toEqual([]);
  });

  it('si caduca el permiso preparando la ventana, el diagnóstico conserva la caducidad', async () => {
    const diagnostic = trace();
    const h = await harness(undefined, { diagnostic });
    let remaining = 1000;
    interceptChannel(h, (channel) => {
      vi.spyOn(channel, 'authorizationRemainingMs').mockImplementation(() => remaining);
    });
    vi.spyOn(h.capture, 'ensureWindow').mockImplementation(async () => {
      remaining = 0;
    });
    expect((await h.host.start(request)).ok).toBe(false);
    expect(diagnostic.mark).toHaveBeenLastCalledWith('window_requested');
    expect(diagnostic.fail.mock.calls).toEqual([['permission_expired', undefined]]);
    expect(h.capture.sent).toEqual([]);
  });

  it('un acuse de oferta que se resuelve después del corte no se anuncia', async () => {
    const diagnostic = trace();
    const h = await harness(undefined, { diagnostic });
    let complete!: () => void;
    interceptChannel(h, (channel) => {
      const send = channel.send.bind(channel);
      vi.spyOn(channel, 'send').mockImplementation((message) =>
        message.kind === 'sdp.offer'
          ? new Promise<void>((resolve) => {
              complete = resolve;
            })
          : send(message),
      );
    });
    await start(h);
    const pending = h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
    expect(diagnostic.mark).toHaveBeenLastCalledWith('offer_sending');
    await h.host.end('user_ended_local');
    complete();
    await pending;
    expect(diagnostic.mark).toHaveBeenLastCalledWith('offer_sending');
    expect(diagnostic.fail.mock.calls).toEqual([['session_closed', undefined]]);
  });

  it('una ventana que termina de cargar después del corte no anuncia que está lista', async () => {
    const diagnostic = trace();
    const h = await harness(undefined, { diagnostic });
    let ready!: () => void;
    vi.spyOn(h.capture, 'ensureWindow').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          ready = resolve;
        }),
    );
    const pending = h.host.start(request);
    await vi.waitFor(() => expect(diagnostic.mark).toHaveBeenLastCalledWith('window_requested'));
    await h.host.end('user_ended_local');
    ready();
    expect((await pending).ok).toBe(false);
    expect(diagnostic.mark).toHaveBeenLastCalledWith('window_requested');
    expect(diagnostic.fail.mock.calls).toEqual([['session_closed', undefined]]);
    expect(h.capture.sent).toEqual([]);
  });

  it.each([
    'display_failed',
    'display_denied',
    'display_unavailable',
    'peer_failed',
    'media_setup_failed',
    'offer_failed',
    'local_description_failed',
    'offer_ipc_failed',
  ] as const)(
    'conserva la causa del renderer %s si después llega el error genérico',
    async (stage) => {
      const diagnostic = trace();
      const h = await harness(undefined, { diagnostic });
      await start(h);
      await h.host.handleCaptureMessage({ type: 'diagnostic', stage });
      await h.host.handleCaptureMessage({
        type: 'error',
        code: 'prueba',
        detail: 'detalle que no debe copiarse',
      });
      expect(diagnostic.fail.mock.calls).toEqual([[stage, undefined]]);
      expect(h.host.snapshot()?.endCause).toBe('transport_failed');
    },
  );

  it.each(['capture_reported_error', 'peer_connection_failed', 'transport_failed'] as const)(
    'cuando no hay un fallo más preciso conserva %s sin el mensaje del renderer',
    async (cause) => {
      const diagnostic = trace();
      const h = await harness(undefined, { diagnostic });
      await start(h);
      if (cause === 'capture_reported_error') {
        await h.host.handleCaptureMessage({ type: 'error', code: 'dinámico', detail: 'privado' });
      } else if (cause === 'peer_connection_failed') {
        await h.host.handleCaptureMessage({ type: 'state', state: 'failed', detail: 'privado' });
      } else {
        await h.host.end('transport_failed');
      }
      expect(diagnostic.fail.mock.calls).toEqual([[cause, undefined]]);
      expect(diagnostic.mark).toHaveBeenLastCalledWith('capture_start_requested');
    },
  );

  it('distingue la firma fallida de una oferta enviada y preserva su excepción original', async () => {
    const diagnostic = trace();
    const h = await harness(undefined, { diagnostic, privateKey: new Uint8Array(32) });
    await start(h);
    await expect(h.host.handleCaptureMessage({ type: 'offer', sdp: SDP })).rejects.toThrow();
    expect(diagnostic.mark).toHaveBeenLastCalledWith('offer_received');
    expect(diagnostic.fail.mock.calls.map(([cause]) => cause)).toEqual(['offer_sign_failed']);
    await h.host.end('user_ended_local');
  });

  it('si el observador falla, el host conserva negociación y limpieza ordinarias', async () => {
    const diagnostic = {
      mark: () => {
        throw new Error('observador');
      },
      fail: () => {
        throw new Error('observador');
      },
    };
    const h = await harness(undefined, { diagnostic });
    await start(h);
    await h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
    await h.host.handleCaptureMessage({ type: 'error', code: 'test', detail: 'detalle' });
    expect(h.host.snapshot()?.endCause).toBe('transport_failed');
    expect(h.order).toEqual(['release', 'dispose']);
  });
});

describe('SessionHost', () => {
  it('un par con unattended histórico no inicia la captura sin permiso para este intento', async () => {
    let responder!: (value: { accepted: boolean; granted: Capability[] }) => void;
    const askUser = vi.fn(() => new Promise<{ accepted: boolean; granted: Capability[] }>(
      resolve => { responder = resolve; },
    ));
    const h = await harness(['view', 'control'], { askUser });
    const received: string[] = [];
    h.mobileChannel.subscribe(message => received.push(message.kind));
    const pending = h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view', 'control'] });
    await vi.waitFor(() => expect(askUser).toHaveBeenCalledTimes(1));
    expect(h.host.snapshot()?.state).toBe('awaiting_user');
    expect(h.capture.calls).toEqual([]);
    expect(received).not.toContain('session.accept');
    responder({ accepted: false, granted: [] });
    expect((await pending).ok).toBe(false);
    expect(h.capture.sent).toEqual([]);
    expect(received).not.toContain('session.accept');
  });

  it('completa la negociacion firmada y no entrega la respuesta antes de verificarla', async () => {
    const h = await harness();
    const offers: unknown[] = [];
    h.mobileChannel.subscribe((message) => {
      if (message.kind === 'sdp.offer') offers.push(message.payload);
    });

    await start(h);
    expect(h.dispatcher.displays).toBe(h.capture.displays);
    expect(h.capture.calls).toEqual(['refresh', 'install', 'window', 'send:start']);

    await h.host.handleCaptureMessage({ type: 'offer', sdp: SDP });
    await settle();
    const offer = offers[0] as ReturnType<typeof signSdp>;
    expect(verifySdp(offer, {
      pinnedPublicKey: h.hostIdentity.publicKey,
      expectedSession: SESSION_ID,
      expectedRole: 'offer',
    }).ok).toBe(true);

    const badAnswer = signSdp(h.mobileIdentity.privateKey, 'answer', SESSION_ID, `${SDP}a=x:1\r\n`);
    badAnswer.sdp = SDP;
    await h.mobileChannel.send(signalingMessage('sdp.answer', SESSION_ID, MOBILE_ID, badAnswer));
    await settle();

    expect(h.capture.sent.some((message) => message.type === 'answer')).toBe(false);
    expect(h.host.snapshot()?.endCause).toBe('protocol_error');
  });

  it('activa el indicador y mantiene dos ventanas anti-replay independientes', async () => {
    const h = await harness();
    await activate(h);

    const inputCounter = { seq: 9 };
    const controlCounter = { seq: 0 };
    await h.host.handleCaptureMessage({
      type: 'control',
      channel: 'input',
      raw: controlRaw({ type: 'mouse.move', x: 0.25, y: 0.5 }, inputCounter, h.now.value),
    });
    await h.host.handleCaptureMessage({
      type: 'control',
      channel: 'control',
      raw: controlRaw({ type: 'key.press', key: 'enter', modifiers: [] }, controlCounter, h.now.value),
    });

    expect(h.dispatcher.dispatched.map((message) => message.type)).toEqual([
      'mouse.move',
      'key.press',
    ]);
    expect(h.indicator.show).toHaveBeenCalledWith(
      expect.objectContaining({ controlling: true, deviceName: 'Pixel de Daniel' }),
    );
  });

  it('corta si una renegociacion firmada cambia la huella DTLS', async () => {
    const h = await harness();
    await activate(h);
    const changed = signSdp(
      h.mobileIdentity.privateKey,
      'answer',
      SESSION_ID,
      'v=0\r\na=fingerprint:sha-256 DD:EE:FF\r\n',
    );

    await h.mobileChannel.send(signalingMessage('sdp.answer', SESSION_ID, MOBILE_ID, changed));
    await settle();

    expect(h.host.snapshot()?.endCause).toBe('protocol_error');
    expect(h.order).toEqual(['release', 'dispose']);
  });

  it('rechaza el canal equivocado antes de consumir su secuencia', async () => {
    const h = await harness();
    await activate(h);
    const counter = { seq: 0 };

    await h.host.handleCaptureMessage({
      type: 'control',
      channel: 'input',
      raw: controlRaw({ type: 'key.press', key: 'enter', modifiers: [] }, counter, h.now.value),
    });
    counter.seq = 0;
    await h.host.handleCaptureMessage({
      type: 'control',
      channel: 'input',
      raw: controlRaw({ type: 'mouse.move', x: 0.5, y: 0.5 }, counter, h.now.value),
    });

    expect(h.dispatcher.dispatched.map((message) => message.type)).toEqual(['mouse.move']);
  });

  it('avisa de la entrada protegida una vez y sólo reanuda al ejecutar una tecla o movimiento', async () => {
    const onLog = vi.fn();
    const h = await harness(['view', 'control'], { onLog });
    await activate(h);
    const counters = { input: { seq: 0 }, control: { seq: 0 } };
    function send(channel: 'input' | 'control', message: ControlMessage) {
      return h.host.handleCaptureMessage({
        type: 'control', channel, raw: controlRaw(message, counters[channel], h.now.value),
      });
    }
    const failure = { ok: false, reason: 'detalle privado de prueba' };
    let result: { ok: boolean; protectedInput?: boolean } = failure;
    vi.spyOn(h.dispatcher, 'dispatch').mockImplementation(() => result);
    const notices = () => h.capture.sent.filter(m => m.type === 'input.protection').map(m => m.paused);
    const move = { type: 'mouse.move', x: 0.25, y: 0.5 } as const;
    const key = { type: 'key.text', text: 'a' } as const;
    await send('input', move);
    expect(notices()).toEqual([]);
    result = { ...failure, protectedInput: true };
    await send('input', move);
    await send('control', key);
    expect(notices()).toEqual([true]);
    result = { ok: true };
    await send('control', { type: 'monitor.select', monitorId: 'monitor-1' });
    await send('control', { type: 'input.release_all' });
    result = failure;
    await send('input', move);
    expect(notices()).toEqual([true]);
    result = { ok: true };
    await send('control', key);
    await send('input', move);
    expect(notices()).toEqual([true, false]);
    expect(JSON.stringify(onLog.mock.calls)).not.toContain(failure.reason);
  });

  it.each([false, true])('retirar entrada se aplica antes de otro lote y conserva el vídeo aunque falle una liberación (%s)', async fail => {
    const h = await harness();
    await activate(h);
    const release = vi.spyOn(h.dispatcher, 'releaseAll').mockImplementation(() => {
      expect(h.host.hasLiveControl()).toBe(true);
      if (fail) throw new Error('liberación pendiente');
    });
    h.host.withdrawControl();
    h.host.withdrawControl();
    expect(release).toHaveBeenCalledOnce();
    expect(h.host.hasLiveControl()).toBe(false);
    expect(h.host.snapshot()).toMatchObject({ state: 'active', granted: ['view'] });
    expect(h.indicator.update).toHaveBeenCalledWith(expect.objectContaining({ controlling: false }));
    expect(h.capture.sent).toContainEqual({ type: 'input.revoked' });
    const counters = { input: { seq: 0 }, control: { seq: 0 } };
    const send = (channel: 'input' | 'control', message: ControlMessage) => h.host.handleCaptureMessage({
      type: 'control', channel, raw: controlRaw(message, counters[channel], h.now.value),
    });
    await send('input', { type: 'mouse.move', x: 0.5, y: 0.5 });
    await send('control', { type: 'key.text', text: 'a' });
    expect(h.dispatcher.dispatched).toEqual([]);
    await send('control', { type: 'quality.set', preset: 'saver' });
    expect(h.capture.sent).toContainEqual(expect.objectContaining({ type: 'quality', quality: { preset: 'saver' } }));
    expect(h.capture.calls).not.toContain('dispose');
    expect(h.host.isViewing()).toBe(true);
  });

  it('una sesion de solo visualizacion no mueve el raton', async () => {
    const h = await harness(['view']);
    await activate(h);
    const counter = { seq: 0 };

    await h.host.handleCaptureMessage({
      type: 'control',
      channel: 'input',
      raw: controlRaw({ type: 'mouse.move', x: 0.5, y: 0.5 }, counter, h.now.value),
    });

    expect(h.dispatcher.dispatched).toEqual([]);
    expect(h.indicator.show).toHaveBeenCalledWith(expect.objectContaining({ controlling: false }));
  });

  it('traslada los límites de calidad y la secuencia del canal fiable en una sesión de sólo ver', async () => {
    const h = await harness(['view']);
    await activate(h);
    const counter = { seq: 0 };
    const quality = { preset:'custom',maxFps:144,maxBitrateKbps:7800,maxHeight:720,
      contentHint:'text',degradationPreference:'balanced',adaptiveBitrate:true } as const;
    await h.host.handleCaptureMessage({ type:'control',channel:'control',
      raw:controlRaw({type:'quality.set',...quality},counter,h.now.value) });
    expect(h.capture.sent).toContainEqual({ type:'quality', quality, requestSeq:counter.seq });
  });

  it('aplica el limite de control en bytes UTF-8 antes del despacho', async () => {
    const h = await harness();
    await activate(h);
    const raw = JSON.parse(
      controlRaw({ type: 'mouse.move', x: 0.5, y: 0.5 }, { seq: 0 }, h.now.value),
    ) as Record<string, unknown>;
    // Zod elimina campos desconocidos, asi que sin el limite de bytes este
    // relleno cruzaria el IPC y el movimiento acabaria ejecutandose.
    raw['padding'] = '界'.repeat(6_000);

    await h.host.handleCaptureMessage({
      type: 'control',
      channel: 'input',
      raw: JSON.stringify(raw),
    });

    expect(h.dispatcher.dispatched).toEqual([]);
  });

  it('la revocacion en caliente corta una sesion activa', async () => {
    const h = await harness();
    await activate(h);
    h.active.value = false;

    await h.host.checkNow();

    expect(h.host.snapshot()?.endCause).toBe('device_revoked');
    expect(h.order).toEqual(['release', 'dispose']);
    expect(h.transport.openChannels()).toBe(1);
  });

  it('revocar antes de la siguiente pulsación libera la entrada sin esperar al temporizador', async () => {
    const h = await harness();
    await activate(h);
    h.active.value = false;
    await h.host.handleCaptureMessage({ type: 'control', channel: 'control',
      raw: controlRaw({ type: 'key.press', key: 'enter', modifiers: [] }, { seq: 0 }, h.now.value) });
    expect(h.dispatcher.dispatched).toEqual([]);
    expect(h.order).toEqual(['release', 'dispose']);
  });

  it('una decisión local que llega tras la revocación no anuncia permisos', async () => {
    let valid = true;
    const h = await harness(['view'], {
      policy: { devicePermissions: ['view'], deviceActive: true, unattended: false },
      isDeviceActive: () => valid,
      askUser: async () => { valid = false; return { accepted: true, granted: ['view'] }; },
    });
    const messages: string[] = [];
    h.mobileChannel.subscribe(message => messages.push(message.kind));
    const result = await h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] });
    expect(result.ok).toBe(false);
    expect(messages).not.toContain('session.accept');
    expect(h.capture.sent).toEqual([]);
  });

  it('descarta señalización ya encolada si se corta la sesión antes de procesarla', async () => {
    const h = await harness();
    const channel = await h.transport.open(SESSION_ID, HOST_ID);
    vi.spyOn(h.transport, 'open').mockResolvedValue(channel);
    const subscribe = vi.spyOn(channel, 'subscribe');
    await start(h);
    subscribe.mock.calls[0]![0](signalingMessage('ice.candidate', SESSION_ID, MOBILE_ID,
      { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 }));
    await h.host.end('user_ended_local');
    await settle();
    expect(h.capture.sent.filter(message => message.type === 'ice')).toEqual([]);
  });

  it('un cambio de pantallas pendiente no modifica el dispatcher después del corte', async () => {
    const h = await harness();
    await start(h);
    let release!: (displays: CapturableDisplay[]) => void;
    vi.spyOn(h.capture, 'refreshDisplays').mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const screenEvent = h.host.displaysChanged();
    await h.host.end('user_ended_local');
    release([display('tardío')]);
    await screenEvent;
    expect(h.dispatcher.displays.map(item => item.id)).toEqual(['monitor-1']);
  });

  it('ignora al remitente ajeno aunque comparta el identificador de sesión', async () => {
    const h = await harness();
    await start(h);
    const otherId = '55555555-5555-4555-8555-555555555555';
    const other = await h.transport.open(SESSION_ID, otherId);
    await other.send(signalingMessage('session.end', SESSION_ID, otherId, { cause: 'user_ended_local' }));
    await settle();
    expect(h.order).toEqual([]);
    expect(h.host.snapshot()?.state).not.toBe('ended');
    await other.close();
  });

  it('cortar mientras se prepara la ventana impide empezar la captura', async () => {
    const h = await harness();
    let ready!: () => void;
    const loading = new Promise<void>(resolve => { ready = resolve; });
    const ensureWindow = vi.spyOn(h.capture, 'ensureWindow').mockReturnValue(loading);
    const pending = h.host.start({ sessionId: SESSION_ID, deviceId: MOBILE_ID, requested: ['view'] });
    await vi.waitFor(() => expect(ensureWindow).toHaveBeenCalledOnce());
    await h.host.end('user_ended_local');
    ready();
    expect((await pending).ok).toBe(false);
    expect(h.capture.sent.some(c => c.type === 'start')).toBe(false);
  });

  it('si abrir la senalizacion falla tambien libera antes de disponer captura', async () => {
    const h = await harness(undefined, {
      signaling: {
        open: async () => {
          throw new Error('sin red');
        },
      },
    });

    const result = await h.host.start({
      sessionId: SESSION_ID,
      deviceId: MOBILE_ID,
      requested: ['view'],
    });

    expect(result.ok).toBe(false);
    expect(h.host.snapshot()?.endCause).toBe('transport_failed');
    expect(h.order).toEqual(['release', 'dispose']);
  });

  it.each(SESSION_END_CAUSES)('si termina por %s libera la entrada antes de la captura', async (cause) => {
    const h = await harness();
    await start(h);

    await h.host.end(cause as SessionEndCause);

    expect(h.order).toEqual(['release', 'dispose']);
    expect(h.indicator.hide).toHaveBeenCalledOnce();
  });

  it('al cambiar pantallas vuelve a compartir la misma lista y cambia la captura', async () => {
    const h = await harness();
    await start(h);
    const newDisplays = [display('monitor-2', 'screen:2:0')];
    h.capture.displays = newDisplays;

    await h.host.displaysChanged();

    expect(h.dispatcher.displays).toBe(newDisplays);
    expect(h.capture.sent.at(-1)).toEqual(
      expect.objectContaining({ type: 'switch-monitor', monitorId: 'monitor-2' }),
    );
  });

  it('ofrece al visor solo las pantallas capturables e identifica la seleccionada', async () => {
    const h = await harness();
    h.capture.displays = [display(), { ...display('privada'), sourceId: null }];
    await start(h);
    expect(h.capture.sent.find(m => m.type === 'start')).toMatchObject({
      monitorId: 'monitor-1', monitors: [{ id: 'monitor-1', label: 'monitor-1' }],
    });
  });

  it('la ranura de main enruta eventos y corta la sesion al apagar Luxy', async () => {
    const h = await harness();
    const slot = new SessionHostSlot();
    expect(slot.adopt(h.host)).toBe(true);
    await start(h);

    await slot.handleCaptureMessage({ type: 'offer', sdp: SDP });
    await slot.end('host_shutdown');

    expect(h.order).toEqual(['release', 'dispose']);
    expect(h.host.snapshot()?.endCause).toBe('host_shutdown');
  });
});
