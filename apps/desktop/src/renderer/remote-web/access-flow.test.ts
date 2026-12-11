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
import { fixture } from './enrollment-test-fixture.js';
import { ViewerSession } from './session.js';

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
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function setup(
  f: Awaited<ReturnType<typeof fixture>>,
  enroll = false,
  remembered?: RemoteAccessFactor,
  hostFactor = remembered,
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
    remembered,
    enroll,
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
    mode: remembered ? 'connect' : 'enroll',
  };
  const host = new RemoteAccessVerifier(() => ({ scope, factor: hostFactor ?? null }));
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
  await vi.waitFor(() => expect(reg.enrolled).toHaveBeenCalledWith(checked!.factor));
  reg.active.close('Fin de alta');
  wire.publish.mockClear();
  const next = await setup(f, false, checked!.factor);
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
