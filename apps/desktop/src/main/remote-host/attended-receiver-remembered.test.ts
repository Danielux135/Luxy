// Integra el menú del anfitrión, el almacén de permisos, la verificación del visor y la sesión de control.
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign as signAssertion } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  REMOTE_ACCESS_CONTROLLER_ORIGIN, REMOTE_ACCESS_PROOF_CONTEXT, fingerprint, generateIdentity,
  remoteAccessProofParts, sign, signSdp, toBase64Url,
} from '@luxy/remote-crypto';
import {
  InMemorySignaling, nextEnvelope, remoteAccessChallengeSchema, signalingMessage,
  type SignalingListener, type SignalingMessage,
} from '@luxy/remote-protocol';
import type * as RemoteProtocol from '@luxy/remote-protocol';
import { RemoteIdentityStore, remoteIdentityPath } from '../remote-identity.js';
import { AttendedReceiver } from './attended-receiver.js';
import { fileConsentVisible } from './file-consent.js';
import { SessionHostSlot } from './session-host.js';

const mock = vi.hoisted(() => ({
  dialog: vi.fn(), directory: vi.fn(), access: vi.fn(), list: vi.fn(), open: vi.fn(), text: vi.fn(),
  self: '11111111-1111-4111-8111-111111111111',
  storage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value).reverse(),
    decryptString: (bytes: Buffer) => Buffer.from(bytes).reverse().toString(),
  },
}));
vi.mock('electron', () => ({ app: { getPath: () => tmpdir() }, safeStorage: mock.storage,
  dialog: { showMessageBox: mock.dialog }, Menu: {}, clipboard: {} }));
vi.mock('../remote-client.js', () => ({ RemoteClient: class {
  currentHostDeviceId = () => mock.self;
  adoptHostDeviceId() {}
  listDevices = mock.directory;
  setAccess = mock.access;
} }));
vi.mock('@luxy/remote-protocol', async original => ({
  ...(await original<typeof RemoteProtocol>()),
  GatewaySignalingTransport: class {
    listenRequests = mock.list;
    open = mock.open;
  },
}));
vi.mock('./session-indicator.js', () => ({ SessionIndicator: class {
  menuItems() { return []; }
  show() {} update() {} hide() {}
} }));
vi.mock('./input-backend-koffi.js', () => ({
  createKoffiInputBackend: async () => ({ ok: true, hostElevated: false, backend: { typeText: mock.text } }),
}));

const origin = 'https://gateway.invalid';
const permissions = ['view', 'control'] as const;
function peer(name: string) {
  const identity = generateIdentity();
  const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const factor = { credentialId: randomBytes(24).toString('base64url'),
    spki: key.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url') };
  const device = { name, id: randomUUID(), publicKey: toBase64Url(identity.publicKey), kind: 'desktop' as const,
    pairedAt: new Date().toISOString(), fingerprint: fingerprint(identity.publicKey), lastSeenAt: null,
    permissions: [...permissions], unattended: false, requireBiometrics: false, revokedAt: null };
  // Autenticador de ensayo independiente de la identidad del visor. Sólo firma retos en memoria.
  function proof(payload: unknown) {
    const challenge = remoteAccessChallengeSchema.parse(payload);
    const hash = (value: string | Buffer) => createHash('sha256').update(value).digest();
    const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', origin: REMOTE_ACCESS_CONTROLLER_ORIGIN,
      challenge: challenge.challenge }));
    const auth = Buffer.concat([hash('localhost'), Buffer.from([5, 0, 0, 0, 0])]);
    const body = { version: 1 as const, sessionId: challenge.sessionId, challenge: challenge.challenge, ...factor,
      assertion: { credentialId: factor.credentialId, authenticatorData: auth.toString('base64url'),
        clientDataJSON: client.toString('base64url'), signature: signAssertion('sha256',
          Buffer.concat([auth, hash(client)]), key.privateKey).toString('base64url') } };
    return { ...body, pairSignature: toBase64Url(sign(identity.privateKey, REMOTE_ACCESS_PROOF_CONTEXT,
      remoteAccessProofParts(challenge, body))) };
  }
  return { identity, factor, device, proof };
}

