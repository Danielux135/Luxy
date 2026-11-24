import { z } from 'zod';
import { toBase64Url } from '@luxy/remote-crypto';
import {
  allowedSignal,
  remoteEndpointSchema,
  remoteFrameSchema,
  parseRemoteFrame,
  remoteTokenSchema,
  REALTIME_TICKET_TTL_MS,
  REMOTE_SOCKET_PROTOCOL,
} from '@luxy/remote-protocol';

const authorizationSchema = remoteEndpointSchema.extend({ authorizedAt: z.number().int().positive().safe() });
const leaseFields = authorizationSchema.extend({ expiresAt: z.number().int().positive().safe() });
function validDuration(lease: z.infer<typeof leaseFields>): boolean {
  return lease.authorizedAt <= Date.now() && lease.expiresAt === lease.authorizedAt + REALTIME_TICKET_TTL_MS;
}
const leaseSchema = leaseFields.refine(validDuration);
export const socketRedemptionSchema = z.object({ lease: leaseSchema, proof: remoteTokenSchema }).strict();
const attachmentSchema = leaseFields.extend({
  lastRef: z.number().int(),
  interval: z.number(),
  count: z.number().int(),
}).refine(validDuration);
type Lease = z.infer<typeof leaseSchema>;
function storedLease(row?: { lease: string }): Lease | null {
  if (!row) return null;
  const result = leaseSchema.safeParse(JSON.parse(row.lease));
  return result.success && result.data.expiresAt > Date.now() ? result.data : null;
}
function closed(): Response {
  return new Response(null, { status: 403 });
}
async function digest(token: string): Promise<string> {
  return toBase64Url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
  );
}

