import { afterEach, expect, it, vi } from 'vitest';
import {
  RemoteAccessVerifier,
  signSdp,
  toBase64Url,
  type RemoteAccessAuthority,
} from '@luxy/remote-crypto';
import {
  signalingMessage,
  type RemoteAccessChallenge,
  type RemoteAccessFactor,
  type SignalingListener,
  type SignalingMessage,
} from '@luxy/remote-protocol';
import { bindAccessPrompt } from './access-prompt.js';
import { fixture, openViewer } from './enrollment-test-fixture.js';
import { ViewerSession } from './session.js';
import { forgetPairing, setRememberedFactor } from './store.js';
import { inMemoryIdb } from './viewer-store-fixture.js';

const wire = vi.hoisted(() => ({
  request: vi.fn<(m: SignalingMessage) => Promise<void>>(),
  publish: vi.fn<(m: SignalingMessage) => Promise<void>>(),
  listener: null as SignalingListener | null,
}));
vi.mock('@luxy/remote-protocol', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  GatewaySignalingTransport: class {
    sendRequest = wire.request;
    async open() {
      return {
        send: wire.publish,
        close: async () => {},
        subscribe: (cb: SignalingListener) => {
          wire.listener = cb;
        },
      };
    }
  },
}));
let session: ViewerSession | undefined;
afterEach(() => {
  session?.close('Prueba terminada');
  session = undefined;
  wire.listener = null;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock('./store.js');
});

async function setup(
  f: Awaited<ReturnType<typeof fixture>>,
  enroll = false,
  // undefined = sin recordar; un factor = recordado con Hello; null = recordado por sólo-clave.
  remembered?: RemoteAccessFactor | null,
  hostFactor = remembered,
  // alta sólo-clave: el host emite un reto connect sin factor en un intento de alta.
  deviceEnroll = false,
) {
  wire.publish.mockResolvedValue(undefined);
  wire.request.mockResolvedValue(undefined);
  const panel = bindAccessPrompt(
    <T extends HTMLElement>(id: string) => f.element(id) as unknown as T,
  );
  const enrolled = vi.fn(),
    ended = vi.fn(() => panel.reset());
  const challenge = vi.fn((c: RemoteAccessChallenge) =>
    panel.show(
      c,
      f.pair.name,
      (response) => active.submitAccess(c, response),
      (reason) => active.close(reason),
    ),
  );
  const active = new ViewerSession(
    f.pair,
    f.identity,
    f.pins.gatewayOrigin,
    true,
    {
      status: vi.fn(),
      media: vi.fn(),
      monitors: vi.fn(),
      accessChallenge: challenge,
      ended,
      enrolled,
    },
    undefined,
    'auto',
    'off',
    remembered !== undefined ? { mode: 'remembered', factor: remembered } : { mode: enroll ? 'enroll' : 'attended' },
  );
  session = active;
  await active.start();
  const scope: RemoteAccessAuthority['scope'] = {
    sessionId: active.sid,
    hostId: f.pair.hostId,
    peerId: f.pair.deviceId,
    hostKey: f.pair.hostKey,
    peerKey: f.identity.publicKey,
    gatewayOrigin: f.pins.gatewayOrigin,
    requested: ['view', 'control'],
    ceiling: ['view'],
    mode: remembered !== undefined || deviceEnroll ? 'connect' : 'enroll',
  };
  const host = new RemoteAccessVerifier(() => ({ scope, factor: deviceEnroll ? null : hostFactor ?? null }));
  const c = host.issue(f.host.privateKey);
  function deliver(
    kind: SignalingMessage['kind'],
    message: unknown,
    from = f.pair.hostId,
    sid: string = active.sid,
  ) {
    wire.listener?.(signalingMessage(kind, sid, from, message));
  }
  return { c, host, active, ended, enrolled, challenge, deliver };
}

