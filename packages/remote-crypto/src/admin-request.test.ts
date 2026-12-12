import { describe, expect, it, vi } from 'vitest';
import { CLOCK_SKEW_TOLERANCE_MS } from '@luxy/remote-protocol';
import { generateIdentity, toBase64Url } from './identity.js';
import {
  createAdminRequest,
  signAdminRequestSeen,
  verifyAdminRequest,
  verifyAdminRequestSeen,
} from './admin-request.js';

async function fixture() {
  const host = generateIdentity();
  const peer = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const pins = {
    hostId: crypto.randomUUID(),
    peerId: crypto.randomUUID(),
    hostKey: toBase64Url(host.publicKey),
    peerKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', peer.publicKey))),
    gatewayOrigin: 'https://gateway.test',
    controllerOrigin: 'http://localhost:47831',
  };
  const target = crypto.randomUUID();
  const make = () => createAdminRequest(pins, target, 'cut', peer.privateKey);
  const request = await make();
  return { host, peer, pins, request, make };
}

describe('solicitud previa de un reto administrativo', () => {
  it('firma el destino, el tipo y el ámbito y rechaza formatos ejecutables', async () => {
    const { request, peer, pins } = await fixture();
    expect(verifyAdminRequest(request, pins)).toEqual(request);
    for (const change of [
      { id: crypto.randomUUID() },
      { adminId: crypto.randomUUID() },
      { hostId: crypto.randomUUID() },
      { action: 'revoke' },
      { targetId: crypto.randomUUID() },
      { targetId: pins.peerId },
      { gatewayOrigin: 'invalido' },
      { purpose: 'attended_admin_order' },
      { execute: true },
      { signature: '%' },
      { expiresAt: request.expiresAt + 1 },
    ]) {
      expect(verifyAdminRequest({ ...request, ...change }, pins)).toBeNull();
    }
    for (const change of [
      { hostKey: toBase64Url(generateIdentity().publicKey) },
      { peerKey: toBase64Url(generateIdentity().publicKey) },
      { gatewayOrigin: 'https://other.test' },
      { controllerOrigin: 'http://localhost:1' },
    ]) {
      expect(verifyAdminRequest(request, { ...pins, ...change })).toBeNull();
    }
    await expect(createAdminRequest(pins, pins.hostId, 'cut', peer.privateKey)).rejects.toThrow();
  });
  it('el acuse sólo afirma la lectura del aviso exacto y caduca con él', async () => {
    const { host, request, pins, make } = await fixture();
    const ack = signAdminRequestSeen(request, pins, host.privateKey);
    const next = await make();
    expect(verifyAdminRequestSeen(ack, request, pins)).toBe(true);
    expect(verifyAdminRequestSeen(ack, next, pins)).toBe(false);
    expect(verifyAdminRequestSeen({ ...ack, requestId: next.id }, request, pins)).toBe(false);
    expect(
      verifyAdminRequestSeen({ ...ack, requestSignature: next.signature }, request, pins),
    ).toBe(false);
    expect(verifyAdminRequestSeen({ ...ack, seenAt: request.issuedAt - 1 }, request, pins)).toBe(
      false,
    );
    expect(verifyAdminRequestSeen({ ...ack, sessionId: crypto.randomUUID() }, request, pins)).toBe(
      false,
    );
    expect(
      verifyAdminRequestSeen({ ...ack, purpose: 'attended_admin_result' }, request, pins),
    ).toBe(false);
    expect(verifyAdminRequestSeen(ack, request, pins, request.expiresAt)).toBe(false);
    // Con margen de reloj, un verificador algo por detrás del emisor sigue aceptando.
    expect(verifyAdminRequest(request, pins, request.issuedAt - 1)).toEqual(request);
    expect(verifyAdminRequest(request, pins, request.issuedAt - CLOCK_SKEW_TOLERANCE_MS)).toEqual(request);
    expect(verifyAdminRequest(request, pins, request.issuedAt - CLOCK_SKEW_TOLERANCE_MS - 1)).toBeNull();
    expect(verifyAdminRequest(request, pins, request.expiresAt - 1)).toEqual(request);
    expect(verifyAdminRequest(request, pins, request.expiresAt)).toBeNull();
    expect(() => signAdminRequestSeen(request, pins, generateIdentity().privateKey)).toThrow();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(request.expiresAt);
    try {
      expect(() => signAdminRequestSeen(request, pins, host.privateKey)).toThrow();
    } finally {
      clock.mockRestore();
    }
  });
});
