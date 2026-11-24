import { withDeviceAuth, type RemoteDeps } from './remote.js';
import { activeRole } from './remote-signaling.js';

import { adminRequestBoxSchema, mailboxRequestSchema } from '../remote-enrollment-mailbox.js';

type Deps = RemoteDeps & { enrollmentMailboxes?: DurableObjectNamespace };

function failure(status: number, code: string): Response {
  return Response.json({ error: { code } }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function handleEnrollmentMailbox(request: Request, deps: Deps): Promise<Response> {
  return withDeviceAuth(async (_request, _deps, device) => {
    let body: unknown;
    try {
      body = JSON.parse(device.body);
    } catch {
      return failure(400, 'malformed');
    }
    const notice = new URL(request.url).pathname === '/api/remote/admin/requests';
    const parsed = notice
      ? adminRequestBoxSchema.safeParse(body)
      : mailboxRequestSchema.safeParse(body);
    if (!parsed.success) return failure(400, 'malformed');
    const op = parsed.data;
    const peers = await deps.remote.signalingPeers(device.row.id, op.peerDeviceId);
    const self = peers.find((row) => row.id === device.row.id);
    const peer = peers.find((row) => row.id === op.peerDeviceId);
    const role = activeRole(self, peer);
    if (!role || !self || !peer) return failure(403, 'forbidden');
    const hostId = role === 'host' ? self.id : peer.id;
    const peerId = role === 'host' ? peer.id : self.id;
    const publisher = notice ? 'controller' : 'host';
    if ((op.op === 'publish' || op.op === 'clear') && role !== publisher)
      return failure(403, 'forbidden');
    if ((op.op === 'reply' || op.op === 'seen') && role === publisher)
      return failure(403, 'forbidden');
    if (op.op === 'publish') {
      const origin = new URL(request.url).origin;
      if ('request' in op) {
        const r = op.request;
        if (r.hostId !== hostId || r.adminId !== peerId || r.gatewayOrigin !== origin)
          return failure(400, 'malformed');
      } else {
        const c = op.challenge.challenge;
        if (
          c.id !== op.id ||
          c.expiresAt !== op.expiresAt ||
          c.hostId !== hostId ||
          c.peerId !== peerId ||
          c.hostKey !== device.row.public_key ||
          c.gatewayOrigin !== origin
        )
          return failure(400, 'malformed');
      }
    }
    if (
      (op.op === 'reply' && op.reply.id !== op.id) ||
      (op.op === 'seen' && op.seen.requestId !== op.id)
    )
      return failure(400, 'malformed');
    if (!deps.enrollmentMailboxes) return failure(503, 'unavailable');
    try {
      const boxes = deps.enrollmentMailboxes;
      const prefix = notice ? 'luxy.admin.request.v1:' : 'luxy.enroll.v1:';
      const box = boxes.get(boxes.idFromName(prefix + hostId + ':' + peerId));
      return await box.fetch(
        notice ? 'https://mailbox.internal/request' : 'https://mailbox.internal/exchange',
        {
          method: 'POST',
          body: JSON.stringify(op),
        },
      );
    } catch {
      return failure(503, 'unavailable');
    }
  }, 32 * 1024)(request, deps);
}
