import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewaySignalingTransport } from './gateway-signaling.js';
import {
  allowedSignal,
  parseRemoteFrame,
  REALTIME_TICKET_TTL_MS,
  REMOTE_SOCKET_PROTOCOL,
  realtimeTicketSchema,
  type RealtimeTicket,
} from './realtime-ticket.js';
import { signalingMessage } from './signaling.js';

class TestSocket extends EventTarget {
  protocol = REMOTE_SOCKET_PROTOCOL;
  send = vi.fn((raw: string) => {
    const frame = JSON.parse(raw) as { op: string; ref?: number };
    if (frame.op === 'signal')
      queueMicrotask(() => this.frame({ op: 'ack', ref: frame.ref, ok: true }));
  });
  close = vi.fn();
  frame(data: unknown): void {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) }));
  }
}
function fixture(role: RealtimeTicket['role'] = 'controller') {
  const self = crypto.randomUUID(),
    peerDeviceId = crypto.randomUUID();
  const make = (sessionId: string | null): RealtimeTicket => ({
    self,
    peerDeviceId,
    sessionId,
    role,
    token: 'a'.repeat(43),
    expiresAt: Date.now() + REALTIME_TICKET_TTL_MS,
    url: 'wss://gateway.test/api/remote/signaling/socket/' + 'b'.repeat(64),
  });
  let issued = 0;
  const issueTicket = vi.fn(async (sid: string | null) => ({
    ...make(sid), token: issued++ === 0 ? 'a'.repeat(43) : String(issued).padStart(43, 'b'),
  }));
  const sockets: TestSocket[] = [];
  const openSocket = vi.fn((_url: string, _protocols: string[]) => {
    const socket = new TestSocket();
    sockets.push(socket);
    queueMicrotask(() => socket.dispatchEvent(new Event('open')));
    return socket as unknown as WebSocket;
  });
  const onDisconnect = vi.fn();
  return {
    self,
    peerDeviceId,
    make,
    issueTicket,
    openSocket,
    sockets,
    onDisconnect,
    transport: new GatewaySignalingTransport({
      gatewayUrl: 'https://gateway.test',
      self,
      peerDeviceId,
      issueTicket,
      openSocket,
      onDisconnect,
    }),
  };
}

