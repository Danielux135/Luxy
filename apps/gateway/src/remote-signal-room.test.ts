import type { SQLInputValue } from 'node:sqlite';
import type * as SQLite from 'node:sqlite';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { REALTIME_TICKET_TTL_MS, type RemoteEndpoint, signalingMessage } from '@luxy/remote-protocol';
import { generateIdentity, RemoteAccessVerifier, toBase64Url } from '@luxy/remote-crypto';
import { RemoteSignalRoom } from './remote-signal-room.js';

// Vitest 2 no reconoce el módulo incorporado node:sqlite al transformar imports de ESM.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof SQLite;

function fixture(sessionId: string | null = crypto.randomUUID()) {
  const db = new DatabaseSync(':memory:');
  const hostId = crypto.randomUUID(),
    peerId = crypto.randomUUID();
  const host: RemoteEndpoint = { self: hostId, peerDeviceId: peerId, sessionId, role: 'host' };
  const peer: RemoteEndpoint = {
    self: peerId,
    peerDeviceId: hostId,
    sessionId,
    role: 'controller',
  };
  function socket(endpoint: RemoteEndpoint) {
    const authorizedAt = Date.now() - 5_000;
    let attachment: unknown = {
      ...endpoint,
      authorizedAt,
      expiresAt: authorizedAt + REALTIME_TICKET_TTL_MS,
      interval: Date.now(),
      count: 0,
      lastRef: 0,
    };
    return {
      readyState: 1,
      deserializeAttachment: () => attachment,
      serializeAttachment: (a: unknown) => {
        attachment = a;
      },
      close: vi.fn(),
      send: vi.fn(),
    };
  }
  const local = socket(host),
    remote = socket(peer);
  const hosts = [local];
  const sockets = [local, remote];
  const ctx = {
    storage: {
      getAlarm: vi.fn(async () => null),
      setAlarm: vi.fn(async () => undefined),
      sql: {
        exec(sql: string, ...args: SQLInputValue[]) {
          const rows = db.prepare(sql).all(...args);
          return { toArray: () => rows, one: () => rows[0] };
        },
      },
    },
    getWebSockets: (side?: string) =>
      side === 'host' ? hosts : side === 'controller' ? [remote] : sockets,
  };
  return {
    room: new RemoteSignalRoom(ctx as unknown as DurableObjectState),
    local,
    remote,
    host,
    peer,
    db,
    replaceHost: () => hosts.push(socket(host)),
  };
}
function asWebSocket(value: unknown): WebSocket {
  return value as WebSocket;
}

