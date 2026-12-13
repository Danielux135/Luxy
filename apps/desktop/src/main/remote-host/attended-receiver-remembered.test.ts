// Integra el menú del anfitrión, el almacén de permisos, la verificación del visor y la sesión de control.
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign as signAssertion } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  REMOTE_ACCESS_CONTROLLER_ORIGIN, REMOTE_ACCESS_PROOF_CONTEXT, fingerprint, generateIdentity,
  remoteAccessProofParts, sign, signSdp, toBase64Url,
} from '@luxy/remote-crypto';
import {
  InMemorySignaling, nextEnvelope, remoteAccessChallengeSchema, signalingMessage,
  type SignalingChannel, type SignalingListener, type SignalingMessage,
} from '@luxy/remote-protocol';
import type * as RemoteProtocol from '@luxy/remote-protocol';
import { RemoteIdentityStore, remoteIdentityPath } from '../remote-identity.js';
import { localDeviceLabels } from '../remote-pairing.js';
import { AttendedReceiver } from './attended-receiver.js';
import { fileConsentVisible } from './file-consent.js';
import { SessionHostSlot } from './session-host.js';

const mock = vi.hoisted(() => ({
  dialog: vi.fn(), directory: vi.fn(), access: vi.fn(), list: vi.fn(), open: vi.fn(), text: vi.fn(), control: vi.fn(), elevated: false,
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
  private hostId: string | null = null;
  currentHostDeviceId() { return this.hostId; }
  adoptHostDeviceId(id: string | null) { this.hostId = id; }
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
  createKoffiInputBackend: async () => ({ ok: true, hostElevated: mock.elevated, backend: { typeText: mock.text } }),
}));
vi.mock('./local-control-confirmation.js', () => ({ chooseLocalControl: mock.control }));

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

function startHost(root: string) {
  const slot = new SessionHostSlot(), network = new InMemorySignaling(), report = vi.fn();
  const display = { id: '1', label: '', sourceId: 'test', primary: true, rotation: 0,
    scaleFactor: 1, bounds: { x: 0, y: 0, width: 10, height: 10 }, physical: { x: 0, y: 0, width: 10, height: 10 } };
  const capture = { refreshDisplays: async () => [display], resolveSource: () => display,
    bindCaptureSession: vi.fn(), ensureWindow: async () => {}, send: vi.fn(), dispose: vi.fn(async () => {}) };
  const receiver = new AttendedReceiver(root, () => ({ gatewayUrl: origin, machineName: 'ensayo' }),
    slot, capture, report, undefined, undefined, undefined, undefined, undefined, undefined, () => true);
  mock.open.mockImplementation((sessionId: string, self: string) => network.open(sessionId, self));
  mock.list.mockResolvedValue({ close: vi.fn(async () => {}) });
  return { slot, network, capture, receiver, report };
}

function request(receive: SignalingListener, deviceId: string, sessionId: string, mode: 'enroll' | 'attended' | 'unattended' = 'unattended') {
  receive(signalingMessage('session.request', sessionId, deviceId, {
    type: 'session.request', deviceId, requested: permissions,
    mode: mode === 'enroll' ? 'attended' : mode, ...(mode === 'enroll' ? { rememberable: true } : {}),
  }));
}

