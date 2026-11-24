import {
  REALTIME_TICKET_TTL_MS,
  realtimeTicketRequestSchema,
  realtimeTicketSchema,
  realtimeTopic,
  REMOTE_SOCKET_PROTOCOL,
  remoteTokenSchema,
  type RemoteEndpoint,
} from '@luxy/remote-protocol';
import type { RemoteDeps } from './remote.js';
import { withDeviceAuth } from './remote.js';
import type { RemoteDeviceRow } from '../remote-repository.js';
import { socketRedemptionSchema } from '../remote-signal-room.js';

type RoomDeps = RemoteDeps & { signalRooms?: DurableObjectNamespace };
type SignalingPeer = Pick<RemoteDeviceRow, 'id' | 'kind' | 'peer_device_id' | 'revoked_at'>;

export function activeRole(self?: SignalingPeer | null, peer?: SignalingPeer | null) {
  if (!self || !peer || self.revoked_at !== null || peer.revoked_at !== null || self.id === peer.id) return null;
  if (self.kind === 'desktop' && self.peer_device_id === null && peer.peer_device_id === self.id) return 'host';
  if (peer.kind === 'desktop' && peer.peer_device_id === null && self.peer_device_id === peer.id) return 'controller';
  return null;
}
function reply(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
function unavailable() {
  return reply(
    { error: { code: 'unavailable', detail: 'senalizacion privada no disponible' } },
    503,
  );
}

function socketDenied() {
  return reply({ error: { code: 'denied' } }, 403);
}

export async function handleSignalingTicket(request: Request, deps: RoomDeps): Promise<Response> {
  // Incluye en la vigencia el tiempo empleado en comprobar ambos aparatos.
  const authorizedAt = Date.now();
  return withDeviceAuth(async (_request, _deps, device) => {
    let raw: unknown;
    try {
      raw = JSON.parse(device.body);
    } catch {
      raw = null;
    }
    const parsed = realtimeTicketRequestSchema.safeParse(raw);
    if (!parsed.success)
      return reply({ error: { code: 'malformed', detail: 'peticion de canal invalida' } }, 400);
    const { peerDeviceId, sessionId } = parsed.data;
    const peer = await deps.remote.getDeviceById(peerDeviceId);
    const self = device.row;
    const denied = () => reply({ error: { code: 'forbidden', detail: 'par no autorizado' } }, 403);
    const role = activeRole(self, peer);
    if (!peer || !role) return denied();
    if (!deps.signalRooms) return unavailable();
    const endpoint: RemoteEndpoint = { self: self.id, peerDeviceId: peer.id, sessionId, role };
    const id = deps.signalRooms.idFromName(realtimeTopic(endpoint));
    const url = new URL('/api/remote/signaling/socket/' + id.toString(), request.url);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      // /issue solo existe en el binding; ninguna ruta de red reenvía a ese método.
      const issued = await deps.signalRooms.get(id).fetch('https://room.internal/issue', {
        method: 'POST',
        body: JSON.stringify({ ...endpoint, authorizedAt }),
      });
      if (!issued.ok) return unavailable();
      const data = await issued.json<{ token: string; expiresAt: number }>();
      const ticket = realtimeTicketSchema.safeParse({ ...endpoint, ...data, url: url.href });
      if (!ticket.success || ticket.data.expiresAt !== authorizedAt + REALTIME_TICKET_TTL_MS ||
          ticket.data.expiresAt <= Date.now()) return unavailable();
      return reply(ticket.data, 200);
    } catch {
      return unavailable();
    }
  }, 512)(request, deps);
}

export async function handleSignalingSocket(
  request: Request,
  deps: RoomDeps,
  room: string,
): Promise<Response> {
  const rooms = deps.signalRooms;
  if (!rooms) return unavailable();
  const credentials = (request.headers.get('Sec-WebSocket-Protocol') ?? '')
    .split(',')
    .map((s) => s.trim());
  if (
    new URL(request.url).search ||
    request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' ||
    !/^[a-f0-9]{64}$/.test(room) ||
    credentials.length !== 2 ||
    credentials[0] !== REMOTE_SOCKET_PROTOCOL ||
    !remoteTokenSchema.safeParse(credentials[1]).success
  )
    return socketDenied();
  try {
    const stub = rooms.get(rooms.idFromString(room));
    const redemption = await stub.fetch('https://room.internal/redeem', {
      method: 'POST', headers: { 'X-Luxy-Room-Ticket': credentials[1]! },
    });
    if (!redemption.ok) return socketDenied();
    const redeemed = socketRedemptionSchema.safeParse(await redemption.json());
    if (!redeemed.success) return socketDenied();
    const { lease, proof } = redeemed.data;
    if (rooms.idFromName(realtimeTopic(lease)).toString() !== room) return socketDenied();
    const peers = await deps.remote.signalingPeers(lease.self, lease.peerDeviceId);
    const role = activeRole(
      peers.find(row => row.id === lease.self),
      peers.find(row => row.id === lease.peerDeviceId),
    );
    if (role !== lease.role || Date.now() >= lease.expiresAt) return socketDenied();
    return await stub.fetch('https://room.internal/connect', {
      headers: {
        Upgrade: 'websocket',
        'Sec-WebSocket-Protocol': REMOTE_SOCKET_PROTOCOL,
        'X-Luxy-Socket-Proof': proof,
      },
    });
  } catch {
    return socketDenied();
  }
}
