import { installCanvas, testFrame } from './native-video-fixture.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FromCapture, ToCapture } from '../../shared/capture-ipc.js';

type Point = 'display' | 'peer' | 'setup' | 'offer' | 'description' | 'ipc';
type Options = {
  fail?: Point;
  errorName?: string;
  audio?: 'available' | 'unavailable';
  holdDisplay?: boolean;
  noLocal?: boolean;
  noSdp?: boolean;
  rejectDiagnostic?: boolean;
};
const sensitive = 'detalle de prueba que no debe figurar en el diagnóstico';

async function setup(options: Options = {}) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const order: string[] = [];
  const messages: FromCapture[] = [];
  const wire = vi.fn();
  const openSound = vi.fn(async () => options.audio === 'available');
  const stopSound = vi.fn();
  const audioTrack = { readyState: 'live' };
  const replaceTrack = vi.fn(async () => {});
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [] };
  const mediaError = () => new DOMException(sensitive, options.errorName ?? 'UnknownError');
  function check(point: Point) {
    order.push(point);
    if (options.fail === point) throw point === 'display' ? mediaError() : Error(sensitive);
  }
  let command!: (event: ToCapture) => void;
  let release!: () => void;
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    luxyCapture: {
      onCommand: (fn: typeof command) => { command = fn; },
      openSystemAudio: openSound,
      stopSystemAudio: stopSound,
      async readNativeFrame() {
        check('display');
        if (options.holdDisplay) await new Promise<void>((done) => { release = done; });
        return testFrame();
      },
      send: (message: FromCapture) => {
        if (message.type === 'offer') check('ipc');
        messages.push(message);
        if (message.type === 'diagnostic') {
          order.push(message.stage);
          if (options.rejectDiagnostic) throw Error(sensitive);
        }
      },
    },
  });
  const { canvas } = installCanvas(stream);
  if (options.audio) {
    const element = { srcObject: { getAudioTracks: () => [audioTrack] }, remove: vi.fn(), addEventListener: vi.fn() };
    vi.stubGlobal('document', { createElement: (tag: string) => tag === 'audio' ? element : canvas, body: { append: vi.fn() } });
  }
  vi.stubGlobal('RTCRtpSender', { getCapabilities: () => null });
  vi.stubGlobal('RTCPeerConnection', class {
    localDescription: RTCSessionDescriptionInit | null = null;
    constructor() { check('peer'); }
    addTransceiver(source: unknown) {
      check('setup');
      if (source === 'audio') return { sender: { replaceTrack } };
      return { sender: { getParameters: () => ({ encodings: [] }), setParameters: async () => {} } };
    }
    createDataChannel() { return { readyState: options.audio ? 'open' : 'connecting', send: wire }; }
    async createOffer() {
      check('offer');
      return { type: 'offer', sdp: options.noSdp ? undefined : 'oferta privada de prueba' };
    }
    async setLocalDescription() {
      check('description');
      if (!options.noLocal) this.localDescription = { type: 'offer', sdp: 'SDP local privado de prueba' };
    }
    async setRemoteDescription() { throw Error(sensitive); }
    close() {}
  });
  await import('./main.js');
  async function settled() {
    for (let i = 0; i < 24; i++) await Promise.resolve();
  }
  async function start(diagnostics = true) {
    const now = Date.now();
    command({
      type: 'start', ...(diagnostics ? { diagnostics: true } : {}),
      sessionId: 'sesion-privada', sourceId: 'fuente-privada', monitorId: 'privado',
      sourceHeight: 800, audio: !!options.audio, quality: { preset: 'balanced' }, iceServers: [],
      deadline: { wall: now + 30000, monotonic: Math.ceil(performance.timeOrigin + performance.now()) + 30000 },
    });
    await settled();
  }
  const diagnostic = () => messages.filter((m) => m.type === 'diagnostic');
  return { start, settled, order, messages, diagnostic, command, wire, track, openSound, stopSound, replaceTrack, release: () => release() };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('diagnóstico local de creación de la oferta', () => {
  it('marca los hitos después de las operaciones efectivas y antes del envío al main', async () => {
    const f = await setup();
    await f.start();
    expect(f.order).toEqual([
      'display_requested', 'display', 'display_acquired', 'peer', 'peer_created', 'setup',
      'offer', 'offer_created', 'description', 'local_description_set', 'ipc',
    ]);
    for (const event of f.diagnostic()) expect(Object.keys(event).sort()).toEqual(['stage', 'type']);
    expect(f.messages).toContainEqual({ type: 'offer', sdp: 'SDP local privado de prueba' });
    expect(f.wire).not.toHaveBeenCalled();
  });

  it.each([
    ['display', 'NotAllowedError', 'display_denied'],
    ['display', 'SecurityError', 'display_denied'],
    ['display', 'NotFoundError', 'display_unavailable'],
    ['display', 'NotReadableError', 'display_unavailable'],
    ['display', 'otro tipo privado', 'display_failed'],
    ['peer', undefined, 'peer_failed'],
    ['setup', undefined, 'media_setup_failed'],
    ['offer', undefined, 'offer_failed'],
    ['description', undefined, 'local_description_failed'],
    ['ipc', undefined, 'offer_ipc_failed'],
  ] as const)('acota el primer fallo de %s (%s) a %s', async (fail, errorName, expected) => {
    const f = await setup({ fail, errorName });
    await f.start();
    f.command({ type: 'answer', sdp: 'simulada' });
    await f.settled();
    const events = f.diagnostic();
    expect(events.at(-1)).toEqual({ type: 'diagnostic', stage: expected });
    expect(events.filter((event) => event.stage === expected)).toHaveLength(1);
    expect(JSON.stringify(events)).not.toMatch(/privad|sesion-|SDP|simulada/);
    expect(f.messages.some(m => m.type === 'offer')).toBe(false);
    expect(f.messages).toContainEqual(expect.objectContaining({ type: 'state', state: 'failed' }));
    expect(f.wire).not.toHaveBeenCalled();
  });

  it.each([true, false])('permite la operación habitual sin diagnóstico, con fallo %s', async (failure) => {
    const f = await setup(failure ? { fail: 'offer' } : {});
    await f.start(false);
    expect(f.diagnostic()).toEqual([]);
    expect(f.messages.some(m => m.type === 'offer')).toBe(!failure);
  });

  it.each(['available', 'unavailable'] as const)('reserva audio y lo intenta una sola vez cuando la salida está %s', async audio => {
    const f = await setup({ audio });
    await f.start();
    expect(f.order.filter(x => x === 'display')).toHaveLength(1);
    expect(f.order.filter(x => x === 'setup')).toHaveLength(2);
    expect(f.openSound).not.toHaveBeenCalled();
    f.command({ type: 'audio.start', muteHost: true });
    f.command({ type: 'audio.start', muteHost: false });
    await f.settled();
    expect(f.openSound).toHaveBeenCalledOnce();
    expect(f.replaceTrack).toHaveBeenCalledTimes(audio === 'available' ? 1 : 0);
    expect(f.wire).toHaveBeenCalledWith(JSON.stringify({ type: 'audio.state', status: audio === 'available' ? 'active' : 'unavailable' }));
    expect(f.messages.some(m => m.type === 'error')).toBe(false);
    expect(f.diagnostic().map(x => x.stage)).toEqual([
      'display_requested', 'display_acquired', 'peer_created', 'offer_created', 'local_description_set',
    ]);
    expect(f.messages.some(m => m.type === 'offer')).toBe(true);
    f.command({ type: 'stop', reason: 'fin' });
    expect(f.stopSound).toHaveBeenCalledOnce();
  });

  it('no afirma que esté instalada una descripción local ausente', async () => {
    const f = await setup({ noLocal: true });
    await f.start();
    expect(f.diagnostic().map(x => x.stage)).not.toContain('local_description_set');
    expect(f.messages).toContainEqual({ type: 'offer', sdp: 'oferta privada de prueba' });
  });

  it('clasifica la ausencia de ambos SDP antes de intentar el envío', async () => {
    const f = await setup({ noLocal: true, noSdp: true });
    await f.start();
    expect(f.diagnostic().at(-1)?.stage).toBe('local_description_failed');
    expect(f.order).not.toContain('ipc');
  });

  it('la pérdida del diagnóstico no interrumpe la oferta', async () => {
    const f = await setup({ rejectDiagnostic: true });
    await f.start();
    expect(f.messages).toContainEqual({ type: 'offer', sdp: 'SDP local privado de prueba' });
    expect(f.messages.some(m => m.type === 'state' && m.state === 'failed')).toBe(false);
  });

  it('un fotograma entregado tras el corte no crea pista ni añade hitos', async () => {
    const f = await setup({ holdDisplay: true });
    await f.start();
    f.command({ type: 'stop', reason: 'fin' });
    f.release();
    await f.settled();
    expect(f.diagnostic()).toEqual([{ type: 'diagnostic', stage: 'display_requested' }]);
    expect(f.track.stop).not.toHaveBeenCalled();
    expect(f.order).not.toContain('peer');
  });
});