// Una instancia representa a dos identidades y a un único buzón o sesión.
// SQLite guarda solo dos permisos efímeros. SDP, candidatos, contenido y tokens en claro nunca se persisten.
export class RemoteSignalRoom {
  private readonly sql: SqlStorage;
  constructor(private readonly ctx: DurableObjectState) {
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS tickets (role TEXT PRIMARY KEY, hash TEXT UNIQUE NOT NULL, lease TEXT NOT NULL, expires INTEGER NOT NULL)',
    );
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/issue' && request.method === 'POST') {
      const endpoint = authorizationSchema.safeParse(await request.json());
      return endpoint.success ? this.issue(endpoint.data) : closed();
    }
    if (path === '/redeem' && request.method === 'POST') {
      return this.redeem(request.headers.get('X-Luxy-Room-Ticket'));
    }
    if (
      path !== '/connect' ||
      request.method !== 'GET' ||
      request.headers.get('Upgrade') !== 'websocket'
    )
      return closed();
    const lease = await this.consume(request.headers.get('X-Luxy-Socket-Proof'), 'upgrade:');
    const now = Date.now();
    if (!lease || lease.expiresAt <= now) return closed();
    const sockets = new WebSocketPair();
    // Una identidad tiene una única conexión a este buzón/sesión, incluso tras reconectar.
    for (const previous of this.ctx.getWebSockets(lease.role)) previous.close(1000, 'reemplazada');
    this.ctx.acceptWebSocket(sockets[1], [lease.role]);
    sockets[1].serializeAttachment({ ...lease, lastRef: 0, interval: now, count: 0 });
    return new Response(null, {
      status: 101,
      webSocket: sockets[0],
      headers: { 'Sec-WebSocket-Protocol': REMOTE_SOCKET_PROTOCOL },
    });
  }

  private async issue(endpoint: z.infer<typeof authorizationSchema>): Promise<Response> {
    const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await digest(token);
    const expiresAt = endpoint.authorizedAt + REALTIME_TICKET_TTL_MS;
    const lease = { ...endpoint, expiresAt };
    if (!validDuration(lease) || expiresAt <= Date.now()) return closed();
    this.sql.exec(
      'INSERT OR REPLACE INTO tickets (role,hash,lease,expires) VALUES (?,?,?,?)',
      endpoint.role,
      hash,
      JSON.stringify(lease),
      expiresAt,
    );
    await this.planExpiry(expiresAt);
    if (expiresAt <= Date.now()) return closed();
    return Response.json({ token, expiresAt }, { headers: { 'Cache-Control': 'no-store' } });
  }

  /** El Worker consulta la relación vigente antes de entregar la prueba privada a /connect. */
  private async redeem(value: unknown): Promise<Response> {
    const ticket = remoteTokenSchema.safeParse(value);
    if (!ticket.success) return closed();
    const proof = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const [original, replacement] = await Promise.all([digest(ticket.data), digest(proof)]);
    // Mantiene la misma fila y su caducidad. Dos canjes o un refresh concurrente no pueden ganar ambos.
    const rows = this.sql.exec<{ lease: string }>(
      'UPDATE tickets SET hash=? WHERE hash=? AND expires>? RETURNING lease',
      'upgrade:' + replacement, original, Date.now(),
    ).toArray();
    const lease = storedLease(rows[0]);
    if (!lease) return closed();
    return Response.json({ lease, proof }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  private async consume(value: unknown, prefix = ''): Promise<Lease | null> {
    const token = remoteTokenSchema.safeParse(value);
    if (!token.success) return null;
    // DELETE RETURNING garantiza un uso aunque lleguen dos aperturas a la vez.
    const rows = this.sql
      .exec<{ lease: string }>(
        'DELETE FROM tickets WHERE hash=? AND expires>? RETURNING lease',
        prefix + await digest(token.data),
        Date.now(),
      )
      .toArray();
    return storedLease(rows[0]);
  }

  private async planExpiry(at: number): Promise<void> {
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > at) await this.ctx.storage.setAlarm(at);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    this.sql.exec('DELETE FROM tickets WHERE expires<=?', now);
    const pending = this.sql
      .exec<{ deadline: number | null }>('SELECT MIN(expires) AS deadline FROM tickets')
      .one().deadline;
    let next = pending ?? Infinity;
    for (const socket of this.ctx.getWebSockets()) {
      const state = attachmentSchema.safeParse(socket.deserializeAttachment());
      if (!state.success || state.data.expiresAt <= now) socket.close(1008, 'permiso caducado');
      else next = Math.min(next, state.data.expiresAt);
    }
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next);
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const state = attachmentSchema.safeParse(socket.deserializeAttachment());
    const now = Date.now();
    const frame = remoteFrameSchema.safeParse(parseRemoteFrame(raw));
    if (!state.success || !frame.success || state.data.expiresAt <= now) {
      socket.close(1008, 'peticion invalida');
      return;
    }
    const sender = state.data;
    if (frame.data.op === 'refresh') {
      const fresh = await this.consume(frame.data.token);
      // Durante el hash pudo llegar otra señal. Conservamos esa secuencia y su cuota.
      const current = attachmentSchema.safeParse(socket.deserializeAttachment());
      if (
        !fresh ||
        !current.success ||
        socket.readyState !== 1 ||
        fresh.self !== sender.self ||
        fresh.peerDeviceId !== sender.peerDeviceId ||
        fresh.role !== sender.role ||
        fresh.sessionId !== sender.sessionId ||
        fresh.authorizedAt <= current.data.authorizedAt ||
        current.data.expiresAt <= Date.now()
      ) {
        socket.close(1008, 'permiso invalido');
        return;
      }
      socket.serializeAttachment({ ...current.data, authorizedAt: fresh.authorizedAt, expiresAt: fresh.expiresAt });
      socket.send(JSON.stringify({ op: 'refreshed', expiresAt: fresh.expiresAt }));
      return;
    }

    const { message, ref } = frame.data;
    if (now - sender.interval >= 1000) {
      sender.interval = now;
      sender.count = 0;
    }
    const signal = allowedSignal(message, sender);
    if (!signal || ref <= sender.lastRef || ++sender.count > 64) {
      socket.close(1008, 'mensaje no autorizado');
      return;
    }
    socket.serializeAttachment({ ...sender, lastRef: ref });
    const opposite = sender.role === 'host' ? 'controller' : 'host';
    const target = this.ctx.getWebSockets(opposite).find((peer) => {
      const remote = attachmentSchema.safeParse(peer.deserializeAttachment());
      return (
        peer.readyState === 1 &&
        remote.success &&
        remote.data.expiresAt > now &&
        remote.data.self === sender.peerDeviceId &&
        remote.data.peerDeviceId === sender.self &&
        remote.data.sessionId === sender.sessionId
      );
    });
    let delivered = false;
    if (target) {
      try {
        target.send(JSON.stringify({ op: 'signal', message: signal }));
        delivered = true;
      } catch {
        target.close(1011, 'canal no disponible');
      }
    }
    socket.send(JSON.stringify({ op: 'ack', ref, ok: delivered }));
  }

  webSocketClose(socket: WebSocket, code: number): void {
    this.disconnectPeer(socket);
    socket.close(code === 1000 ? 1000 : 1001, 'fin');
  }

  webSocketError(socket: WebSocket): void {
    this.disconnectPeer(socket);
    socket.close(1011, 'error de transporte');
  }

  private disconnectPeer(socket: WebSocket): void {
    const state = attachmentSchema.safeParse(socket.deserializeAttachment());
    if (!state.success || state.data.sessionId === null) return;
    const side = state.data.role;
    // Un cierre tardío del socket sustituido no debe cerrar la sesión recién conectada.
    if (this.ctx.getWebSockets(side).some((other) => other !== socket && other.readyState === 1))
      return;
    const opposite = side === 'host' ? 'controller' : 'host';
    for (const peer of this.ctx.getWebSockets(opposite)) {
      if (peer.readyState === 1) peer.close(1001, 'el par se desconecto');
    }
  }
}