// SessionHostSlot admite una única sesión. Las dos filas ejercitan estados iniciales independientes.
it.each(['A', 'B'] as const)('retirar el permiso recordado de A desde su menú con %s como único visor activo', async active => {
  vi.resetAllMocks();
  mock.elevated = false;
  const root = await mkdtemp(join(tmpdir(), 'luxy-remembered-menu-'));
  const a = peer('Equipo A'), b = peer('Equipo B');
  const viewer = active === 'A' ? a : b;
  const store = new RemoteIdentityStore(remoteIdentityPath(root, origin), mock.storage);
  const { slot, network, capture, receiver } = startHost(root);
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
      // El acceso retirado se rechaza sin preguntar: el único cuadro es el de la asistencia puntual.
      await vi.waitFor(() => expect(rememberedMessages.mock.calls.map(([msg]) => [msg.kind, msg.payload]))
        .toEqual([['session.deny', { reason: 'unattended_disabled' }]]));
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

it('reabre el perfil tras el alta y tras retirar el permiso sin gateway, con dos aparatos del mismo nombre', async () => {
  vi.resetAllMocks();
  mock.elevated = false;
  const root = await mkdtemp(join(tmpdir(), 'luxy-remembered-restart-'));
  const a = peer('Portátil'), b = peer('Portátil');
  const path = remoteIdentityPath(root, origin);
  const store = new RemoteIdentityStore(path, mock.storage);
  let host = startHost(root);
  const channels: SignalingChannel[] = [];

  async function restart() {
    await host.receiver.stop('host_shutdown');
    await Promise.all(channels.splice(0).map(channel => channel.close()));
    mock.list.mockClear();
    host = startHost(root);
    host.receiver.startRemembered();
  }
  async function attempt(controller: typeof a, mode: 'enroll' | 'attended' | 'unattended') {
    const sid = randomUUID();
    const channel = await host.network.open(sid, controller.device.id);
    channels.push(channel);
    const messages: SignalingMessage[] = [];
    channel.subscribe(message => { messages.push(message); });
    const receive = mock.list.mock.lastCall?.[0] as SignalingListener;
    request(receive, controller.device.id, sid, mode);
    return { sid, channel, messages };
  }
  async function authenticate(mode: 'enroll' | 'connect') {
    const { sid, channel, messages } = await attempt(a, mode === 'enroll' ? 'enroll' : 'unattended');
    const challenge = await vi.waitFor(() =>
      remoteAccessChallengeSchema.parse(messages.find(m => m.kind === 'session.challenge')?.payload));
    expect(challenge).toMatchObject({ mode, sessionId: sid, hostKey: store.publicKeyBase64(),
      peerId: a.device.id, peerKey: a.device.publicKey, factor: mode === 'enroll' ? null : a.factor });
    expect(messages.some(m => m.kind === 'session.accept')).toBe(false);
    expect(host.capture.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }));
    await channel.send(signalingMessage('session.proof', sid, a.device.id, a.proof(challenge)));
    await vi.waitFor(() => expect(host.capture.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'start' })));
    expect(messages).toContainEqual(expect.objectContaining({ kind: 'session.accept', payload: { granted: permissions } }));
    return challenge;
  }
  try {
    store.load();
    store.rememberHost(origin, mock.self);
    store.addDevice(a.device);
    host.receiver.startRemembered();
    await vi.waitFor(() => expect(mock.list).toHaveBeenCalledOnce());
    mock.dialog.mockResolvedValueOnce({ response: 2, checkboxChecked: true });
    const enrollment = await authenticate('enroll');
    expect(mock.dialog).toHaveBeenCalledWith(expect.objectContaining({ checkboxLabel: 'Recordar este permiso' }));
    expect(mock.access).toHaveBeenCalledWith(a.device.id, { unattended: true, requireBiometrics: true });

    // El segundo emparejamiento aporta sólo su propia identidad, incluso con el mismo alias.
    store.load();
    expect(store.rememberedAccess(a.device.id)).toMatchObject(a.factor);
    store.addDevice(b.device);
    const labels = localDeviceLabels(store.listDevices());
    expect(labels.get(a.device.id)).not.toBe(labels.get(b.device.id));
    const directory = { self: { id: mock.self, publicKey: store.publicKeyBase64(), revoked: false },
      devices: [a, b].map(p => ({ ...p.device, unattended: p === a, requireBiometrics: p === a, revoked: false })) };
    mock.directory.mockResolvedValue(directory);
    await restart();
    await vi.waitFor(() => expect(mock.list).toHaveBeenCalledOnce());
    const other = await attempt(b, 'unattended');
    mock.dialog.mockResolvedValueOnce({ response: 0 });
    const help = await attempt(a, 'attended');
    await vi.waitFor(() => expect(help.messages).toContainEqual(expect.objectContaining({ kind: 'session.deny' })));
    expect(mock.dialog).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Solicitud de Luxy Remote' }));
    expect(help.messages.some(m => m.kind === 'session.challenge' || m.kind === 'session.accept')).toBe(false);
    const reconnect = await authenticate('connect');
    expect(reconnect.sessionId).not.toBe(enrollment.sessionId);
    expect(reconnect.challenge).not.toBe(enrollment.challenge);
    expect(mock.open).not.toHaveBeenCalledWith(other.sid, mock.self);
    expect(other.messages).toEqual([]);
    expect(mock.dialog).toHaveBeenCalledTimes(2);

    // Retirada en reposo. El fallo deja el directorio remoto con la concesión antigua.
    await host.receiver.stop();
    mock.directory.mockRejectedValue(new Error('Gateway sin conexión'));
    mock.access.mockRejectedValueOnce(new Error('Gateway sin conexión'));
    mock.dialog.mockResolvedValueOnce({ response: 1 });
    choose(host.receiver, 'Acceso recordado', labels.get(a.device.id)!);
    await vi.waitFor(() => expect(host.report).toHaveBeenCalledWith(
      expect.stringMatching(/ya está retirado en este PC.*Gateway sin conexión/)));
    expect(mock.access).toHaveBeenCalledWith(a.device.id, { unattended: false });

    // El nuevo proceso puede contactar de nuevo con el directorio anterior a la retirada.
    mock.directory.mockResolvedValue(directory);
    await restart();
    store.load();
    expect(store.activeDevices().map(p => [p.id, p.publicKey])).toEqual(
      [a, b].map(p => [p.device.id, p.device.publicKey]));
    for (const controller of [a, b]) {
      expect(store.rememberedAccess(controller.device.id)).toBeNull();
      mock.list.mockClear();
      mock.dialog.mockResolvedValueOnce({ response: 2 });
      choose(host.receiver, 'Recibir solicitudes de', labels.get(controller.device.id)!);
      await vi.waitFor(() => expect(mock.list).toHaveBeenCalledOnce());
      const automatic = await attempt(controller, 'unattended');
      mock.dialog.mockResolvedValueOnce({ response: 0 });
      const attended = await attempt(controller, 'attended');
      await vi.waitFor(() => expect(attended.messages).toContainEqual(expect.objectContaining({ kind: 'session.deny' })));
      expect(mock.dialog).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Solicitud de Luxy Remote' }));
      await vi.waitFor(() => expect(automatic.messages.map(msg => [msg.kind, msg.payload]))
        .toEqual([['session.deny', { reason: 'unattended_disabled' }]]));
    }
    expect(host.capture.bindCaptureSession).not.toHaveBeenCalled();
  } finally {
    await host.receiver.stop('host_shutdown');
    await Promise.all(channels.map(channel => channel.close()));
    await rm(root, { force: true, recursive: true });
  }
});

