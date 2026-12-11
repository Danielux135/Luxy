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
import { ViewerSession, type ViewerAudioMode } from './session.js';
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
const audio = vi.fn();
const audioStatus = vi.fn();
const qualityReady = vi.fn();
const qualityState = vi.fn();
const textAvailable = vi.fn();
const inputProtection = vi.fn();
const inputRevoked = vi.fn();
const status = vi.fn();
const diagnostic = vi.fn<(report: string) => void>();
const observeAddress = vi.fn<typeof fetch>();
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
  vi.stubGlobal('navigator', { platform: 'Win32' });
  vi.stubGlobal('document', { querySelector: () => ({ content: gateway }) });
  observeAddress.mockImplementation(async () => Response.json({ address: null }));
  vi.stubGlobal('fetch', observeAddress);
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

async function start(control: boolean, audioMode: ViewerAudioMode = 'off') {
  const pair = { deviceId, hostId, hostKey, name: 'Casa' };
  session = new ViewerSession(pair, identity, gateway, control, {
    status,
    audio,
    audioStatus,
    media,
    diagnostic,
    monitors: vi.fn(),
    qualityReady,
    qualityState,
    textAvailable,
    inputProtection,
    inputRevoked,
    ended,
  }, undefined, 'auto', audioMode);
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

describe('sonido de una sesión atendida', () => {
  it.each(['lleno', 'error de envío'])('reintenta la petición de sonido sin cerrar el vídeo (%s)', async fallo => {
    const sid = await start(false, 'viewer-only');
    deliver(sid, 'session.accept', { granted: ['view', 'audio'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    vi.useFakeTimers();
    const channel = { label: 'luxy-control', ordered: true, readyState: 'open', bufferedAmount: fallo === 'lleno' ? 65537 : 0,
      maxRetransmits: null, maxPacketLifeTime: null, send: vi.fn() };
    if (fallo === 'error de envío') channel.send.mockImplementationOnce(() => { throw Error('Canal ocupado'); });
    TestPeer.current?.ondatachannel?.({ channel });
    expect(channel.send).toHaveBeenCalledTimes(fallo === 'lleno' ? 0 : 1);
    expect(ended).not.toHaveBeenCalled();
    channel.bufferedAmount = 0;
    await vi.advanceTimersByTimeAsync(1500);
    expect(JSON.parse(channel.send.mock.lastCall![0]).msg).toEqual({ type: 'audio.start', muteHost: true });
    expect(ended).not.toHaveBeenCalled();
  });
  it.each(['both', 'viewer-only'] as const)('pide audio y comunica su destino (%s) sólo por el canal fiable', async mode => {
    const sid = await start(false, mode);
    expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({ requested: ['view', 'audio'] });
    deliver(sid, 'session.accept', { granted: ['view', 'audio'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const send = vi.fn();
    const channel = { label: 'luxy-control', ordered: true, readyState: 'open', bufferedAmount: 0,
      maxRetransmits: null, maxPacketLifeTime: null, send, onmessage: undefined as ((e: {data: string}) => void) | undefined };
    TestPeer.current?.ondatachannel?.({ channel });
    expect(JSON.parse(send.mock.calls[0]![0]).msg).toEqual({ type: 'audio.start', muteHost: mode === 'viewer-only' });
    channel.onmessage?.({ data: JSON.stringify({ type: 'audio.state', status: 'active' }) });
    expect(audioStatus).toHaveBeenCalledWith('active');
    const track = { kind: 'audio', stop: vi.fn() };
    TestPeer.current?.ontrack?.({ track });
    expect(audio).toHaveBeenCalledWith(track);
    expect(track.stop).not.toHaveBeenCalled();
  });
  it('detiene las pistas sin concesión de audio', async () => {
    const sid = await start(false, 'viewer-only');
    deliver(sid, 'session.accept', { granted: ['view'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const track = { kind: 'audio', stop: vi.fn() };
    TestPeer.current?.ontrack?.({ track });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(audio).not.toHaveBeenCalled();
  });
  it('rechaza una concesión de audio no solicitada', async () => {
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view', 'audio'] });
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    expect(TestPeer.current).toBeNull();
  });
});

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
    expect(diagnostic.mock.lastCall?.[0]).not.toContain('49352');
  });
});

describe('negociación atendida del visor', () => {
  it('propone automáticamente el puerto UDP local tras autenticar, sin demorar ICE durante la consulta', async () => {
    let finish!: (value: Response) => void;
    observeAddress.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view'] });
    expect(observeAddress).not.toHaveBeenCalled();
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    expect(observeAddress).toHaveBeenCalledOnce();
    expect(observeAddress).toHaveBeenCalledWith('/direct-ipv4.json', expect.objectContaining({
      headers: { 'x-luxy-viewer-gateway': gateway }, method: 'GET', credentials: 'omit',
    }));
    const peer = TestPeer.current!;
    const ice = { candidate: 'candidate:8 1 udp 2122260223 equipo.local 53124 typ host ufrag prueba', sdpMid: null, sdpMLineIndex: 0 };
    peer.onicecandidate?.({ candidate: ice });
    peer.onicecandidate?.({ candidate: { ...ice, candidate: '' } });
    const sent = () => wire.publish.mock.calls.filter(([m]) => m.kind === 'ice.candidate').map(([m]) => m.payload);
    expect(sent()).toEqual([ice]);
    const remote = { ...ice, candidate: 'candidate:2 1 udp 100 equipo-remoto.local 63000 typ host' };
    deliver(sid, 'ice.candidate', remote);
    await vi.waitFor(() => expect(peer.addIceCandidate).toHaveBeenCalledWith(remote));
    finish(Response.json({ address: '81.2.3.4' }));
    await vi.waitFor(() => expect(sent()).toHaveLength(3));
    expect(sent()[1]).toMatchObject({ sdpMid: null, sdpMLineIndex: 0, candidate: expect.stringContaining(' 81.2.3.4 53124 typ srflx ') });
    expect(sent()[2]).toEqual({ ...ice, candidate: '' });
    const report = diagnostic.mock.lastCall![0];
    expect(report).toContain('El gateway recibió la propuesta IPv4 del visor');
    for (const secret of ['81.2.3.4', '53124', 'equipo.local', sid]) expect(report).not.toContain(secret);
  });

  it.each(['corte', 'observador inaccesible'] as const)('conserva los candidatos nativos y descarta la propuesta ante %s', async cause => {
    let finish!: (value: Response) => void;
    observeAddress.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const ice = { candidate: 'candidate:2 1 udp 2122260223 192.168.1.42 50901 typ host', sdpMid: '0', sdpMLineIndex: 0 };
    const peer = TestPeer.current!;
    peer.onicecandidate?.({ candidate: ice });
    if (cause === 'corte') session.close('Corte');
    finish(cause === 'corte' ? Response.json({ address: '81.2.3.4' }) : new Response(null, { status: 502 }));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(wire.publish.mock.calls.filter(([m]) => m.kind === 'ice.candidate').map(([m]) => m.payload)).toEqual([ice]);
    if (cause === 'observador inaccesible') {
      expect(ended).not.toHaveBeenCalled();
      expect(diagnostic.mock.lastCall?.[0]).toContain('El servidor local del visor no obtuvo una IPv4 pública');
    }
  });

  it.each([
    { userAgentData: { platform: 'Android' }, platform: 'Win32' },
    { platform: 'Linux x86_64' }, { platform: 'iPhone' }, { platform: 'MacIntel' }, { platform: '' },
  ])('negocia con otros navegadores aunque el servidor local de la prueba esté en el portátil (%j)', async browser => {
    vi.stubGlobal('navigator', browser);
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    const ice = { candidate: 'candidate:2 1 udp 2122260223 equipo.local 50901 typ host', sdpMid: '0', sdpMLineIndex: 0 };
    TestPeer.current!.onicecandidate?.({ candidate: ice });
    wire.listener?.(signalingMessage('ice.candidate', sid, hostId, ice));
    await vi.waitFor(() => expect(TestPeer.current?.addIceCandidate).toHaveBeenCalledWith(ice));
    expect(observeAddress).not.toHaveBeenCalled();
    expect(wire.publish.mock.calls.filter(([m]) => m.kind === 'ice.candidate').map(([m]) => m.payload)).toEqual([ice]);
    expect(ended).not.toHaveBeenCalled();
  });

  it('mantiene la negociación por los candidatos ordinarios si el gateway rechaza la propuesta adicional', async () => {
    observeAddress.mockResolvedValueOnce(Response.json({ address: '81.2.3.4' }));
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(diagnostic.mock.lastCall?.[0]).toContain('Respuesta confirmada'));
    wire.publish.mockResolvedValueOnce().mockRejectedValueOnce(new Error('detalle privado'));
    TestPeer.current!.onicecandidate?.({
      candidate: { candidate: 'candidate:2 1 udp 2122260223 equipo.local 53256 typ host', sdpMid: '0', sdpMLineIndex: 0 },
    });
    await vi.waitFor(() => expect(diagnostic.mock.lastCall?.[0]).toContain('Faltó el acuse del gateway para la propuesta IPv4'));
    expect(diagnostic.mock.lastCall?.[0]).not.toContain('detalle privado');
    expect(ended).not.toHaveBeenCalled();
  });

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
    await vi.waitFor(() => expect(diagnostic.mock.lastCall?.[0]).toContain('ICE seleccionó UDP hacia el puerto 49352 del anfitrión'));
    expect(peer.getStats).toHaveBeenCalledTimes(2);
    expect(ended).not.toHaveBeenCalled();
    const report = diagnostic.mock.lastCall![0];
    for (const secret of ['198.51.100.1', 'pareja-privada', 'texto privado', sid]) {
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
  it('solicita y confirma calidad en el canal fiable de una sesión de solo lectura', async () => {
    const sid = await start(false);
    deliver(sid, 'session.accept', { granted: ['view'] });
    deliver(sid, 'sdp.offer', offer(sid));
    await vi.waitFor(() => expect(wire.publish).toHaveBeenCalled());
    expect(session.setVideoQuality({ preset: 'high' })).toBeUndefined();
    const reliable = {
      label: 'luxy-control', ordered: true, maxRetransmits: null, maxPacketLifeTime: null,
      readyState: 'open', bufferedAmount: 0, send: vi.fn(),
      onopen: null as (() => void) | null, onmessage: null as ((event: { data: string }) => void) | null,
    };
    TestPeer.current?.ondatachannel?.({ channel: reliable });
    reliable.onopen?.();
    expect(qualityReady).toHaveBeenCalledOnce();
    reliable.bufferedAmount = 70000;
    expect(session.setVideoQuality({ preset: 'saver' })).toBeUndefined();
    expect(ended).not.toHaveBeenCalled();
    reliable.bufferedAmount = 0;
    expect(session.setVideoQuality({ preset: 'saver' })).toBe(1);
    expect(JSON.parse(reliable.send.mock.calls[0]![0])).toMatchObject({ seq: 1, msg: { type: 'quality.set', preset: 'saver' } });
    const notice = { type: 'quality.state', status: 'applied', requestSeq: 1 };
    reliable.onmessage?.({ data: JSON.stringify(notice) });
    reliable.onmessage?.({ data: JSON.stringify({ ...notice, extra: true }) });
    expect(qualityState).toHaveBeenCalledOnce();
    expect(qualityState).toHaveBeenCalledWith(notice);
    expect(session.send({ type: 'key.text', text: 'a' })).toBe(false);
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
      ['Ratón y teclado en pausa. Vuelve a una ventana del escritorio autorizado en el otro PC.'],
      ['El control remoto del ratón y el teclado se ha reanudado.'],
    ] : []);
    expect(inputProtection.mock.calls).toEqual(control ? [[true], [false]] : []);
    expect(textAvailable).toHaveBeenLastCalledWith(control);
    status.mockClear();
    notify(true);
    reliable.onmessage?.({ data: JSON.stringify({ type: 'input.revoked', details: true }) });
    expect(inputRevoked).not.toHaveBeenCalled();
    reliable.onmessage?.({ data: JSON.stringify({ type: 'input.revoked' }) });
    reliable.onmessage?.({ data: JSON.stringify({ type: 'input.revoked' }) });
    notify(false);
    expect(inputRevoked).toHaveBeenCalledTimes(control ? 1 : 0);
    if (control) expect(status).toHaveBeenLastCalledWith('El anfitrión ha retirado el ratón y el teclado. Puedes seguir viendo la pantalla.');
    expect(textAvailable).toHaveBeenLastCalledWith(false);
    expect(session.send({ type: 'key.text', text: 'después' })).toBe(false);
    expect(session.send({ type: 'mouse.move', x: 0.5, y: 0.5 })).toBe(false);
    expect(session.setVideoQuality({ preset: 'saver' })).toBeDefined();
    expect(ended).not.toHaveBeenCalled();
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
    expect(observeAddress).not.toHaveBeenCalled();
  });
  it('una oferta firmada por otra identidad no llega a WebRTC', async () => {
    const sid = await start(true);
    deliver(sid, 'session.accept', { granted: ['view', 'control'] });
    deliver(sid, 'sdp.offer', signSdp(generateIdentity().privateKey, 'offer', sid, sdp));
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    expect(TestPeer.current).toBeNull();
    expect(observeAddress).not.toHaveBeenCalled();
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
