import { describe, expect, it, vi } from 'vitest';
import {
  AdminEnrollment,
  createAdminEnrollmentOffer,
  generateIdentity,
  toBase64Url,
} from '@luxy/remote-crypto';
import { RemoteEnrollmentMailbox } from './remote-enrollment-mailbox.js';

async function scenario() {
  const host = generateIdentity(),
    peer = generateIdentity();
  const scope = {
    hostId: crypto.randomUUID(),
    peerId: crypto.randomUUID(),
    hostKey: toBase64Url(host.publicKey),
    peerKey: toBase64Url(peer.publicKey),
    gatewayOrigin: 'https://gateway.test',
    controllerOrigin: 'http://localhost:47831',
  };
  const challenge = new AdminEnrollment().issue(scope, host.privateKey);
  const { offer } = await createAdminEnrollmentOffer(challenge, host.privateKey);
  const stored = new Map<string, unknown>();
  const tx = {
    get: (key: string) => stored.get(key),
    put: (key: string, value: unknown) => stored.set(key, value),
    delete: (key: string) => stored.delete(key),
    setAlarm: vi.fn(),
  };
  const ctx = { storage: { transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
  const room = new RemoteEnrollmentMailbox(ctx as unknown as DurableObjectState);
  const call = (op: object) =>
    room.fetch(
      new Request('https://internal/exchange', {
        method: 'POST',
        body: JSON.stringify({ peerDeviceId: scope.peerId, ...op }),
      }),
    );
  const { id, expiresAt } = challenge;
  const publish = { op: 'publish', id, expiresAt, challenge: offer };
  const reply = {
    version: 1,
    id,
    peerEphemeralKey: toBase64Url(generateIdentity().publicKey),
    iv: toBase64Url(new Uint8Array(12)),
    ciphertext: toBase64Url(new Uint8Array(18)),
  };
  const read = async () => (await call({ op: 'read' })).json();
  return { room, tx, call, publish, reply, read, stored, id, expiresAt };
}

describe('buzón temporal de altas', () => {
  it('conserva una sola oferta y una sola respuesta, y permite reintentar los mismos bytes', async () => {
    const { call, tx, publish, reply, read, id, expiresAt } = await scenario();
    expect(await read()).toEqual({ packet: null });
    expect((await call(publish)).status).toBe(200);
    expect(tx.setAlarm).toHaveBeenCalledWith(expiresAt);
    expect((await call({ op: 'reply', id, reply })).status).toBe(200);
    expect((await call(publish)).status).toBe(200);
    expect((await call({ op: 'reply', id, reply })).status).toBe(200);
    expect(
      (
        await call({
          op: 'reply',
          id,
          reply: { ...reply, iv: toBase64Url(new Uint8Array(12).fill(1)) },
        })
      ).status,
    ).toBe(409);
    expect((await call({ op: 'reply', id: crypto.randomUUID(), reply })).status).toBe(409);
    expect(
      (await call({ op: 'reply', id, reply: { ...reply, id: crypto.randomUUID() } })).status,
    ).toBe(409);
    expect(await read()).toEqual({
      packet: { id, expiresAt, challenge: publish.challenge, reply },
    });
  });
  it('rechaza reemplazos, cierres tardíos y la resurrección de un alta cancelada', async () => {
    const { call, publish, reply, read, id } = await scenario();
    await call(publish);
    const other = (await scenario()).publish;
    expect((await call(other)).status).toBe(409);
    expect((await call({ op: 'clear', id: other.id })).status).toBe(409);
    expect((await call({ op: 'clear', id })).status).toBe(200);
    expect(await read()).toEqual({ packet: null });
    expect((await call(publish)).status).toBe(409);
    expect((await call({ op: 'reply', id, reply })).status).toBe(409);
    expect((await call(other)).status).toBe(200);
    expect((await call({ op: 'clear', id })).status).toBe(409);
  });
  it('a la expiración exacta deja de servir o aceptar mensajes aunque la alarma se retrase', async () => {
    const { room, stored, call, publish, reply, read, id, expiresAt } = await scenario();
    await call(publish);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(expiresAt - 1);
    try {
      await room.alarm();
      expect(await read()).toMatchObject({ packet: { id } });
      clock.mockReturnValue(expiresAt);
      expect(await read()).toEqual({ packet: null });
      expect((await call({ op: 'reply', id, reply })).status).toBe(409);
      expect((await call(publish)).status).toBe(409);
      await room.alarm();
      expect(stored.size).toBe(0);
    } finally {
      clock.mockRestore();
    }
  });
});