it('alta sólo-clave con control elevado: guarda el grant sin Hello y con elevatedControl', async () => {
  vi.resetAllMocks();
  mock.elevated = true;
  mock.control.mockResolvedValue('control');
  const root = await mkdtemp(join(tmpdir(), 'luxy-device-key-'));
  const a = peer('Portátil');
  const store = new RemoteIdentityStore(remoteIdentityPath(root, origin), mock.storage);
  const host = startHost(root);
  const channels: SignalingChannel[] = [];
  const sdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('AA').join(':') + '\r\n';
  try {
    store.load();
    store.rememberHost(origin, mock.self);
    store.addDevice(a.device);
    host.receiver.startRemembered();
    await vi.waitFor(() => expect(mock.list).toHaveBeenCalledOnce());

    const sid = randomUUID();
    const channel = await host.network.open(sid, a.device.id);
    channels.push(channel);
    const messages: SignalingMessage[] = [];
    channel.subscribe(msg => {
      messages.push(msg);
      if (msg.kind === 'session.challenge') {
        const challenge = remoteAccessChallengeSchema.parse(msg.payload);
        // Respuesta sólo-clave: sin aserción ni credencial, sólo la firma del par sobre el reto.
        const body = { version: 1 as const, sessionId: challenge.sessionId, challenge: challenge.challenge };
        void channel.send(signalingMessage('session.proof', sid, a.device.id, { ...body,
          pairSignature: toBase64Url(sign(a.identity.privateKey, REMOTE_ACCESS_PROOF_CONTEXT, remoteAccessProofParts(challenge, body))) }));
      }
      if (msg.kind === 'sdp.offer') void channel.send(signalingMessage('sdp.answer', sid, a.device.id,
        signSdp(a.identity.privateKey, 'answer', sid, sdp)));
    });

    // Daniel confirma «Ver y controlar» y marca recordar; luxy-confirm-control devuelve 'control'.
    mock.dialog.mockResolvedValueOnce({ response: 2, checkboxChecked: true });
    const receive = mock.list.mock.lastCall?.[0] as SignalingListener;
    request(receive, a.device.id, sid, 'enroll');

    await vi.waitFor(() => expect(host.capture.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'start' })));
    // El reto es connect SIN factor (sólo-clave), no un reto enroll de Hello.
    const challenge = remoteAccessChallengeSchema.parse(messages.find(m => m.kind === 'session.challenge')?.payload);
    expect(challenge).toMatchObject({ mode: 'connect', factor: null });
    expect(mock.control).toHaveBeenCalledOnce();
    expect(mock.access).toHaveBeenCalledWith(a.device.id, { unattended: true, requireBiometrics: false });
    expect(messages).toContainEqual(expect.objectContaining({ kind: 'session.accept', payload: { granted: permissions } }));

    store.load();
    const grant = store.rememberedAccess(a.device.id);
    expect(grant).toMatchObject({ permissions: ['view', 'control'], elevatedControl: true });
    expect(grant?.credentialId).toBeUndefined();
    expect(grant?.spki).toBeUndefined();
  } finally {
    mock.elevated = false;
    await host.receiver.stop('host_shutdown');
    await Promise.all(channels.map(c => c.close()));
    await rm(root, { force: true, recursive: true });
  }
});

