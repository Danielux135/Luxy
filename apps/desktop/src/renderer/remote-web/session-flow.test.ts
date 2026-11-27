import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fromBase64Url,
  generateIdentity,
  signSdp,
  toBase64Url,
  verifySdp,
  type SignedSdp,
} from '@luxy/remote-crypto';
import {
  signalingMessage,
  type SignalingListener,
  type SignalingMessage,
} from '@luxy/remote-protocol';
import { ViewerSession } from './session.js';
import { ViewerConnectionTrace } from './connection-trace.js';
import type { ViewerIdentity } from './store.js';

const wire = vi.hoisted(() => ({
  publish: vi.fn<(message: SignalingMessage) => Promise<void>>(),
  request: vi.fn<(message: SignalingMessage) => Promise<void>>(),
  close: vi.fn<() => Promise<void>>(),
  listener: null as SignalingListener | null,
}));
vi.mock('@luxy/remote-protocol', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  GatewaySignalingTransport: class {
    async open() {
      return {
        close: wire.close,
        send: wire.publish,
        subscribe: (listener: SignalingListener) => {
          wire.listener = listener;
        },
      };
    }
    sendRequest = wire.request;
  },
}));

const gateway = 'https://gateway.test';
const host = generateIdentity();
const hostKey = toBase64Url(host.publicKey);
const hostId = crypto.randomUUID();
const deviceId = crypto.randomUUID();
const sdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('BC').join(':') + '\r\n';

