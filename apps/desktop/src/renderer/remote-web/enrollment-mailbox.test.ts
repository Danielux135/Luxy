import {
  createAdminEnrollmentOffer,
  fromBase64Url,
  hashBody,
  requestParts,
  unsealAdminEnrollmentResponse,
  verify,
  type AdminEnrollmentEnvelope,
} from '@luxy/remote-crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindEnrollmentMailbox } from './enrollment-mailbox.js';
import { fixture, openViewer } from './enrollment-test-fixture.js';

const path = '/api/remote/enrollment/mailbox';
afterEach(() => {
  vi.doUnmock('./store.js');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function setup(startMain = false) {
  const f = await fixture(!startMain);
  const { offer, privateKey } = await createAdminEnrollmentOffer(f.challenge, f.host.privateKey);
  const packet = {
    id: f.challenge.id,
    expiresAt: f.challenge.expiresAt,
    challenge: offer,
    reply: null as AdminEnrollmentEnvelope | null,
  };
  const state = {
    answerRead: async (): Promise<unknown> => ({ packet }),
    answerReply: async (): Promise<unknown> => ({ ok: true }),
  };
  const posts: string[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, options) => {
    if (url === '/config.json') return Response.json({ gateway: f.pins.gatewayOrigin });
    expect(url).toBe(path);
    const headers = new Headers(options?.headers);
    const raw = String(options?.body);
    const parts = requestParts('POST', path, await hashBody(raw), {
      deviceId: headers.get('x-luxy-device')!,
      timestamp: Number(headers.get('x-luxy-timestamp')),
      nonce: headers.get('x-luxy-nonce')!,
    });
    expect(headers.get('x-luxy-device')).toBe(f.pins.peerId);
    expect(
      verify(
        fromBase64Url(f.pins.peerKey),
        'luxy.auth.challenge.v1',
        parts,
        fromBase64Url(headers.get('x-luxy-signature')!),
      ),
    ).toBe(true);
    posts.push(raw);
    const body = JSON.parse(raw);
    expect(body.peerDeviceId).toBe(f.pins.hostId);
    if (body.op === 'read') return Response.json(await state.answerRead());
    if (body.op === 'reply') {
      if (packet.reply && JSON.stringify(packet.reply) !== JSON.stringify(body.reply))
        return new Response('Otra respuesta ya está guardada', { status: 409 });
      packet.reply = body.reply;
      return Response.json(await state.answerReply());
    }
    throw new Error('Operación inesperada');
  });
  f.element('admin-challenge').value = '';
  vi.stubGlobal('fetch', fetch);
  if (startMain) await openViewer(f, fetch);
  else
    bindEnrollmentMailbox(
      <T extends HTMLElement>(id: string) => f.element(id) as unknown as T,
      f.pins.gatewayOrigin,
      f.identity,
      () => f.pair,
    );
  return {
    ...f,
    offer,
    privateKey,
    packet,
    state,
    posts,
    read: () => f.element('admin-read').onclick(),
    send: () => f.element('admin-send').onclick(),
    note: () => f.element('admin-mailbox-status').textContent,
    cleanup: () => f.element('admin-challenge').dispatchEvent(new Event('input')),
  };
}

describe('buzón del visor emparejado', () => {
  it('el visor real recoge la oferta, firma con UV, envía sólo el sobre y el host lo descifra y valida', async () => {
    const f = await setup(true);
    expect(f.posts).toEqual([]);
    await f.read();
    expect(JSON.parse(f.element('admin-challenge').value)).toEqual(f.challenge);
    expect(f.create).not.toHaveBeenCalled();
    await f.start();
    await f.finish();
    expect(f.posts).toHaveLength(1);
    expect(f.element('admin-manual-output').hidden).toBe(true);
    const answer = JSON.parse(f.answer());
    await f.send();
    expect(f.answer()).toBe('');
    const wire = JSON.parse(f.posts[1]!);
    expect(wire).toEqual({
      peerDeviceId: f.pins.hostId,
      op: 'reply',
      id: f.challenge.id,
      reply: expect.objectContaining({
        id: f.challenge.id,
        version: 1,
        ciphertext: expect.any(String),
        peerEphemeralKey: expect.any(String),
        iv: expect.any(String),
      }),
    });
    expect(f.posts[1]).not.toContain(answer.spki);
    expect(f.posts[1]).not.toContain(answer.credentialId);
    expect(f.posts[1]).not.toContain(answer.pairSignature);
    expect(f.note()).toContain('El host debe importarla y confirmar');
    const decrypted = await unsealAdminEnrollmentResponse(
      f.offer,
      f.privateKey,
      wire.reply,
      f.pins,
    );
    expect(decrypted).toEqual(answer);
    expect(await f.issuer.check(decrypted, () => f.pins)).toMatchObject({
      role: 'cut_revoke',
      peerId: f.pins.peerId,
    });
    await f.send();
    expect(f.posts).toHaveLength(2);
    await f.read();
    expect(f.note()).toContain('ya contiene una respuesta');
    f.cleanup();
  });

  it.each(['absent', 'id', 'expiry', 'signature', 'reply', 'sibling'] as const)(
    'rechaza o muestra el estado %s sin activar WebAuthn',
    async (issue) => {
      const f = await setup();
      if (issue === 'absent') f.state.answerRead = async () => ({ packet: null });
      if (issue === 'id') f.packet.id = crypto.randomUUID();
      if (issue === 'expiry') f.packet.expiresAt++;
      if (issue === 'signature') f.packet.challenge.signature = 'A'.repeat(86);
      if (issue === 'reply')
        f.state.answerRead = async () => ({ packet: { ...f.packet, reply: { id: 'x' } } });
      if (issue === 'sibling') f.pair.deviceId = crypto.randomUUID();
      await f.read();
      expect(f.note()).toContain(issue === 'absent' ? 'no tiene un reto' : 'No se pudo');
      expect(f.element('admin-challenge').value).toBe('');
      expect(f.create).not.toHaveBeenCalled();
      expect(f.element('admin-send').hidden).toBe(true);
      f.cleanup();
    },
  );

  it('preserva el reto manual si una lectura anterior llega después, y no firma una petición cancelada', async () => {
    const f = await setup();
    const first = f.read();
    f.cleanup();
    await first;
    expect(f.posts).toEqual([]);
    let resolve!: (payload: unknown) => void;
    f.state.answerRead = () =>
      new Promise((r) => {
        resolve = r;
      });
    const delayed = f.read();
    await vi.waitFor(() => expect(f.posts).toHaveLength(1));
    f.element('admin-challenge').value = 'reto manual';
    f.cleanup();
    resolve({ packet: f.packet });
    await delayed;
    expect(f.element('admin-challenge').value).toBe('reto manual');
    expect(f.element('admin-send').hidden).toBe(true);
  });

  it('vuelve a validar antes de transmitir si cambia el par o vence mientras firma la petición', async () => {
    for (const event of ['expired', 'peer']) {
      const f = await setup();
      await f.read();
      await f.start();
      await f.finish();
      const sign = crypto.subtle.sign.bind(crypto.subtle);
      const spy = vi.spyOn(crypto.subtle, 'sign').mockImplementationOnce(async (...args) => {
        const sig = await sign(...args);
        if (event === 'expired') vi.spyOn(Date, 'now').mockReturnValue(f.challenge.expiresAt);
        else f.pair.deviceId = crypto.randomUUID();
        return sig;
      });
      await f.send();
      expect(spy).toHaveBeenCalled();
      expect(f.posts).toHaveLength(1);
      expect(f.note()).toContain('No se ha confirmado');
      f.cleanup();
      vi.restoreAllMocks();
    }
  });

  it('la respuesta en el buzón debe pertenecer a la misma oferta', async () => {
    const f = await setup();
    await f.read();
    await f.start();
    await f.finish();
    await f.send();
    f.packet.reply!.id = crypto.randomUUID();
    await f.read();
    expect(f.note()).toContain('No se pudo recoger');
    expect(f.element('admin-send').hidden).toBe(true);
    f.cleanup();
  });

  it('impide el envío fuera de tamaño o plazo monótono aunque la prueba siga preparada', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    const f = await setup();
    await f.read();
    await f.start();
    await f.finish();
    const answer = f.answer();
    f.element('admin-response').value = answer.padEnd(32769);
    await f.send();
    expect(f.posts).toHaveLength(1);
    f.element('admin-response').value = answer;
    clock.mockReturnValue(120000);
    await f.send();
    expect(f.posts).toHaveLength(1);
    expect(f.note()).toContain('No se ha confirmado');
    f.cleanup();
  });

  it('un reintento tras perder la respuesta reutiliza los bytes exactos de la escritura anterior', async () => {
    const f = await setup();
    await f.read();
    await f.start();
    await f.finish();
    const original = f.answer();
    f.state.answerReply = async () => { throw new TypeError('respuesta perdida tras guardar'); };
    await f.send();
    expect(f.note()).toContain('No se ha confirmado');
    expect(f.element('admin-manual-output').hidden).toBe(true);
    expect(f.posts).toHaveLength(2);
    f.element('admin-response').value = original + ' ';
    await f.send();
    expect(f.posts).toHaveLength(2);
    f.element('admin-response').value = original;
    f.state.answerReply = async () => ({ ok: true });
    await f.send();
    expect(f.posts).toHaveLength(3);
    expect(f.posts[2]).toBe(f.posts[1]);
    expect(f.note()).toContain('El host debe importarla y confirmar');
    expect(f.get).toHaveBeenCalledOnce();
    expect(f.answer()).toBe('');
    f.cleanup();
  });

  it('sin confirmación del buzón conserva la prueba para reintentar el mismo envío', async () => {
    const f = await setup();
    await f.read();
    await f.start();
    await f.finish();
    const manual = f.answer();
    f.state.answerReply = async () => ({ ok: false });
    await f.send();
    expect(f.note()).toContain('No se ha confirmado');
    expect(f.answer()).toBe(manual);
    f.cleanup();
  });
});
