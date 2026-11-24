import { describe, expect, it, vi } from 'vitest';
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
  const make = (sessionId: string | null) => ({
    self,
    peerDeviceId,
    sessionId,
    role,
    token: 'a'.repeat(43),
    expiresAt: Date.now() + REALTIME_TICKET_TTL_MS,
    url: 'wss://gateway.test/api/remote/signaling/socket/' + 'b'.repeat(64),
  });
  const issueTicket = vi.fn(async (sid: string | null) => make(sid));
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
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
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
      { ...msg, ts: Date.now() - REALTIME_TICKET_TTL_MS - 100 },
      { ...msg, payload: { ...(msg.payload as object), role: 'answer' } },
      { ...msg, payload: { ...(msg.payload as object), sessionId: crypto.randomUUID() } },
      { ...msg, payload: { ...(msg.payload as object), extra: 'x' } },
      { ...msg, kind: 'file.chunk' },
      { ...msg, kind: 'ice.candidate', payload: { candidate: 'x'.repeat(1025) } },
    ];
    for (const packet of invalid) expect(allowedSignal(packet, sender)).toBeNull();
    expect(parseRemoteFrame(new Uint8Array(100))).toBeNull();
    expect(parseRemoteFrame(JSON.stringify('🙂'.repeat(26_000)))).toBeNull();
  });
});