describe('límite absoluto desde la autorización', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] }));
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('cuenta los 45 segundos desde antes de la petición aunque el servidor adelante su reloj y la renovación se cuelgue', async () => {
    const f = fixture(), sid = crypto.randomUUID();
    let respond!: (ticket: RealtimeTicket) => void;
    f.issueTicket.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
    const opening = f.transport.open(sid, f.self);
    await vi.advanceTimersByTimeAsync(8_000);
    respond({ ...f.make(sid), expiresAt: Date.now() + 50_000 });
    const channel = await opening;
    expect(channel.authorizationRemainingMs()).toBe(37_000);
    f.issueTicket.mockImplementationOnce(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(36_999);
    expect(channel.authorizationRemainingMs()).toBe(1);
    expect(channel.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(channel.closed).toBe(true);
    expect(channel.authorizationRemainingMs()).toBe(0);
    expect(f.onDisconnect).toHaveBeenCalledOnce();
  });

  it('termina una petición inicial colgada al alcanzar 45 segundos sin abrir un socket', async () => {
    const f = fixture();
    f.issueTicket.mockImplementationOnce(() => new Promise(() => {}));
    const rejected = expect(f.transport.open(crypto.randomUUID(), f.self)).rejects.toThrow(/tiempo/);
    await vi.advanceTimersByTimeAsync(45_000);
    await rejected;
    expect(f.openSocket).not.toHaveBeenCalled();
  });

  it.each(['civil', 'monótono'])('descuenta la espera anterior a la respuesta aunque sólo avance el reloj %s', async clock => {
    const f = fixture(), sid = crypto.randomUUID(), epoch = Date.now();
    let respond!: (ticket: RealtimeTicket) => void;
    f.issueTicket.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
    const opening = f.transport.open(sid, f.self);
    if (clock === 'civil') vi.setSystemTime(epoch + 8_000);
    else vi.spyOn(performance, 'now').mockReturnValue(8_000);
    respond({ ...f.make(sid), expiresAt: Date.now() + 50_000 });
    const channel = await opening;
    expect(channel.authorizationRemainingMs()).toBe(37_000);
    await channel.close();
  });

  it('rechaza un Upgrade tardío aunque se entregue antes del temporizador de apertura', async () => {
    const f = fixture(), sid = crypto.randomUUID(), socket = new TestSocket();
    f.openSocket.mockReturnValueOnce(socket as unknown as WebSocket);
    const opening = expect(f.transport.open(sid, f.self)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    vi.spyOn(performance, 'now').mockReturnValue(45_000);
    socket.dispatchEvent(new Event('open'));
    await opening;
    expect(socket.close).toHaveBeenCalledOnce();
  });

  it('mantiene un vencimiento anterior del servidor cuando retrocede el reloj civil', async () => {
    const f = fixture(), sid = crypto.randomUUID(), epoch = Date.now();
    f.issueTicket.mockResolvedValueOnce({ ...f.make(sid), expiresAt: epoch + 9_000 });
    const channel = await f.transport.open(sid, f.self);
    vi.setSystemTime(epoch - 60_000);
    const now = vi.spyOn(performance, 'now').mockReturnValue(8_999);
    expect(channel.authorizationRemainingMs()).toBe(1);
    now.mockReturnValue(9_000);
    expect(channel.authorizationRemainingMs()).toBe(0);
    expect(channel.closed).toBe(true);
  });

  it('sólo un refresh confirmado renueva: conserva el tiempo gastado en el ticket y en su respuesta', async () => {
    const f = fixture(), sid = crypto.randomUUID(), epoch = Date.now();
    const channel = await f.transport.open(sid, f.self);
    let respond!: (ticket: RealtimeTicket) => void;
    f.issueTicket.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
    await vi.advanceTimersByTimeAsync(35_000);
    const expiresAt = Date.now() + 45_000;
    respond({ ...f.make(sid), token: 'c'.repeat(43), expiresAt });
    await vi.advanceTimersByTimeAsync(9_000);
    const s = f.sockets[0]!;
    s.frame({ op: 'ack', ref: 17, ok: true });
    s.frame({ op: 'signal', message: signalingMessage('session.accept', sid, f.peerDeviceId, { granted: ['view'] }) });
    expect(channel.authorizationRemainingMs()).toBe(1_000);
    s.frame({ op: 'refreshed', expiresAt });
    // Solicitud de renovación a los 29.250 ms, antes de los retardos de red.
    expect(Date.now() - epoch + channel.authorizationRemainingMs()).toBe(74_250);
    f.issueTicket.mockImplementationOnce(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(30_250);
    expect(channel.closed).toBe(true);
  });

  it.each(['civil', 'monótono'])('descarta el ACK al vencer el reloj %s aunque los temporizadores estén retenidos', async clock => {
    const f = fixture(), sid = crypto.randomUUID(), epoch = Date.now();
    const channel = await f.transport.open(sid, f.self);
    await vi.advanceTimersByTimeAsync(30_000);
    const fresh = await f.issueTicket.mock.results[1]!.value as RealtimeTicket;
    if (clock === 'monótono') {
      vi.setSystemTime(epoch - 15_000);
      vi.spyOn(performance, 'now').mockReturnValue(45_000);
    } else {
      vi.setSystemTime(epoch + 45_000);
    }
    f.sockets[0]!.frame({ op: 'refreshed', expiresAt: fresh.expiresAt });
    expect(channel.closed).toBe(true);
    expect(channel.authorizationRemainingMs()).toBe(0);
    expect(f.onDisconnect).toHaveBeenCalledOnce();
  });

  it('detecta el vencimiento al consultar el host sin esperar una señal ni un temporizador', async () => {
    const f = fixture(), sid = crypto.randomUUID();
    const channel = await f.transport.open(sid, f.self);
    const clock = vi.spyOn(performance, 'now');
    clock.mockReturnValue(44_999);
    expect(channel.authorizationRemainingMs()).toBe(1);
    clock.mockReturnValue(45_000);
    expect(channel.authorizationRemainingMs()).toBe(0);
    expect(channel.closed).toBe(true);
    clock.mockReturnValue(0);
    expect(channel.authorizationRemainingMs()).toBe(0);
    await expect(channel.send(signalingMessage('session.end', sid, f.self, { cause: 'user_ended_remote' }))).rejects.toThrow();
    expect(f.onDisconnect).toHaveBeenCalledOnce();
  });

  it('ignora un ticket de renovación que regresa cuando ya caducó el permiso anterior', async () => {
    const f = fixture(), sid = crypto.randomUUID();
    const channel = await f.transport.open(sid, f.self);
    let respond!: (ticket: RealtimeTicket) => void;
    f.issueTicket.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
    await vi.advanceTimersByTimeAsync(30_000);
    vi.spyOn(performance, 'now').mockReturnValue(45_000);
    respond({ ...f.make(sid), token: 'c'.repeat(43) });
    await vi.advanceTimersByTimeAsync(0);
    expect(channel.closed).toBe(true);
    expect(f.sockets[0]!.send).not.toHaveBeenCalled();
  });

  it.each(['token', 'plazo', 'acuse'])('descarta una renovación sin prueba nueva correspondiente (%s)', async invalid => {
    const f = fixture(), sid = crypto.randomUUID(), epoch = Date.now();
    const channel = await f.transport.open(sid, f.self);
    f.issueTicket.mockImplementationOnce(async () => ({
      ...f.make(sid), token: invalid === 'token' ? 'a'.repeat(43) : 'c'.repeat(43),
      expiresAt: invalid === 'plazo' ? epoch + 45_000 : Date.now() + 45_000,
    }));
    await vi.advanceTimersByTimeAsync(30_000);
    if (invalid === 'acuse') {
      expect(channel.closed).toBe(false);
      f.sockets[0]!.frame({ op: 'refreshed', expiresAt: epoch + 74_251 });
    }
    expect(channel.closed).toBe(true);
    expect(f.onDisconnect).toHaveBeenCalledOnce();
  });
});

describe('adaptador del gateway de Luxy', () => {
  it('abre una sala antes de pedir la sesión y usa el ticket fuera de la URL', async () => {
    const f = fixture(),
      sid = crypto.randomUUID();
    const channel = await f.transport.open(sid, f.self);
    try {
      const listener = vi.fn();
      channel.subscribe(listener);
      const accepted = signalingMessage('session.accept', sid, f.peerDeviceId, {
        granted: ['view'],
      });
      f.sockets[0]!.frame({ op: 'signal', message: accepted });
      expect(listener).toHaveBeenCalledWith(accepted);
      await f.transport.sendRequest(
        signalingMessage('session.request', sid, f.self, {
          type: 'session.request',
          deviceId: f.self,
          mode: 'attended',
          requested: ['view'],
        }),
      );
      expect(f.issueTicket.mock.calls).toEqual([[sid], [null]]);
      expect(f.openSocket.mock.calls[0]?.[0]).not.toContain(f.make(sid).token);
      expect(f.openSocket.mock.calls[0]?.[1]).toEqual([REMOTE_SOCKET_PROTOCOL, f.make(sid).token]);
      expect(f.sockets[1]!.close).toHaveBeenCalled();
    } finally {
      await channel.close();
    }
    expect(f.onDisconnect).not.toHaveBeenCalled();
  });
  it('rechaza el rol, la pareja y el vencimiento antes de abrir el WebSocket', async () => {
    const f = fixture('controller'),
      sid = crypto.randomUUID();
    await expect(f.transport.listenRequests(vi.fn())).rejects.toThrow(/permiso/);
    f.issueTicket.mockImplementationOnce(async () => ({
      ...f.make(sid),
      peerDeviceId: crypto.randomUUID(),
    }));
    await expect(f.transport.open(sid, f.self)).rejects.toThrow(/permiso/);
    f.issueTicket.mockImplementationOnce(async () => ({
      ...f.make(sid),
      expiresAt: Date.now() - 10,
    }));
    await expect(f.transport.open(sid, f.self)).rejects.toThrow(/permiso/);
    f.issueTicket.mockImplementationOnce(async () => ({
      ...f.make(sid),
      url: f.make(sid).url.replace('gateway.test', 'gateway.test.invalid'),
    }));
    await expect(f.transport.open(sid, f.self)).rejects.toThrow(/permiso/);
    f.issueTicket.mockImplementationOnce(async () => ({
      ...f.make(sid),
      url: f.make(sid).url.replace('gateway.test', 'gateway.test:444'),
    }));
    await expect(f.transport.open(sid, f.self)).rejects.toThrow(/permiso/);
    expect(f.openSocket).not.toHaveBeenCalled();
    expect(
      realtimeTicketSchema.safeParse({ ...f.make(sid), url: 'ws://no-seguro.test' }).success,
    ).toBe(false);
  });
  it('cierra una sala si la señal atribuida al par pertenece a otra sesión', async () => {
    const f = fixture(),
      sid = crypto.randomUUID();
    const channel = await f.transport.open(sid, f.self);
    const listener = vi.fn();
    channel.subscribe(listener);
    f.sockets[0]!.frame({
      op: 'signal',
      message: signalingMessage('session.accept', crypto.randomUUID(), f.peerDeviceId, {
        granted: ['view'],
      }),
    });
    expect(listener).not.toHaveBeenCalled();
    expect(channel.closed).toBe(true);
    expect(f.onDisconnect).toHaveBeenCalledWith(sid);
  });
  it('se cierra si la renovación cambia de origen o no recibe confirmación antes de vencer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    try {
      for (const change of [true, false]) {
        const f = fixture(),
          sid = crypto.randomUUID();
        const channel = await f.transport.open(sid, f.self);
        if (change)
          f.issueTicket.mockImplementationOnce(async () => ({
            ...f.make(sid),
            url: f.make(sid).url.replace('gateway.test', 'otro.test'),
          }));
        await vi.advanceTimersByTimeAsync(REALTIME_TICKET_TTL_MS * 0.7);
        if (change) {
          expect(channel.closed).toBe(true);
          expect(f.sockets[0]!.send).not.toHaveBeenCalled();
        } else {
          expect(f.sockets[0]!.send).toHaveBeenCalledWith(
            expect.stringContaining('"op":"refresh"'),
          );
          await vi.advanceTimersByTimeAsync(REALTIME_TICKET_TTL_MS * 0.4);
          expect(channel.closed).toBe(true);
        }
        expect(f.onDisconnect).toHaveBeenCalledWith(sid);
      }
    } finally {
      vi.useRealTimers();
    }
  });
  it('sólo transmite las formas de señalización y cada extremo conserva su rol', () => {
    const f = fixture('host'),
      sid = crypto.randomUUID(),
      sender = f.make(sid);
    const msg = signalingMessage('sdp.offer', sid, f.self, {
      role: 'offer',
      sessionId: sid,
      sdp: 'v=0',
      signature: 'x'.repeat(86),
    });
    expect(allowedSignal(msg, sender)).toMatchObject({ kind: 'sdp.offer' });
    const invalid = [
      { ...msg, kind: 'sdp.answer' },
      { ...msg, sessionId: crypto.randomUUID() },
      { ...msg, from: f.peerDeviceId },
      { ...msg, ts: Date.now() - 120_100 },
      { ...msg, payload: { ...(msg.payload as object), role: 'answer' } },
      { ...msg, payload: { ...(msg.payload as object), sessionId: crypto.randomUUID() } },
      { ...msg, payload: { ...(msg.payload as object), extra: 'x' } },
      { ...msg, kind: 'file.chunk' },
      { ...msg, kind: 'ice.candidate', payload: { candidate: 'x'.repeat(1025) } },
    ];
    for (const packet of invalid) expect(allowedSignal(packet, sender)).toBeNull();
    expect(allowedSignal({ ...msg, ts: Date.now() - 90_000 }, sender)).not.toBeNull();
    expect(parseRemoteFrame(new Uint8Array(100))).toBeNull();
    expect(parseRemoteFrame(JSON.stringify('🙂'.repeat(26_000)))).toBeNull();
  });
});