it('la reconexión sólo-clave en anfitrión elevado concede control y acciona la entrada', async () => {
  vi.resetAllMocks();
  mock.elevated = true;
  const root = await mkdtemp(join(tmpdir(), 'luxy-device-key-reconnect-'));
  const a = peer('Portátil');
  const store = new RemoteIdentityStore(remoteIdentityPath(root, origin), mock.storage);
  const { slot, network, capture, receiver } = startHost(root);
  const sid = randomUUID();
  const channel = await network.open(sid, a.device.id);
  const channels = [channel];
  const counter = { seq: 0 };
  const sdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('AA').join(':') + '\r\n';
  const messages: SignalingMessage[] = [];
  channel.subscribe(msg => {
    messages.push(msg);
    if (msg.kind === 'session.challenge') {
      const challenge = remoteAccessChallengeSchema.parse(msg.payload);
      // Reconexión sólo-clave: sin aserción, sólo la firma del par sobre el reto.
      const body = { version: 1 as const, sessionId: challenge.sessionId, challenge: challenge.challenge };
      void channel.send(signalingMessage('session.proof', sid, a.device.id, { ...body,
        pairSignature: toBase64Url(sign(a.identity.privateKey, REMOTE_ACCESS_PROOF_CONTEXT, remoteAccessProofParts(challenge, body))) }));
    }
    if (msg.kind === 'sdp.offer') void channel.send(signalingMessage('sdp.answer', sid, a.device.id,
      signSdp(a.identity.privateKey, 'answer', sid, sdp)));
  });
  try {
    store.load();
    store.rememberHost(origin, mock.self);
    store.addDevice(a.device);
    store.rememberAccess(a.device.id, null, [...permissions], true);
    mock.directory.mockResolvedValue({ self: { id: mock.self, publicKey: store.publicKeyBase64(), revoked: false },
      devices: [{ ...a.device, unattended: true, requireBiometrics: false, revoked: false }] });
    receiver.menuItems();
    receiver.rememberedAccessChanged(a.device.id);
    await vi.waitFor(() => expect(mock.list).toHaveBeenCalledOnce());
    request(mock.list.mock.lastCall?.[0] as SignalingListener, a.device.id, sid);
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'start' })));
    const challenge = remoteAccessChallengeSchema.parse(messages.find(m => m.kind === 'session.challenge')?.payload);
    // El reto es connect sin factor; el techo conserva el control porque el grant es elevado.
    expect(challenge).toMatchObject({ mode: 'connect', factor: null });
    expect(challenge.ceiling).toContain('control');
    expect(messages).toContainEqual(expect.objectContaining({ kind: 'session.accept', payload: { granted: ['view', 'control'] } }));
    await slot.handleCaptureMessage({ type: 'offer', sdp });
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith({ type: 'answer', sdp }));
    await slot.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
    await slot.handleCaptureMessage({ type: 'control', channel: 'control',
      raw: JSON.stringify({ ...nextEnvelope(sid, counter), msg: { type: 'key.text', text: 'X' } }) });
    // La entrada sólo-clave recordada acciona el backend sin confirmación física de por medio.
    expect(mock.text).toHaveBeenCalledOnce();
  } finally {
    mock.elevated = false;
    await receiver.stop();
    await Promise.all(channels.map(c => c.close()));
    await rm(root, { force: true, recursive: true });
  }
});

