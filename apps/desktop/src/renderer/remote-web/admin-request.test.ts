import {
  createAdminRequest,
  fromBase64Url,
  hashBody,
  requestParts,
  signAdminRequestSeen,
  verify,
  verifyAdminRequest,
  type AdminRequest,
} from '@luxy/remote-crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindAdminRequest } from './admin-request.js';
import { fixture, openViewer } from './enrollment-test-fixture.js';

const path = '/api/remote/admin/requests';
afterEach(() => {
  vi.doUnmock('./store.js');
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function setup(main = false) {
  const f = await fixture(false);
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  const target = crypto.randomUUID();
  const log: string[] = [];
  const state: {
    request: AdminRequest | null;
    seen: unknown;
    publish: () => Promise<unknown>;
    clear: () => Promise<unknown>;
  } = {
    request: null,
    seen: null,
    publish: async () => ({ ok: true }),
    clear: async () => ({ ok: true }),
  };
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, opts) => {
    if (url === '/config.json') return Response.json({ gateway: f.pins.gatewayOrigin });
    expect(url).toBe(path);
    const raw = String(opts?.body);
    const headers = new Headers(opts?.headers);
    const parts = requestParts('POST', path, await hashBody(raw), {
      deviceId: headers.get('x-luxy-device')!,
      timestamp: Number(headers.get('x-luxy-timestamp')),
      nonce: headers.get('x-luxy-nonce')!,
    });
    expect(headers.get('x-luxy-device')).toBe(f.pair.deviceId);
    expect(
      verify(
        fromBase64Url(f.pins.peerKey),
        'luxy.auth.challenge.v1',
        parts,
        fromBase64Url(headers.get('x-luxy-signature')!),
      ),
    ).toBe(true);
    const body = JSON.parse(raw);
    expect(body.peerDeviceId).toBe(f.pins.hostId);
    log.push(raw);
    if (body.op === 'publish') {
      const signed = verifyAdminRequest(body.request, f.pins);
      if (!signed || (state.request && state.request.signature !== signed.signature))
        return new Response(null, { status: 409 });
      state.request = signed;
      return Response.json(await state.publish());
    }
    if (body.op === 'read')
      return Response.json({
        packet: state.request ? { request: state.request, seen: state.seen } : null,
      });
    if (body.op === 'clear') {
      if (state.request && body.id !== state.request.id) return new Response(null, { status: 409 });
      const ack = await state.clear();
      if ((ack as { ok: boolean }).ok) state.request = null;
      return Response.json(ack);
    }
    throw new Error('Se ha intentado una operación distinta del aviso');
  });
  vi.stubGlobal('fetch', fetch);
  const bind = () =>
    bindAdminRequest(
      <T extends HTMLElement>(id: string) => f.element(id) as unknown as T,
      f.pins.gatewayOrigin,
      f.identity,
      () => f.pair,
    );
  let forget: () => void = () => {};
  if (main) await openViewer(f, fetch);
  else forget = bind();
  f.element('notice-target').value = target;
  f.element('notice-action').value = 'cut';
  return {
    ...f,
    target,
    state,
    log,
    values,
    forget,
    bind,
    publish: () => f.element('notice-publish').onclick(),
    read: () => f.element('notice-read').onclick(),
    cancel: () => f.element('notice-cancel').onclick(),
    note: () => f.element('notice-status').textContent,
  };
}