class TestPeer {
  static current: TestPeer | null = null;
  connectionState = 'connected';
  iceConnectionState: RTCIceConnectionState = 'new';
  oniceconnectionstatechange: (() => void) | null = null;
  onicecandidate: ((event: {candidate: RTCIceCandidateInit | null}) => void) | null = null;
  ontrack: ((event: { track: {kind: string} }) => void) | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  localDescription: RTCSessionDescriptionInit | null = null;
  ondatachannel: ((event: { channel: unknown }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  close = vi.fn();
  addIceCandidate = vi.fn();
  getStats = vi.fn(async () => new Map<string, object>());
  constructor() {
    TestPeer.current = this;
  }
  async setRemoteDescription(description: RTCSessionDescriptionInit) {
    this.remoteDescription = description;
  }
  async createAnswer() {
    return { type: 'answer' as const, sdp };
  }
  async setLocalDescription(description: RTCSessionDescriptionInit) {
    this.localDescription = description;
  }
}
let identity: ViewerIdentity;
const ended = vi.fn();
const textAvailable = vi.fn();
const status = vi.fn();
const diagnostic = vi.fn<(report: string) => void>();
const media = vi.fn<(_stream: MediaStream, firstFrame: () => void) => void>();
let session: ViewerSession;
beforeEach(async () => {
  vi.clearAllMocks();
  wire.listener = null;
  wire.request.mockResolvedValue();
  wire.publish.mockResolvedValue();
  wire.close.mockResolvedValue();
  TestPeer.current = null;
  vi.stubGlobal('RTCPeerConnection', TestPeer);
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  identity = {
    privateKey: keys.privateKey,
    publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))),
  };
});
afterEach(() => {
  session?.close('Fin de prueba');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function start(control: boolean) {
  const pair = { deviceId, hostId, hostKey, name: 'Casa' };
  session = new ViewerSession(pair, identity, gateway, control, {
    status,
    media,
    diagnostic,
    monitors: vi.fn(),
    textAvailable,
    ended,
  });
  await session.start();
  const request = wire.request.mock.calls[0]?.[0];
  if (!request) throw new Error('Falta la solicitud');
  return request.sessionId;
}
const deliver = (sid: string, kind: SignalingMessage['kind'], data: unknown, from = hostId) => {
  wire.listener?.(signalingMessage(kind, sid, from, data));
};
const offer = (sid: string) => signSdp(host.privateKey, 'offer', sid, sdp);

function selectedRouteStats() {
  return new Map<string, Record<string, unknown>>([
    ['transporte', { type: 'transport', selectedCandidatePairId: 'pareja-privada' }],
    ['pareja-privada', { type: 'candidate-pair', state: 'succeeded', nominated: true,
      localCandidateId: 'local', remoteCandidateId: 'remota' }],
    ['local', { type: 'local-candidate', candidateType: 'host', protocol: 'udp' }],
    ['remota', { type: 'remote-candidate', candidateType: 'srflx', protocol: 'udp',
      address: '198.51.100.1', port: 49352 }],
  ]);
}

describe('ruta seleccionada en el diagnóstico del visor', () => {
  it.each([
    ['pareja nominada de reserva', 'transporte', { selectedCandidatePairId: 'distinta' }],
    ['pareja sin éxito', 'pareja-privada', { state: 'in-progress' }],
    ['IPv6', 'remota', { address: '2001:db8::2' }],
    ['dirección oculta', 'remota', { address: null }],
    ['candidato mDNS', 'remota', { address: 'oculta.local' }],
    ['candidata del propio host', 'remota', { candidateType: 'host' }],
    ['protocolo TCP', 'remota', { protocol: 'tcp' }],
    ['cliente con repetidor', 'local', { candidateType: 'relay' }],
    ['varios transportes', 'otro-transporte', { type: 'transport', selectedCandidatePairId: 'otra' }],
  ] as const)('omite el hito ante %s', async (_case, key, change) => {
    const stats = selectedRouteStats();
    stats.set(key, { ...stats.get(key), ...change });
    const trace = new ViewerConnectionTrace(diagnostic);
    await trace.inspectSelectedRoute({ getStats: async () => stats } as unknown as RTCPeerConnection);
    expect(diagnostic).not.toHaveBeenCalled();
  });

  it('un puerto distinto confirma sólo la ruta UDP IPv4', async () => {
    const stats = selectedRouteStats();
    stats.get('remota')!.port = 59567;
    const trace = new ViewerConnectionTrace(diagnostic);
    await trace.inspectSelectedRoute({ getStats: async () => stats } as unknown as RTCPeerConnection);
    expect(diagnostic.mock.lastCall?.[0]).toContain('ICE usa UDP hacia la IPv4 reflejada del host');
    expect(diagnostic.mock.lastCall?.[0]).not.toContain('por el puerto preparado');
  });
});

describe('negociación atendida del visor', () => {
  it('distingue el plazo de aceptación del plazo sin oferta incluso en el borde', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
    await start(false);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(ended).toHaveBeenLastCalledWith(expect.stringContaining('sin recibir la autorización'));
    wire.request.mockClear();
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view'] });
    ended.mockClear();
    await vi.advanceTimersByTimeAsync(99_999);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toHaveBeenCalledWith(expect.stringContaining('sin recibir la oferta'));
    const report = diagnostic.mock.lastCall?.[0];
    expect(report).toContain('Autorización recibida');
    expect(report).not.toContain('Oferta recibida');
  });

  it('sitúa el acuse del gateway, distingue el fallo de ICE y descarta contenido privado', async () => {
    const sid = await start(false);
    const sample = 'candidate:99 1 udp 1 192.0.2.12 3456 typ host';
    deliver(sid, 'session.accept', {granted: ['view']});
    deliver(sid, 'ice.candidate', {candidate: sample, sdpMid: '0', sdpMLineIndex: 0});
    let acknowledge: (() => void) | undefined;
    wire.publish.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(acknowledge).toBeTypeOf('function'));
    expect(diagnostic.mock.lastCall?.[0]).toContain('Enviando respuesta');
    expect(diagnostic.mock.lastCall?.[0]).not.toContain('Respuesta confirmada por el gateway');
    const peer = TestPeer.current!;
    peer.onicecandidate?.({candidate: {candidate: sample, sdpMid: '0', sdpMLineIndex: 0}});
    expect(diagnostic.mock.lastCall?.[0]).toContain('Primer candidato ICE local obtenido');
    expect(diagnostic.mock.lastCall?.[0]).not.toContain('Primer candidato ICE local confirmado');
    acknowledge?.();
    await vi.waitFor(() => expect(diagnostic.mock.lastCall?.[0]).toContain('Primer candidato ICE local confirmado'));
    expect(diagnostic.mock.lastCall?.[0]).toContain('Respuesta confirmada por el gateway');
    peer.iceConnectionState = 'failed';
    peer.oniceconnectionstatechange?.();
    peer.connectionState = 'failed';
    peer.onconnectionstatechange?.();
    const report = diagnostic.mock.lastCall?.[0] ?? '';
    expect(report).toMatch(/Oferta recibida[\s\S]+Oferta autenticada[\s\S]+Descripción remota aplicada/);
    expect(report).toContain('Primer candidato ICE del host recibido');
    expect(report).toContain('ICE no pudo establecer la ruta');
    for (const secret of [hostId, deviceId, sid, gateway, sdp, sample, hostKey]) expect(report).not.toContain(secret);
    session.close('contenido privado posterior');
    peer.onconnectionstatechange?.();
    expect(diagnostic.mock.lastCall?.[0]).toBe(report);
  });

  it('consulta la ruta al conectar y la confirma al primer fotograma si antes faltaban datos', async () => {
    const sid = await start(false);
    vi.stubGlobal('MediaStream', class {});
    deliver(sid, 'session.accept', {granted: ['view']});
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const peer = TestPeer.current!;
    peer.getStats.mockRejectedValueOnce(new Error('texto privado del navegador'));
    peer.onconnectionstatechange?.();
    expect(peer.getStats).toHaveBeenCalledTimes(1);
    expect(status.mock.lastCall?.[0]).toBe('Conectado en modo de visualización.');
    peer.getStats.mockResolvedValueOnce(selectedRouteStats());
    peer.ontrack?.({track: {kind: 'video'}});
    media.mock.lastCall?.[1]();
    await vi.waitFor(() => expect(diagnostic.mock.lastCall?.[0]).toContain('por el puerto preparado'));
    expect(peer.getStats).toHaveBeenCalledTimes(2);
    expect(ended).not.toHaveBeenCalled();
    const report = diagnostic.mock.lastCall![0];
    for (const secret of ['198.51.100.1', '49352', 'pareja-privada', 'texto privado', sid]) {
      expect(report).not.toContain(secret);
    }
  });

  it('registra la primera imagen al presentarla, no al recibir una pista o conectar el peer', async () => {
    const sid = await start(false);
    vi.stubGlobal('MediaStream', class {});
    deliver(sid, 'session.accept', {granted: ['view']});
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const peer = TestPeer.current!;
    peer.ontrack?.({track: {kind: 'video'}});
    peer.onconnectionstatechange?.();
    const before = diagnostic.mock.lastCall?.[0] ?? '';
    expect(before).toContain('Pista de vídeo recibida');
    expect(before).toContain('WebRTC conectado');
    expect(before).not.toContain('Primera imagen presentada');
    media.mock.lastCall?.[1]();
    expect(diagnostic.mock.lastCall?.[0]).toContain('Primera imagen presentada');
  });

  it('distingue la expiración después de responder y conserva el último informe ante callbacks tardíos', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
    const sid = await start(false);
    deliver(sid, 'session.accept', {granted: ['view']});
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(diagnostic.mock.lastCall?.[0]).toContain('Respuesta confirmada por el gateway'));
    await vi.advanceTimersByTimeAsync(100_000);
    expect(ended.mock.lastCall?.[0]).toContain('sin confirmar una ruta ICE');
    const report = diagnostic.mock.lastCall?.[0];
    TestPeer.current?.onconnectionstatechange?.();
    expect(diagnostic.mock.lastCall?.[0]).toBe(report);
  });
  it.each([true, false])('sólo muestra transiciones válidas con permiso de control (%s)', async control => {
    const sid = await start(true);
    deliver(sid, 'session.accept', { granted: control ? ['view', 'control'] : ['view'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const reliable = {
      label: 'luxy-control', ordered: true, maxRetransmits: null, maxPacketLifeTime: null,
      readyState: 'open', bufferedAmount: 0, send: vi.fn(),
      onmessage: null as ((event: { data: string }) => void) | null,
    };
    const fast = { ...reliable, label: 'luxy-input', ordered: false, maxRetransmits: 0 };
    TestPeer.current?.ondatachannel?.({ channel: reliable });
    TestPeer.current?.ondatachannel?.({ channel: fast });
    expect(fast.onmessage).toBeNull();
    const notify = (paused: unknown, extra = {}) =>
      reliable.onmessage?.({ data: JSON.stringify({ type: 'input.protection', paused, ...extra }) });
    expect(textAvailable).toHaveBeenLastCalledWith(control);
    expect(session.send({ type: 'key.text', text: 'antes' })).toBe(control);
    expect(session.send({ type: 'key.text', text: '\u0000'.repeat(4096) })).toBe(false);
    status.mockClear();
    notify(false);
    notify('true');
    notify(true, { reason: 'título privado' });
    notify(true, { type: 'inesperado' });
    expect(status).not.toHaveBeenCalled();
    notify(true);
    expect(textAvailable).toHaveBeenLastCalledWith(false);
    expect(session.send({ type: 'key.text', text: 'pausa' })).toBe(false);
    if (control) TestPeer.current?.onconnectionstatechange?.();
    notify(true);
    notify(false);
    notify(false);
    expect(status.mock.calls).toEqual(control ? [
      ['Windows ha pausado el control remoto del ratón y el teclado en el host.'],
      ['El control remoto del ratón y el teclado se ha reanudado.'],
    ] : []);
    expect(textAvailable).toHaveBeenLastCalledWith(control);
    session.close('Fin de prueba');
    expect(textAvailable).toHaveBeenLastCalledWith(false);
    status.mockClear();
    notify(true);
    expect(status).not.toHaveBeenCalled();
  });

  it('solo negocia después de la aceptación y de autenticar al host', async () => {
    const sid = await start(false);
    expect(wire.request.mock.calls[0]?.[0].payload).toMatchObject({
      mode: 'attended',
      requested: ['view'],
    });
    deliver(sid, 'session.accept', { granted: ['view'] }, crypto.randomUUID());
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    expect(TestPeer.current).toBeNull();
  });
  it('una oferta firmada por otra identidad no llega a WebRTC', async () => {
    const sid = await start(true);
    deliver(sid, 'session.accept', { granted: ['view', 'control'] });
    deliver(sid, 'sdp.offer', signSdp(generateIdentity().privateKey, 'offer', sid, sdp));
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    expect(TestPeer.current).toBeNull();
  });
  it('acepta ICE adelantado, firma la respuesta y conserva el modo de solo vista', async () => {
    const sid = await start(true);
    deliver(sid, 'session.accept', { granted: ['view'] });
    const ice = { candidate: '', sdpMid: '0', sdpMLineIndex: 0 };
    deliver(sid, 'ice.candidate', ice);
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const answer = wire.publish.mock.calls
      .map(([message]) => message)
      .find((message) => message.kind === 'sdp.answer');
    expect(
      verifySdp(answer?.payload as SignedSdp, {
        expectedRole: 'answer',
        expectedSession: sid,
        pinnedPublicKey: fromBase64Url(identity.publicKey),
      }).ok,
    ).toBe(true);
    const peer = TestPeer.current;
    expect(peer?.addIceCandidate).toHaveBeenCalledWith(ice);
    expect(diagnostic.mock.lastCall?.[0]).not.toContain('Primer candidato ICE del host');
    const send = vi.fn();
    peer?.ondatachannel?.({
      channel: {
        label: 'luxy-control',
        ordered: true,
        maxRetransmits: null,
        maxPacketLifeTime: null,
        readyState: 'open',
        bufferedAmount: 0,
        send,
      },
    });
    expect(session.send({ type: 'key.text', text: 'k' })).toBe(false);
    expect(session.send({ type: 'monitor.select', monitorId: '2' })).toBe(true);
    expect(JSON.parse(send.mock.calls[0]?.[0])).toMatchObject({
      sid,
      seq: 1,
      msg: { type: 'monitor.select', monitorId: '2' },
    });
    session.close('Cierre local');
    expect(session.send({ type: 'monitor.select', monitorId: '1' })).toBe(false);
    expect(peer?.close).toHaveBeenCalledOnce();
  });
  it('control autorizado separa movimientos y botones, y al desconectar impide nuevos envíos', async () => {
    const sid = await start(true);
    deliver(sid, 'session.accept', { granted: ['view', 'control'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const peer = TestPeer.current;
    const reliable = vi.fn();
    const fast = vi.fn();
    const channel = {
      ordered: true,
      maxRetransmits: null,
      maxPacketLifeTime: null,
      readyState: 'open',
      bufferedAmount: 0,
    };
    peer?.ondatachannel?.({ channel: { ...channel, label: 'luxy-control', send: reliable } });
    peer?.ondatachannel?.({
      channel: { ...channel, label: 'luxy-input', send: fast, ordered: false, maxRetransmits: 0 },
    });
    expect(session.send({ type: 'mouse.move', x: 0.4, y: 0.6 })).toBe(true);
    expect(
      session.send({ type: 'mouse.button', action: 'down', button: 'left', x: 0.4, y: 0.6 }),
    ).toBe(true);
    expect(session.send({ type: 'input.release_all' })).toBe(true);
    expect(JSON.parse(fast.mock.calls[0]?.[0])).toMatchObject({
      sid,
      seq: 1,
      msg: { type: 'mouse.move' },
    });
    expect(JSON.parse(reliable.mock.calls[1]?.[0])).toMatchObject({
      sid,
      seq: 2,
      msg: { type: 'input.release_all' },
    });
    deliver(sid, 'session.end', { cause: 'user_ended_local' });
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    expect(session.send({ type: 'key.text', text: 'k' })).toBe(false);
  });
  it('el corte y la denegación del host interrumpen la solicitud sin negociar', async () => {
    const sid = await start(true);
    deliver(sid, 'session.deny', { reason: 'user_rejected' });
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    deliver(sid, 'sdp.offer', offer(sid));
    expect(TestPeer.current).toBeNull();
    expect(wire.publish).not.toHaveBeenCalled();
  });
});
