import {
  realtimeTicketRequestSchema,
  realtimeTicketSchema,
  realtimeTopic,
  REMOTE_SOCKET_PROTOCOL,
  remoteTokenSchema,
} from '@luxy/remote-protocol';
import type { RemoteDeps } from './remote.js';
import { withDeviceAuth } from './remote.js';

type RoomDeps = RemoteDeps & { signalRooms?: DurableObjectNamespace };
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

export async function handleSignalingTicket(request: Request, deps: RoomDeps): Promise<Response> {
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
    if (!peer || peer.revoked_at !== null || self.revoked_at !== null || self.id === peer.id)
      return denied();
    const host =
      self.kind === 'desktop' && self.peer_device_id === null && peer.peer_device_id === self.id;
    const controller =
      peer.kind === 'desktop' && peer.peer_device_id === null && self.peer_device_id === peer.id;
    if (!host && !controller) return denied();
    if (!deps.signalRooms) return unavailable();
    const role = host ? ('host' as const) : ('controller' as const);
    const endpoint = { self: self.id, peerDeviceId: peer.id, sessionId, role };
    const id = deps.signalRooms.idFromName(realtimeTopic(endpoint));
    const url = new URL('/api/remote/signaling/socket/' + id.toString(), request.url);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      // /issue solo existe en el binding; ninguna ruta de red reenvía a ese método.
      const issued = await deps.signalRooms.get(id).fetch('https://room.internal/issue', {
        method: 'POST',
        body: JSON.stringify(endpoint),
      });
      if (!issued.ok) return unavailable();
      const data = await issued.json<{ token: string; expiresAt: number }>();
      const ticket = realtimeTicketSchema.safeParse({ ...endpoint, ...data, url: url.href });
      return ticket.success ? reply(ticket.data, 200) : unavailable();
    } catch {
      return unavailable();
    }
  }, 512)(request, deps);
}

export async function handleSignalingSocket(
  request: Request,
  rooms: DurableObjectNamespace | undefined,
  room: string,
): Promise<Response> {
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
    return reply({ error: { code: 'denied' } }, 403);
  try {
    const id = rooms.idFromString(room);
    // Se reconstruye la petición interna: ninguna cabecera del cliente fija el rol ni la pareja.
    return await rooms.get(id).fetch('https://room.internal/connect', {
      headers: {
        Upgrade: 'websocket',
        'Sec-WebSocket-Protocol': REMOTE_SOCKET_PROTOCOL,
        'X-Luxy-Room-Ticket': credentials[1]!,
      },
    });
  } catch {
    return reply({ error: { code: 'denied' } }, 403);
  }
}