it('el alta expresa y la reconexión exigen un gesto y una aserción UV nueva ligada al par y al intento', async () => {
  const f = await fixture(false);
  const reg = await setup(f, true);
  expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({
    mode: 'attended',
    rememberable: true,
  });
  reg.deliver('session.challenge', reg.c);
  await vi.waitFor(() => expect(reg.challenge).toHaveBeenCalledOnce());
  expect(f.create).not.toHaveBeenCalled();
  expect(f.get).not.toHaveBeenCalled();
  await f.element('access-verify').onclick();
  expect(f.create.mock.calls[0]?.[0].publicKey).toMatchObject({
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
  });
  expect(f.get).not.toHaveBeenCalled();
  await f.element('access-verify').onclick();
  expect(f.get.mock.calls[0]?.[0].publicKey?.userVerification).toBe('required');
  const sent = wire.publish.mock.calls.find(([m]) => m.kind === 'session.proof')?.[0];
  const checked = await reg.host.check(sent?.payload);
  expect(checked?.consume()).toBe(true);
  if (!checked?.factor) throw new Error('El alta con Hello debía fijar un factor.');
  expect(reg.enrolled).not.toHaveBeenCalled();
  reg.deliver('session.accept', { granted: ['view'] });
  await Promise.resolve();
  const sdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('AB').join(':') + '\r\n';
  vi.stubGlobal(
    'RTCPeerConnection',
    class {
      localDescription: unknown;
      close() {}
      async createAnswer() {
        return { type: 'answer', sdp };
      }
      async setLocalDescription(v: unknown) {
        this.localDescription = v;
      }
      async setRemoteDescription() {}
    },
  );
  reg.deliver('sdp.offer', signSdp(f.host.privateKey, 'offer', reg.active.sid, sdp));
  await vi.waitFor(() => expect(reg.enrolled).toHaveBeenCalledWith(checked.factor));
  reg.active.close('Fin de alta');
  wire.publish.mockClear();
  const next = await setup(f, false, checked.factor);
  expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({ mode: 'unattended' });
  expect(next.c.challenge).not.toBe(reg.c.challenge);
  next.deliver('session.challenge', next.c);
  await vi.waitFor(() => expect(next.challenge).toHaveBeenCalledOnce());
  expect(f.get).toHaveBeenCalledTimes(1);
  await f.element('access-verify').onclick();
  expect(f.create).toHaveBeenCalledTimes(1);
  expect(f.get).toHaveBeenCalledTimes(2);
  const proof = wire.publish.mock.calls.find(([m]) => m.kind === 'session.proof')?.[0];
  expect((await next.host.check(proof?.payload))?.consume()).toBe(true);
  expect(next.enrolled).not.toHaveBeenCalled();
});

it('reconecta por sólo-clave: reto sin factor, respuesta sin Hello que el host valida', async () => {
  const f = await fixture(false);
  const v = await setup(f, false, null);
  expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({ mode: 'unattended' });
  v.deliver('session.challenge', v.c);
  await vi.waitFor(() => expect(v.challenge).toHaveBeenCalledOnce());
  // El visor guarda el reto ya verificado; es ése el que se responde, no el emitido.
  const checked = v.challenge.mock.calls[0]?.[0];
  if (!checked) throw new Error('No llegó el reto al visor.');
  expect(checked.factor).toBeNull();
  // El par responde con la firma de su clave emparejada, sin tocar Windows Hello.
  await v.active.submitAccess(checked, {});
  expect(f.get).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
  const proof = wire.publish.mock.calls.find(([m]) => m.kind === 'session.proof')?.[0];
  expect(proof?.payload).not.toHaveProperty('assertion');
  const verified = await v.host.check(proof?.payload);
  expect(verified?.factor).toBeNull();
  expect(verified?.consume()).toBe(true);
  expect(v.enrolled).not.toHaveBeenCalled();
});

it('el alta sólo-clave recuerda la clave del par sin Hello y avisa para guardar el marcador', async () => {
  const f = await fixture(false);
  const reg = await setup(f, true, undefined, undefined, true);
  expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({ mode: 'attended', rememberable: true });
  reg.deliver('session.challenge', reg.c);
  await vi.waitFor(() => expect(reg.challenge).toHaveBeenCalledOnce());
  const checked = reg.challenge.mock.calls[0]?.[0];
  if (!checked) throw new Error('No llegó el reto al visor.');
  expect(checked.mode).toBe('connect');
  expect(checked.factor).toBeNull();
  // El visor responde con la firma del par, sin tocar Windows Hello.
  await reg.active.submitAccess(checked, {});
  expect(f.get).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
  const proof = wire.publish.mock.calls.find(([m]) => m.kind === 'session.proof')?.[0];
  expect(proof?.payload).not.toHaveProperty('assertion');
  const verified = await reg.host.check(proof?.payload);
  expect(verified?.factor).toBeNull();
  expect(verified?.consume()).toBe(true);
  expect(reg.enrolled).not.toHaveBeenCalled();
  reg.deliver('session.accept', { granted: ['view'] });
  await Promise.resolve();
  const sdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('AB').join(':') + '\r\n';
  vi.stubGlobal('RTCPeerConnection', class {
    localDescription: unknown;
    close() {}
    async createAnswer() { return { type: 'answer', sdp }; }
    async setLocalDescription(v: unknown) { this.localDescription = v; }
    async setRemoteDescription() {}
  });
  reg.deliver('sdp.offer', signSdp(f.host.privateKey, 'offer', reg.active.sid, sdp));
  // Sin factor: el visor avisa con null para guardar sólo el marcador (rememberDeviceKey).
  await vi.waitFor(() => expect(reg.enrolled).toHaveBeenCalledWith(null));
});

