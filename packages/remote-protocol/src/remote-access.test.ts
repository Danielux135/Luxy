import { describe, expect, it } from 'vitest';
import { allowedSignal, type RemoteEndpoint } from './realtime-ticket.js';
import { signalingMessage } from './signaling.js';
import {
  remoteAccessChallengeSchema,
  remoteAccessProofSchema,
  type RemoteAccessChallenge,
} from './remote-access.js';

const hostId = crypto.randomUUID(),
  peerId = crypto.randomUUID(),
  sessionId = crypto.randomUUID();
const host: RemoteEndpoint = { self: hostId, peerDeviceId: peerId, role: 'host', sessionId };
const peer: RemoteEndpoint = { self: peerId, peerDeviceId: hostId, role: 'controller', sessionId };
const now = Date.now(),
  nonce = 'A'.repeat(43),
  signature = 'A'.repeat(86);
const challenge: RemoteAccessChallenge = {
  version: 1,
  sessionId,
  hostId,
  peerId,
  hostKey: 'A'.repeat(87),
  peerKey: 'B' + 'A'.repeat(86),
  gatewayOrigin: 'https://gateway.invalid',
  mode: 'enroll',
  requested: ['view'],
  ceiling: ['view'],
  challenge: nonce,
  createChallenge: 'B' + 'A'.repeat(42),
  issuedAt: now,
  expiresAt: now + 60_000,
  factor: null,
  signature,
};
const proof = {
  version: 1,
  sessionId,
  challenge: nonce,
  credentialId: 'YQ',
  spki: 'Yg',
  assertion: { credentialId: 'YQ', clientDataJSON: 'Yg', authenticatorData: 'Yw', signature: 'ZA' },
  pairSignature: signature,
};

describe('sobre de acceso recordado en la sala privada', () => {
  it.each(['attended', 'unattended'])(
    'admite %s sólo como solicitud del controlador en el buzón de ese par',
    (mode) => {
      const body = { type: 'session.request', mode, deviceId: peerId, requested: ['view'] };
      const request = signalingMessage('session.request', sessionId, peerId, body);
      expect(allowedSignal(request, { ...peer, sessionId: null })).toEqual(request);
      expect(allowedSignal(request, { ...host, sessionId: null })).toBeNull();
      expect(allowedSignal(request, peer)).toBeNull();
      expect(
        allowedSignal(
          { ...request, payload: { ...body, deviceId: crypto.randomUUID() } },
          { ...peer, sessionId: null },
        ),
      ).toBeNull();
    },
  );
  it.each([
    ['session.challenge', challenge, host, peer],
    ['session.proof', proof, peer, host],
  ] as const)(
    '%s sólo pasa en sentido correcto y con el ID de la sesión en ambos sobres',
    (kind, body, sender, other) => {
      const signal = signalingMessage(kind, sessionId, sender.self, body);
      expect(allowedSignal(signal, sender)).toEqual(signal);
      expect(allowedSignal({ ...signal, from: other.self }, other)).toBeNull();
      expect(allowedSignal(signal, { ...sender, sessionId: null })).toBeNull();
      expect(allowedSignal(signal, { ...sender, sessionId: crypto.randomUUID() })).toBeNull();
      expect(
        allowedSignal({ ...signal, payload: { ...body, sessionId: crypto.randomUUID() } }, sender),
      ).toBeNull();
      expect(allowedSignal({ ...signal, payload: { ...body, admin: true } }, sender)).toBeNull();
    },
  );
  it('sólo una solicitud atendida puede anunciar que el usuario del visor quiere registrar una credencial', () => {
    const inbox = { ...peer, sessionId: null };
    const request = (mode: string | undefined, rememberable: boolean) =>
      signalingMessage('session.request', sessionId, peerId, {
        type: 'session.request',
        deviceId: peerId,
        mode,
        requested: ['view'],
        rememberable,
      });
    expect(allowedSignal(request('attended', true), inbox)).toBeTruthy();
    expect(allowedSignal(request(undefined, true), inbox)).toBeNull();
    expect(allowedSignal(request('unattended', true), inbox)).toBeNull();
    expect(allowedSignal(request('attended', false), inbox)).toBeNull();
  });
  it('rechaza ámbito inválido, plazos largos, factores de otra finalidad y campos ambiguos', () => {
    for (const patch of [
      { peerId: hostId },
      { peerKey: challenge.hostKey },
      { requested: ['view', 'view'] },
      { ceiling: ['view', 'admin'] },
      { gatewayOrigin: 'https://gateway.invalid/auth' },
      { expiresAt: now + 60_001 },
      { mode: 'connect' },
      { createChallenge: nonce },
      { factor: { credentialId: 'YQ', spki: 'Yg' } },
      { signature: 'A'.repeat(85) + 'B' },
      { version: 2 },
      { challenge: '!' },
    ])
      expect(remoteAccessChallengeSchema.safeParse({ ...challenge, ...patch }).success).toBe(false);
    for (const patch of [
      { credentialId: 'AA' },
      { challenge: 'a' },
      { assertion: { ...proof.assertion, password: 'x' } },
    ])
      expect(remoteAccessProofSchema.safeParse({ ...proof, ...patch }).success).toBe(false);
  });
});
