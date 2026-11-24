import { withDeviceAuth, type RemoteDeps } from './remote.js';
import { activeRole } from './remote-signaling.js';

import { mailboxRequestSchema } from '../remote-enrollment-mailbox.js';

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
    const parsed = mailboxRequestSchema.safeParse(body);
    if (!parsed.success) return failure(400, 'malformed');
    const op = parsed.data;
    const peers = await deps.remote.signalingPeers(device.row.id, op.peerDeviceId);
    const self = peers.find((row) => row.id === device.row.id);
    const peer = peers.find((row) => row.id === op.peerDeviceId);
    const role = activeRole(self, peer);
    if (!role || !self || !peer) return failure(403, 'forbidden');
    const hostId = role === 'host' ? self.id : peer.id;
    const peerId = role === 'host' ? peer.id : self.id;
    if ((op.op === 'publish' || op.op === 'clear') && role !== 'host')
      return failure(403, 'forbidden');
    if (op.op === 'reply' && role !== 'controller') return failure(403, 'forbidden');
    if (op.op === 'publish') {
      const challenge = op.challenge.challenge;
      if (
        challenge.id !== op.id ||
        challenge.expiresAt !== op.expiresAt ||
        challenge.hostId !== hostId ||
        challenge.peerId !== peerId ||
        challenge.hostKey !== device.row.public_key ||
        challenge.gatewayOrigin !== new URL(request.url).origin
      ) {
        return failure(400, 'malformed');
      }
    }
    if (op.op === 'reply' && op.reply.id !== op.id) return failure(400, 'malformed');
    if (!deps.enrollmentMailboxes) return failure(503, 'unavailable');
    try {
      const boxes = deps.enrollmentMailboxes;
      const box = boxes.get(boxes.idFromName('luxy.enroll.v1:' + hostId + ':' + peerId));
      return await box.fetch('https://mailbox.internal/exchange', {
        method: 'POST',
        body: JSON.stringify(op),
      });
    } catch {
      return failure(503, 'unavailable');
    }
  }, 32 * 1024)(request, deps);
}