it('ignora otro emisor o intento y rechaza el alta no solicitada antes del autenticador', async () => {
  const f = await fixture(false),
    v = await setup(f);
  expect(wire.request.mock.lastCall?.[0].payload).not.toHaveProperty('rememberable');
  v.deliver('session.challenge', v.c, crypto.randomUUID());
  v.deliver('session.challenge', v.c, f.pair.hostId, crypto.randomUUID());
  expect(v.challenge).not.toHaveBeenCalled();
  expect(v.ended).not.toHaveBeenCalled();
  v.deliver('session.challenge', v.c);
  await vi.waitFor(() => expect(v.ended).toHaveBeenCalledOnce());
  expect(v.challenge).not.toHaveBeenCalled();
  expect(f.get).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
});

it.each(['firma', 'cancelación', 'aceptación anticipada'])(
  'no guarda ni crea una conexión tras %s',
  async (which) => {
    const f = await fixture(false),
      v = await setup(f, true);
    v.deliver(
      'session.challenge',
      which === 'firma' ? { ...v.c, challenge: v.c.createChallenge } : v.c,
    );
    if (which !== 'firma') {
      await vi.waitFor(() => expect(v.challenge).toHaveBeenCalledOnce());
      if (which === 'cancelación') await f.element('access-cancel').onclick();
      else v.deliver('session.accept', { granted: ['view'] });
    }
    await vi.waitFor(() => expect(v.ended).toHaveBeenCalledOnce());
    expect(v.enrolled).not.toHaveBeenCalled();
    expect(f.create).not.toHaveBeenCalled();
    expect(wire.publish.mock.calls.some(([m]) => m.kind === 'session.proof')).toBe(false);
  },
);

it.each(['sin reto', 'otro factor', 'otro origen'])(
  'ata la reconexión al PIN guardado y al visor local: %s',
  async (reason) => {
    const f = await fixture(false);
    const saved = {
      credentialId: toBase64Url(new Uint8Array(f.rawId)),
      spki: toBase64Url(new Uint8Array(f.registration.response.getPublicKey())),
    };
    if (reason === 'otro origen') {
      vi.stubGlobal('location', new URL('http://localhost:47832'));
      await expect(setup(f, false, saved)).rejects.toThrow('visor integrado');
      expect(wire.request).not.toHaveBeenCalled();
    } else {
      const hostFactor = reason === 'otro factor' ? { ...saved, credentialId: 'AQID' } : saved;
      const v = await setup(f, false, saved, hostFactor);
      if (reason === 'otro factor') v.deliver('session.challenge', v.c);
      else v.deliver('session.accept', { granted: ['view'] });
      await vi.waitFor(() => expect(v.ended).toHaveBeenCalledOnce());
      expect(v.challenge).not.toHaveBeenCalled();
    }
    expect(f.create).not.toHaveBeenCalled();
    expect(f.get).not.toHaveBeenCalled();
  },
);