it('la pausa del menú de bandeja bloquea la entrada remota y se libera una sola vez', async () => {
  vi.resetAllMocks();
  mock.elevated = false;
  const root = await mkdtemp(join(tmpdir(), 'luxy-menu-hold-'));
  const { receiver } = startHost(root);
  try {
    expect(fileConsentVisible()).toBe(false);
    const release = receiver.holdForLocalMenu();
    expect(fileConsentVisible()).toBe(true);
    release();
    expect(fileConsentVisible()).toBe(false);
    // Idempotente: el cierre del menú y su tope de seguridad no restan dos veces la barrera.
    release();
    expect(fileConsentVisible()).toBe(false);
  } finally {
    await receiver.stop();
    await rm(root, { force: true, recursive: true });
  }
});

it('una retirada que no se puede guardar vale ya, lo dice y se guarda al reintentar', async () => {
  vi.resetAllMocks();
  mock.elevated = false;
  const root = await mkdtemp(join(tmpdir(), 'luxy-retirement-'));
  const a = peer('Equipo A');
  const file = remoteIdentityPath(root, origin);
  const store = new RemoteIdentityStore(file, mock.storage);
  const { receiver, report } = startHost(root);
  try {
    store.load();
    store.rememberHost(origin, mock.self);
    store.addDevice(a.device);
    store.rememberAccess(a.device.id, null, permissions, true);
    const mark = file + '.retired-' + store.rememberedAccess(a.device.id)!.grantId;
    mock.access.mockResolvedValue(undefined);
    receiver.menuItems();
    // Dos carpetas en el lugar de los archivos: no se puede escribir ninguno.
    await rm(file);
    await mkdir(file);
    await mkdir(mark);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mock.dialog.mockResolvedValueOnce({ response: 1 });
    choose(receiver, 'Acceso recordado', a.device.name);
    await vi.advanceTimersByTimeAsync(50);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('no se ha podido guardar en el disco'));
    const access = (receiver.menuItems() as MenuItem[]).find(row => row.label === 'Acceso recordado');
    expect(access?.submenu?.[0]?.label).toContain('preguntar siempre');
    await rm(file, { recursive: true });
    await rm(mark, { recursive: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('ya está guardada'));
    store.load();
    expect(store.rememberedAccess(a.device.id)).toBeNull();
  } finally {
    vi.useRealTimers();
    await receiver.stop();
    await rm(root, { force: true, recursive: true });
  }
});