describe('peticiones de reto administrativas en el visor', () => {
  it('el visor publica sólo el aviso del objetivo y distingue la escritura de un acuse auténtico del host', async () => {
    const f = await setup(true);
    expect(f.log).toEqual([]);
    f.element('notice-action').value = 'revoke';
    await f.publish();
    expect(f.state.request).toMatchObject({
      purpose: 'ask_admin_challenge',
      targetId: f.target,
      action: 'revoke',
      hostId: f.pins.hostId,
      adminId: f.pins.peerId,
      gatewayOrigin: f.pins.gatewayOrigin,
    });
    expect(f.state.request).not.toHaveProperty('sessionId');
    expect(f.note()).toContain('pendiente de recogida');
    await f.read();
    expect(f.note()).toContain('pendiente de recogida');
    f.state.seen = signAdminRequestSeen(f.state.request!, f.pins, f.host.privateKey);
    await f.read();
    expect(f.note()).toContain('El host firmó la recepción');
    expect(f.note()).toContain(f.target);
    expect(f.note()).toContain('sigue sin autorizar');
    await f.cancel();
    expect(f.note()).toContain('retirada del buzón');
    expect(f.state.request).toBeNull();
    expect(f.log.map((raw) => JSON.parse(raw).op)).toEqual(['publish', 'read', 'read', 'clear']);
    expect(f.create).not.toHaveBeenCalled();
    expect(f.get).not.toHaveBeenCalled();
  });

  it('tras perder la respuesta reenvía el mismo documento firmado y conserva sólo su referencia en la pestaña', async () => {
    const f = await setup();
    f.state.publish = async () => {
      throw Error('respuesta perdida');
    };
    await f.publish();
    expect(f.note()).toContain('No se pudo confirmar');
    const original = f.state.request!;
    expect([...f.values.values()].map((raw) => JSON.parse(raw))).toEqual([
      {
        id: original.id,
        signature: original.signature,
        expiresAt: original.expiresAt,
      },
    ]);
    f.state.publish = async () => ({ ok: true });
    await f.publish();
    expect(f.log[1]).toBe(f.log[0]);
    expect(f.note()).toContain('pendiente de recogida');
    const old = original.id;
    f.state.clear = async () => ({ ok: false });
    await f.cancel();
    expect(f.note()).toContain('No se pudo confirmar');
    expect(f.values.size).toBe(1);
    f.state.clear = async () => ({ ok: true });
    await f.cancel();
    expect(JSON.parse(f.log.at(-1)!)).toEqual({
      peerDeviceId: f.pins.hostId,
      op: 'clear',
      id: old,
    });
    expect(f.values.size).toBe(0);
    f.forget();
  });

  it('recupera la referencia y rechaza otra petición o un acuse sustituido antes de reconocer la correcta', async () => {
    const f = await setup();
    await f.publish();
    const original = f.state.request!;
    f.bind();
    const other = await createAdminRequest(
      f.pins,
      crypto.randomUUID(),
      'revoke',
      f.identity.privateKey,
    );
    f.state.request = other;
    f.state.seen = signAdminRequestSeen(other, f.pins, f.host.privateKey);
    await f.read();
    expect(f.note()).toContain('otra petición');
    f.state.request = original;
    await f.read();
    expect(f.note()).toContain('No se pudo confirmar');
    const real = signAdminRequestSeen(original, f.pins, f.host.privateKey);
    f.state.seen = { ...real, signature: 'A'.repeat(86) };
    await f.read();
    expect(f.note()).toContain('No se pudo confirmar');
    f.state.seen = real;
    await f.read();
    expect(f.note()).toContain('El host firmó la recepción de la petición de corte');
    expect(f.element('notice-target').value).toBe(original.targetId);
    await f.cancel();
    f.forget();
  });

  it('un acuse verificable de otra petición nunca sustituye la referencia ni el ID a retirar', async () => {
    const f = await setup();
    await f.publish();
    const original = f.state.request!;
    const other = await createAdminRequest(f.pins, f.target, 'cut', f.identity.privateKey);
    f.state.request = other;
    f.state.seen = signAdminRequestSeen(other, f.pins, f.host.privateKey);
    await f.read();
    expect(f.note()).toContain('otra petición');
    await f.cancel();
    expect(JSON.parse(f.log.at(-1)!).id).toBe(original.id);
    expect(f.values.size).toBe(1);
    expect(f.state.request.id).toBe(other.id);
    f.forget();
  });

  it.each(['id', 'signature', 'expiresAt'] as const)(
    'una referencia local con %s distinto no acredita otra recepción',
    async (field) => {
      const f = await setup();
      await f.publish();
      const saved = [...f.values.entries()][0]!;
      const ref = JSON.parse(saved[1]);
      if (field === 'id') ref.id = crypto.randomUUID();
      if (field === 'signature') ref.signature = 'A'.repeat(86);
      if (field === 'expiresAt') ref.expiresAt--;
      f.values.set(saved[0], JSON.stringify(ref));
      const clear = f.bind();
      f.state.seen = signAdminRequestSeen(f.state.request!, f.pins, f.host.privateKey);
      await f.read();
      expect(f.note()).not.toContain('El host firmó la recepción');
      expect(f.note()).toContain(field === 'id' ? 'otra petición' : 'No se pudo confirmar');
      clear();
      f.forget();
    },
  );

  it('un buzón vacío o una lectura tardía no acreditan recepción', async () => {
    const f = await setup();
    await f.publish();
    f.state.request = null;
    await f.read();
    expect(f.note()).toContain('no devuelve tu petición');
    expect(f.element('notice-publish').hidden).toBe(false);
    const read = f.read();
    f.forget();
    await read;
    expect(f.values.size).toBe(0);
    expect(f.note()).toBe('');
    expect(f.log).toHaveLength(2);
  });

  it.each(['host', 'self', 'malformed', 'origin'] as const)(
    'no envía un aviso al objetivo o desde el origen %s',
    async (bad) => {
      const f = await setup();
      if (bad === 'host') f.element('notice-target').value = f.pins.hostId;
      if (bad === 'self') f.element('notice-target').value = f.pins.peerId;
      if (bad === 'malformed') f.element('notice-target').value = 'otro equipo';
      if (bad === 'origin') vi.stubGlobal('location', new URL('http://localhost:47832'));
      await f.publish();
      expect(f.log).toEqual([]);
      expect(f.values.size).toBe(0);
      f.forget();
    },
  );

  it.each(['wall', 'monotonic'] as const)(
    'caduca al límite exacto según el reloj %s aún con temporizador dormido',
    async (clock) => {
      const time = vi.spyOn(performance, 'now').mockReturnValue(0);
      const f = await setup();
      await f.publish();
      const request = f.state.request!;
      if (clock === 'wall') vi.spyOn(Date, 'now').mockReturnValue(request.expiresAt);
      else time.mockReturnValue(120000);
      await f.read();
      expect(f.log).toHaveLength(1);
      expect(f.values.size).toBe(0);
      expect(f.note()).toContain('ha caducado');
      f.forget();
    },
  );
});