it('permite al anfitrión aceptar sólo esta vez en una solicitud de alta', async () => {
  const f = await fixture(false),
    v = await setup(f, true);
  v.deliver('session.accept', { granted: ['view'] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(v.ended).not.toHaveBeenCalled();
  expect(v.enrolled).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
});

async function openAccessViewer(f: Awaited<ReturnType<typeof fixture>>, saved = false) {
  wire.request.mockResolvedValue(undefined);
  wire.publish.mockResolvedValue(undefined);
  await openViewer(f, async () => Response.json({ gateway: f.pins.gatewayOrigin }),
    saved ? 'Equipo recordado' : 'Equipo emparejado');
}

function savedInViewer(f: Awaited<ReturnType<typeof fixture>>) {
  const factor = {
    credentialId: toBase64Url(new Uint8Array(f.rawId)),
    spki: toBase64Url(new Uint8Array(f.registration.response.getPublicKey())),
  };
  const remembered = { factor, hostId: f.pair.hostId, deviceId: f.pair.deviceId,
    hostKey: f.pair.hostKey, peerKey: f.identity.publicKey, gateway: f.pins.gatewayOrigin, origin: location.origin };
  Object.assign(f.pair, { remembered });
  vi.stubGlobal('indexedDB', inMemoryIdb({
    ['identity:' + f.pins.gatewayOrigin]: f.identity,
    ['pair:' + f.pins.gatewayOrigin]: f.pair,
  }));
  return remembered;
}

it('el primario sin alta queda visible e inactivo y los dos botones de solicitud conservan el par', async () => {
  const f = await fixture(false);
  await openAccessViewer(f);
  const primary = f.element('connect-remembered');
  expect(primary.hidden).toBe(false);
  expect(primary.disabled).toBe(true);
  await primary.onclick();
  expect(wire.request).not.toHaveBeenCalled();

  await f.element('connect-remember').onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledOnce());
  expect(wire.request.mock.lastCall?.[0]).toMatchObject({ from: f.pair.deviceId, payload: {
    deviceId: f.pair.deviceId, mode: 'attended', rememberable: true,
  } });
  await f.element('disconnect').onclick();

  await f.element('connect').onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledTimes(2));
  const assistance = wire.request.mock.lastCall![0];
  expect(assistance).toMatchObject({ from: f.pair.deviceId, payload: { deviceId: f.pair.deviceId, mode: 'attended' } });
  expect(assistance.payload).not.toHaveProperty('rememberable');
  await f.element('disconnect').onclick();
});

it.each(['retirada', 'rechazo', 'caducidad'])('no cambia de modo tras %s y sólo solicita asistencia mediante su propio botón', async (failure) => {
  const f = await fixture(false);
  const saved = savedInViewer(f);
  await openAccessViewer(f, true);
  const primary = f.element('connect-remembered');
  expect(primary.disabled).toBe(false);
  expect(f.element('connect-remember').hidden).toBe(true);
  const first = primary.onclick();
  expect(primary.disabled).toBe(true);
  await Promise.all([first, primary.onclick()]);
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledOnce());
  const remembered = wire.request.mock.lastCall![0];
  expect(remembered).toMatchObject({ from: f.pair.deviceId, payload: { deviceId: f.pair.deviceId, mode: 'unattended' } });
  expect(remembered.payload).not.toHaveProperty('rememberable');

  if (failure !== 'caducidad') {
    wire.listener?.(signalingMessage('session.deny', remembered.sessionId, f.pair.hostId, {
      reason: failure === 'retirada' ? 'unattended_disabled' : 'user_rejected' }));
  } else {
    const verifier = new RemoteAccessVerifier(() => ({
      scope: { sessionId: remembered.sessionId, hostId: f.pair.hostId, peerId: f.pair.deviceId,
        hostKey: f.pair.hostKey, peerKey: f.identity.publicKey, gatewayOrigin: f.pins.gatewayOrigin,
        mode: 'connect', requested: ['view'], ceiling: ['view'] },
      factor: saved.factor,
    }), () => Date.now() - 61_000);
    const challenge = verifier.issue(f.host.privateKey);
    wire.listener?.(signalingMessage('session.challenge', remembered.sessionId, f.pair.hostId, challenge));
  }
  await vi.waitFor(() => expect(f.element('status').textContent).toContain(
    failure === 'retirada' ? 'pulsa antes «Olvidar acceso recordado en este visor»' : 'Puedes solicitar asistencia puntual.'));
  expect(f.create).not.toHaveBeenCalled();
  expect(f.get).not.toHaveBeenCalled();
  expect(wire.request).toHaveBeenCalledOnce();

  await f.element('connect').onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledTimes(2));
  const assistance = wire.request.mock.lastCall![0];
  expect(assistance).toMatchObject({ from: f.pair.deviceId, payload: { deviceId: f.pair.deviceId, mode: 'attended' } });
  expect(assistance.sessionId).not.toBe(remembered.sessionId);
  expect(assistance.payload).not.toHaveProperty('rememberable');
  await f.element('disconnect').onclick();
});

it.each(['origen', 'identidad del almacén'])('mantiene inactivo el primario si cambia el %s del factor', async (which) => {
  const f = await fixture(false);
  const saved = savedInViewer(f);
  if (which === 'origen') vi.stubGlobal('location', new URL('http://127.0.0.1:47831'));
  else saved.peerKey = toBase64Url(new Uint8Array(65));
  await openAccessViewer(f);
  const primary = f.element('connect-remembered');
  expect(primary.hidden).toBe(false);
  expect(primary.disabled).toBe(true);
  await primary.onclick();
  expect(wire.request).not.toHaveBeenCalled();

  await f.element('connect').onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledOnce());
  expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({ deviceId: f.pair.deviceId, mode: 'attended' });
  await f.element('disconnect').onclick();
});