type MenuItem = { label?: string; submenu?: MenuItem[]; click?: () => void };
function choose(receiver: AttendedReceiver, menu: string, name: string) {
  const items = receiver.menuItems() as MenuItem[];
  const child = items.find(row => row.label === menu)?.submenu?.find(row => row.label?.startsWith(name));
  if (!child?.click) throw new Error('Falta la opción de ' + name + ' en ' + menu);
  child.click();
}

// SessionHostSlot admite una única sesión. Las dos filas ejercitan estados iniciales independientes.
it.each(['A', 'B'] as const)('retirar el permiso recordado de A desde su menú con %s como único visor activo', async active => {
  vi.resetAllMocks();
  const root = await mkdtemp(join(tmpdir(), 'luxy-remembered-menu-'));
  const a = peer('Equipo A'), b = peer('Equipo B');
  const viewer = active === 'A' ? a : b;
  const store = new RemoteIdentityStore(remoteIdentityPath(root, origin), mock.storage);
  const slot = new SessionHostSlot(), network = new InMemorySignaling();
  const display = { id: '1', label: '', sourceId: 'test', primary: true, rotation: 0,
    scaleFactor: 1, bounds: { x: 0, y: 0, width: 10, height: 10 }, physical: { x: 0, y: 0, width: 10, height: 10 } };
  const capture = { refreshDisplays: async () => [display], resolveSource: () => display,
    bindCaptureSession: vi.fn(), ensureWindow: async () => {}, send: vi.fn(), dispose: vi.fn(async () => {}) };
  const receiver = new AttendedReceiver(root, () => ({ gatewayUrl: origin, machineName: 'ensayo' }),
    slot, capture, vi.fn(), undefined, undefined, undefined, undefined, undefined, undefined, () => true);
  const sid = randomUUID();
  const channel = await network.open(sid, viewer.device.id);
  const sdp = 'v=0\r\na=fingerprint:sha-256 AA:BB:CC\r\n';
  function answerAs(controller: ReturnType<typeof peer>, transport: typeof channel) {
    const received = vi.fn((msg: SignalingMessage) => {
      if (msg.kind === 'session.challenge') void transport.send(signalingMessage('session.proof', msg.sessionId,
        controller.device.id, controller.proof(msg.payload)));
      if (msg.kind === 'sdp.offer') void transport.send(signalingMessage('sdp.answer', msg.sessionId, controller.device.id,
        signSdp(controller.identity.privateKey, 'answer', msg.sessionId, sdp)));
    });
    transport.subscribe(received);
    return received;
  }
  answerAs(viewer, channel);
  const channels = [channel];
  mock.open.mockImplementation((sessionId: string, self: string) => network.open(sessionId, self));
  mock.list.mockResolvedValue({ close: vi.fn(async () => {}) });
  const request = (receive: SignalingListener, deviceId: string, sessionId: string, mode = 'unattended') => receive(
    signalingMessage('session.request', sessionId, deviceId, { type: 'session.request', deviceId, mode, requested: permissions }));
  const counter = { seq: 0 };
  const type = () => slot.handleCaptureMessage({ type: 'control', channel: 'control',
    raw: JSON.stringify({ ...nextEnvelope(sid, counter), msg: { type: 'key.text', text: 'X' } }) });
  let confirm!: (value: { response: number }) => void;
  let ack!: () => void;
  const awaitingAck = new Promise<void>(resolve => { ack = resolve; });
  try {
    store.load();
    store.rememberHost(origin, mock.self);
    for (const p of [a, b]) { store.addDevice(p.device); store.rememberAccess(p.device.id, p.factor, permissions); }
    const bGrant = store.rememberedAccess(b.device.id);
    mock.directory.mockResolvedValue({ self: { id: mock.self, publicKey: store.publicKeyBase64(), revoked: false },
      devices: [a, b].map(p => ({ ...p.device, unattended: true, requireBiometrics: true, revoked: false })) });
    receiver.menuItems();
    receiver.rememberedAccessChanged(viewer.device.id);
    await vi.waitFor(() => expect(mock.list).toHaveBeenCalledOnce());
    request(mock.list.mock.calls[0]![0], viewer.device.id, sid);
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'start' })));
    await slot.handleCaptureMessage({ type: 'offer', sdp });
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith({ type: 'answer', sdp }));
    await slot.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
    await type();
    expect(mock.text).toHaveBeenCalledOnce();
    expect(slot.isViewing()).toBe(true);

    mock.dialog.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
    let activeAtSync: string | null | undefined;
    mock.access.mockImplementationOnce(() => {
      activeAtSync = slot.activeIdFor(viewer.device.id);
      return awaitingAck;
    });
    choose(receiver, 'Acceso recordado', a.device.name);
    await vi.waitFor(() => expect(mock.dialog).toHaveBeenCalledWith(expect.objectContaining({
      buttons: ['Cerrar', 'Retirar permiso recordado'], defaultId: 0, cancelId: 0,
    })));
    expect(fileConsentVisible()).toBe(true);
    await type();
    expect(mock.text).toHaveBeenCalledOnce();
    confirm({ response: 1 });
    await vi.waitFor(() => expect(mock.access).toHaveBeenCalledWith(a.device.id, { unattended: false }));
    expect(activeAtSync).toBe(active === 'A' ? null : sid);
    store.load();
    expect(store.rememberedAccess(a.device.id)).toBeNull();
    expect(store.findDevice(a.device.id)).toMatchObject({ publicKey: a.device.publicKey, revokedAt: null, permissions });
    expect(store.rememberedAccess(b.device.id)).toEqual(bGrant);
    if (active === 'B') {
      await vi.waitFor(() => expect(fileConsentVisible()).toBe(false));
      expect(slot.isViewing()).toBe(true);
      await type();
      expect(mock.text).toHaveBeenCalledTimes(2);
      expect(capture.dispose).not.toHaveBeenCalled();
    } else {
      expect(slot.isViewing()).toBe(false);
      await type();
      expect(mock.text).toHaveBeenCalledOnce();
      await vi.waitFor(() => expect(capture.dispose).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(fileConsentVisible()).toBe(false));
      mock.dialog.mockResolvedValueOnce({ response: 2 });
      choose(receiver, 'Recibir solicitudes de', a.device.name);
      await vi.waitFor(() => expect(mock.list).toHaveBeenCalledTimes(2));
      const receive = mock.list.mock.calls[1]![0] as SignalingListener;
      const retryId = randomUUID(), attendedId = randomUUID();
      const retry = await network.open(retryId, a.device.id), attended = await network.open(attendedId, a.device.id);
      channels.push(retry, attended);
      const rememberedMessages = answerAs(a, retry), attendedMessages = answerAs(a, attended);
      request(receive, a.device.id, retryId);
      // El mismo buzón y par siguen disponibles para pedir consentimiento atendido.
      mock.dialog.mockResolvedValueOnce({ response: 0 });
      request(receive, a.device.id, attendedId, 'attended');
      await vi.waitFor(() => expect(attendedMessages).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.deny' })));
      expect(mock.open).not.toHaveBeenCalledWith(retryId, mock.self);
      expect(rememberedMessages).not.toHaveBeenCalled();
      expect(capture.bindCaptureSession).toHaveBeenCalledOnce();
    }
  } finally {
    confirm?.({ response: 0 });
    ack();
    await receiver.stop();
    await Promise.all(channels.map(c => c.close()));
    await rm(root, { force: true, recursive: true });
  }
});