describe('sala privada de dos dispositivos', () => {
  it('avisa al otro extremo de la sesión aunque pierda sólo su WebSocket', () => {
    const { room, local, remote, db } = fixture();
    try {
      room.webSocketClose(asWebSocket(local), 1001);
      expect(remote.close).toHaveBeenCalledWith(1001, expect.any(String));
      room.webSocketError(asWebSocket(remote));
      expect(local.close).toHaveBeenCalledWith(1001, 'el par se desconecto');
    } finally {
      db.close();
    }
  });
  it('conserva el buzón y la nueva sesión al recibir el cierre del socket anterior', () => {
    const invite = fixture(null),
      session = fixture();
    try {
      invite.room.webSocketClose(asWebSocket(invite.remote), 1000);
      expect(invite.local.close).not.toHaveBeenCalled();
      session.replaceHost();
      session.room.webSocketClose(asWebSocket(session.local), 1000);
      expect(session.remote.close).not.toHaveBeenCalled();
    } finally {
      invite.db.close();
      session.db.close();
    }
  });
  it('entrega una señal al otro miembro y rechaza que se repita', async () => {
    const { room, local, remote, host, db } = fixture();
    try {
      const msg = signalingMessage('session.accept', host.sessionId!, host.self, {
        granted: ['view'],
      });
      const frame = JSON.stringify({ op: 'signal', ref: 1, message: msg });
      await room.webSocketMessage(asWebSocket(local), frame);
      expect(remote.send).toHaveBeenCalledWith(JSON.stringify({ op: 'signal', message: msg }));
      expect(local.send).toHaveBeenCalledWith(JSON.stringify({ op: 'ack', ref: 1, ok: true }));
      await room.webSocketMessage(asWebSocket(local), frame);
      expect(local.close).toHaveBeenCalledWith(1008, expect.any(String));
      expect(remote.send).toHaveBeenCalledTimes(1);
    } finally {
      db.close();
    }
  });
  it.each(['attended', 'unattended'])('vincula emisor, rol y sesión en el buzón para %s', async mode => {
    const { room, local, remote, peer, host, db } = fixture(null);
    try {
      const sessionId = crypto.randomUUID();
      const request = {
        type: 'session.request',
        deviceId: peer.self,
        mode,
        requested: ['view'],
      };
      const signal = (from: string, payload: unknown) =>
        JSON.stringify({
          op: 'signal',
          ref: 1,
          message: signalingMessage('session.request', sessionId, from, payload),
        });
      await room.webSocketMessage(
        asWebSocket(remote),
        signal(peer.self, { ...request, mode: 'admin' }),
      );
      await room.webSocketMessage(asWebSocket(remote), signal(host.self, request));
      await room.webSocketMessage(
        asWebSocket(local),
        signal(host.self, { ...request, deviceId: host.self }),
      );
      expect(local.send).not.toHaveBeenCalled();
      expect(remote.send).not.toHaveBeenCalled();
      await room.webSocketMessage(asWebSocket(remote), signal(peer.self, request));
      expect(local.send).toHaveBeenCalledTimes(1);
    } finally {
      db.close();
    }
  });
  it('entrega reto y prueba de acceso en la sesión exacta y sólo desde quien debe firmarlos', async () => {
    const { room, local, remote, host, peer, db } = fixture();
    try {
      const sessionId = host.sessionId!, hostIdentity = generateIdentity(), peerIdentity = generateIdentity();
      const verifier = new RemoteAccessVerifier(() => ({ scope: {
        sessionId, hostId: host.self, peerId: peer.self, hostKey: toBase64Url(hostIdentity.publicKey),
        peerKey: toBase64Url(peerIdentity.publicKey), gatewayOrigin: 'https://gateway.invalid',
        mode: 'enroll', requested: ['view'], ceiling: ['view'],
      }, factor: null }));
      const challenge = verifier.issue(hostIdentity.privateKey);
      const proof = { sessionId, version: 1, challenge: challenge.challenge, credentialId: 'YQ', spki: 'YQ',
        assertion: { credentialId: 'YQ', authenticatorData: 'YQ', clientDataJSON: 'YQ', signature: 'YQ' },
        pairSignature: 'A'.repeat(86) };
      for (const [kind, payload, sender, id, receiver, other] of [
        ['session.challenge', challenge, local, host.self, remote, peer.self],
        ['session.proof', proof, remote, peer.self, local, host.self],
      ] as const) {
        sender.send.mockClear();
        receiver.send.mockClear();
        const event = signalingMessage(kind, sessionId, id, payload);
        const wire = (message: typeof event) => JSON.stringify({ op: 'signal', ref: 1, message });
        await room.webSocketMessage(asWebSocket(receiver), wire({ ...event, from: other }));
        await room.webSocketMessage(asWebSocket(sender), wire({ ...event, payload: { ...payload, sessionId: crypto.randomUUID() } }));
        expect(receiver.send).not.toHaveBeenCalled();
        expect(sender.send).not.toHaveBeenCalled();
        await room.webSocketMessage(asWebSocket(sender), wire(event));
        expect(receiver.send).toHaveBeenCalledWith(JSON.stringify({ op: 'signal', message: event }));
      }
    } finally { db.close(); }
  });
  it('consume una sola vez el ticket de renovación y no persiste el secreto en claro', async () => {
    const { room, local, host, db } = fixture();
    try {
      const issue = await room.fetch(
        new Request('https://room.invalid/issue', { method: 'POST', body: JSON.stringify({ ...host, authorizedAt: Date.now() }) }),
      );
      const { token } = await issue.json<{ token: string }>();
      const row = db.prepare('SELECT * FROM tickets').get();
      expect(row).toBeDefined();
      expect(JSON.stringify(row)).not.toContain(token);
      const renew = JSON.stringify({ op: 'refresh', token });
      await room.webSocketMessage(asWebSocket(local), renew);
      expect(local.send).toHaveBeenCalledWith(expect.stringContaining('"op":"refreshed"'));
      expect(db.prepare('SELECT * FROM tickets').all()).toEqual([]);
      await room.webSocketMessage(asWebSocket(local), renew);
      expect(local.close).toHaveBeenCalledWith(1008, expect.any(String));
    } finally {
      db.close();
    }
  });
  it('canjea el ticket una sola vez por una prueba interna distinta, sin extender su vigencia', async () => {
    const { room, host, local, db } = fixture();
    try {
      const issued = await room.fetch(new Request('https://room.invalid/issue', {
        method: 'POST', body: JSON.stringify({ ...host, authorizedAt: Date.now() }),
      }));
      const { token, expiresAt } = await issued.json<{ token: string; expiresAt: number }>();
      const redeem = (value: string) => room.fetch(new Request('https://room.invalid/redeem', {
        method: 'POST', headers: { 'X-Luxy-Room-Ticket': value },
      }));
      const connect = (value: string) => room.fetch(new Request('https://room.invalid/connect', {
        headers: { Upgrade: 'websocket', 'X-Luxy-Socket-Proof': value },
      }));
      expect((await connect(token)).status).toBe(403);
      const results = await Promise.all([redeem(token), redeem(token)]);
      expect(results.map(res => res.status).sort()).toEqual([200, 403]);
      const { lease, proof } = await results.find(res => res.ok)!.json<{ lease: unknown; proof: string }>();
      expect(lease).toEqual({ ...host, authorizedAt: expiresAt - REALTIME_TICKET_TTL_MS, expiresAt });
      expect(proof).not.toBe(token);
      const row = db.prepare('SELECT hash,expires FROM tickets').get();
      expect(row?.expires).toBe(expiresAt);
      expect(JSON.stringify(row)).not.toContain(proof);
      expect((await redeem(proof)).status).toBe(403);
      for (const value of [token, proof]) {
        await room.webSocketMessage(asWebSocket(local), JSON.stringify({ op: 'refresh', token: value }));
      }
      expect(local.send).not.toHaveBeenCalled();
      expect(local.close).toHaveBeenCalledTimes(2);
      db.prepare('UPDATE tickets SET expires=?').run(Date.now() - 1);
      expect((await connect(proof)).status).toBe(403);
    } finally {
      db.close();
    }
  });
  it('corta el permiso caducado sin dar tiempo adicional al emisor ni al receptor', async () => {
    const { room, local, remote, host, peer, db } = fixture();
    try {
      const expiresAt = Date.now() - 1;
      remote.serializeAttachment({
        ...peer,
        authorizedAt: expiresAt - REALTIME_TICKET_TTL_MS,
        expiresAt,
        interval: 0,
        count: 0,
        lastRef: 0,
      });
      const msg = signalingMessage('session.accept', host.sessionId!, host.self, {
        granted: ['view'],
      });
      await room.webSocketMessage(
        asWebSocket(local),
        JSON.stringify({ op: 'signal', ref: 1, message: msg }),
      );
      expect(local.send).toHaveBeenCalledWith(JSON.stringify({ op: 'ack', ref: 1, ok: false }));
      expect(remote.send).not.toHaveBeenCalled();
      await room.alarm();
      expect(remote.close).toHaveBeenCalled();
    } finally {
      db.close();
    }
  });
  it('corta en el borde aunque se demoren la emisión y la alarma', async () => {
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start + 12_000);
    const { room, host, local, remote, db } = fixture();
    try {
      const issue = () => room.fetch(new Request('https://room.invalid/issue', {
        method: 'POST', body: JSON.stringify({ ...host, authorizedAt: start }),
      }));
      expect(await (await issue()).json()).toHaveProperty('expiresAt', start + 45_000);
      const original = { ...host, authorizedAt: start, expiresAt: start + 45_000, interval: start, count: 0, lastRef: 0 };
      local.serializeAttachment(original);
      clock.mockReturnValue(start + 44_999);
      const signal = signalingMessage('session.accept', host.sessionId!, host.self, { granted: ['view'] });
      const frame = (ref: number) => JSON.stringify({ op: 'signal', ref, message: signal });
      await room.webSocketMessage(asWebSocket(local), frame(1));
      expect(remote.send).toHaveBeenCalledTimes(1);
      for (const elapsed of [45_000, 59_999, 60_000]) {
        clock.mockReturnValue(start + elapsed);
        await room.webSocketMessage(asWebSocket(local), frame(2));
        expect(local.close).toHaveBeenCalledWith(1008, expect.any(String));
        expect(remote.send).toHaveBeenCalledTimes(1);
        expect((await issue()).status).toBe(403);
      }
      local.close.mockClear();
      await room.alarm();
      expect(local.close).toHaveBeenCalledWith(1008, 'permiso caducado');
    } finally {
      clock.mockRestore();
      db.close();
    }
  });
  it('rechaza permisos persistidos de la versión anterior y renovaciones fuera de orden', async () => {
    const { room, host, local, db } = fixture();
    try {
      const issue = (authorizedAt: number) => room.fetch(new Request('https://room.invalid/issue', {
        method: 'POST', body: JSON.stringify({ ...host, authorizedAt }),
      }));
      const { token } = await (await issue(Date.now() - 10_000)).json<{ token: string }>();
      await room.webSocketMessage(asWebSocket(local), JSON.stringify({ op: 'refresh', token }));
      expect(local.send).not.toHaveBeenCalled();
      expect(local.close).toHaveBeenCalledOnce();
      const old = { ...host, expiresAt: Date.now() + 120_000 };
      const second = await (await issue(Date.now())).json<{ token: string }>();
      db.prepare('UPDATE tickets SET lease=?').run(JSON.stringify(old));
      const response = await room.fetch(new Request('https://room.invalid/redeem', {
        method: 'POST', headers: { 'X-Luxy-Room-Ticket': second.token },
      }));
      expect(response.status).toBe(403);
      local.serializeAttachment({ ...old, lastRef: 0, interval: Date.now(), count: 0 });
      await room.alarm();
      expect(local.close).toHaveBeenCalledWith(1008, 'permiso caducado');
    } finally {
      db.close();
    }
  });
  it('rehúsa un ticket de otro extremo, otro identificador o permiso caducado', async () => {
    const { room, local, peer, host, db } = fixture();
    try {
      const renew = async (who: RemoteEndpoint, expired = false) => {
        const issue = await room.fetch(
          new Request('https://room.invalid/issue', { method: 'POST', body: JSON.stringify({ ...who, authorizedAt: Date.now() }) }),
        );
        const { token } = await issue.json<{ token: string }>();
        if (expired) db.prepare('UPDATE tickets SET expires=?').run(Date.now() - 1);
        await room.webSocketMessage(asWebSocket(local), JSON.stringify({ op: 'refresh', token }));
      };
      await renew(peer);
      await renew({ ...host, peerDeviceId: crypto.randomUUID() });
      await renew({ ...host, sessionId: crypto.randomUUID() });
      await renew(host, true);
      expect(local.send).not.toHaveBeenCalled();
      expect(local.close).toHaveBeenCalledTimes(4);
    } finally {
      db.close();
    }
  });
  it('limita ráfagas y rechaza un cuerpo binario antes de entregarlo', async () => {
    const { room, local, remote, host, db } = fixture();
    try {
      await room.webSocketMessage(asWebSocket(local), new ArrayBuffer(12));
      const msg = signalingMessage('session.accept', host.sessionId!, host.self, {
        granted: ['view'],
      });
      const authorizedAt = Date.now();
      local.serializeAttachment({
        ...host,
        authorizedAt,
        expiresAt: authorizedAt + REALTIME_TICKET_TTL_MS,
        count: 64,
        interval: Date.now(),
        lastRef: 0,
      });
      await room.webSocketMessage(
        asWebSocket(local),
        JSON.stringify({ op: 'signal', ref: 1, message: msg }),
      );
      expect(remote.send).not.toHaveBeenCalled();
      expect(local.close).toHaveBeenCalledTimes(2);
    } finally {
      db.close();
    }
  });
});