it.each(['factor olvidado', 'factor sustituido', 'par olvidado'])('una pestaña con %s en el almacén no abre una sesión a partir de su copia anterior', async (change) => {
  const f = await fixture(false);
  const saved = savedInViewer(f);
  await openAccessViewer(f, true);
  const gateway = f.pins.gatewayOrigin;
  if (change === 'par olvidado') await forgetPairing(gateway);
  else expect(await setRememberedFactor(f.pair, gateway, location.origin, f.identity.publicKey,
    change === 'factor olvidado' ? null : { ...saved.factor, credentialId: 'YWJj' })).toBeDefined();

  const primary = f.element('connect-remembered');
  expect(primary.disabled).toBe(false);
  await primary.onclick();
  expect(primary.hidden).toBe(false);
  expect(primary.disabled).toBe(true);
  expect(f.element('status').textContent).toContain('ya no coincide');
  expect(wire.request).not.toHaveBeenCalled();
  expect(f.get).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
});

it('al ocultar la página cancela la lectura pendiente y al volver requiere otro clic', async () => {
  const f = await fixture(false);
  savedInViewer(f);
  await openAccessViewer(f, true);
  const primary = f.element('connect-remembered');
  const pending = primary.onclick();
  expect(primary.disabled).toBe(true);
  const callbacks = vi.mocked(window.addEventListener).mock.calls.filter(([event]) => event === 'pagehide');
  expect(callbacks.length).toBeGreaterThan(0);
  for (const [, hide] of callbacks) {
    if (typeof hide === 'function') hide.call(window, new Event('pagehide'));
  }
  await pending;
  expect(primary.disabled).toBe(false);
  expect(wire.request).not.toHaveBeenCalled();

  await primary.onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledOnce());
  expect(wire.request.mock.lastCall?.[0].payload).toMatchObject({ deviceId: f.pair.deviceId, mode: 'unattended' });
  await f.element('disconnect').onclick();
});

it('reconecta de un clic por sólo-clave sin abrir el panel de Hello', async () => {
  const f = await fixture(false);
  const remembered = { factor: null, hostId: f.pair.hostId, deviceId: f.pair.deviceId,
    hostKey: f.pair.hostKey, peerKey: f.identity.publicKey, gateway: f.pins.gatewayOrigin, origin: location.origin };
  Object.assign(f.pair, { remembered });
  vi.stubGlobal('indexedDB', inMemoryIdb({
    ['identity:' + f.pins.gatewayOrigin]: f.identity,
    ['pair:' + f.pins.gatewayOrigin]: f.pair,
  }));
  await openAccessViewer(f, true);
  const primary = f.element('connect-remembered');
  expect(primary.disabled).toBe(false);
  expect(f.element('connect-remember').hidden).toBe(true);
  await primary.onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledOnce());
  const request = wire.request.mock.lastCall?.[0];
  if (!request) throw new Error('No se envió la solicitud recordada.');
  const payload = request.payload as { requested: ('view' | 'control' | 'audio')[]; mode: string };
  expect(payload).toMatchObject({ deviceId: f.pair.deviceId, mode: 'unattended' });
  // El host emite un reto connect SIN factor; el visor responde solo, sin panel ni Hello.
  const verifier = new RemoteAccessVerifier(() => ({
    scope: { sessionId: request.sessionId, hostId: f.pair.hostId, peerId: f.pair.deviceId,
      hostKey: f.pair.hostKey, peerKey: f.identity.publicKey, gatewayOrigin: f.pins.gatewayOrigin,
      mode: 'connect', requested: payload.requested, ceiling: ['view'] },
    factor: null,
  }));
  wire.listener?.(signalingMessage('session.challenge', request.sessionId, f.pair.hostId, verifier.issue(f.host.privateKey)));
  const proof = await vi.waitFor(() => {
    const sent = wire.publish.mock.calls.find(([m]) => m.kind === 'session.proof')?.[0];
    if (!sent) throw new Error('todavía sin proof');
    return sent;
  });
  expect(proof.payload).not.toHaveProperty('assertion');
  expect(f.get).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
  expect((await verifier.check(proof.payload))?.factor).toBeNull();
  await f.element('disconnect').onclick();
});
