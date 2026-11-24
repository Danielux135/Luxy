import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  createAdminRequest,
  fingerprint,
  generateIdentity,
  hashBody,
  signAdminRequestSeen,
  toBase64Url,
  verifyAdminRequestSeen,
  verifySignedRequest,
  type AdminCutGrant,
  type AdminEnrollmentPins,
  type AdminRequestSeen,
} from '@luxy/remote-crypto';
import { RemoteIdentityStore, remoteIdentityPath } from '../remote-identity.js';
import { RemoteClient } from '../remote-client.js';
import { AdminCutStore } from './admin-cut-store.js';
import { AttendedReceiver } from './attended-receiver.js';
import { SessionHostSlot, type CaptureHostPort } from './session-host.js';

const mock = vi.hoisted(() => ({
  menu: vi.fn(),
  ask: vi.fn(),
  copy: vi.fn(),
  safe: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s).reverse(),
    decryptString: (b: Buffer) => Buffer.from(b).reverse().toString(),
  },
}));
vi.mock('electron', () => ({
  safeStorage: mock.safe,
  Menu: { buildFromTemplate: mock.menu },
  dialog: { showMessageBox: mock.ask },
  clipboard: { writeText: mock.copy },
}));
const gateway = 'https://requests.fixture.invalid';
let dir: string;
beforeEach(() => {
  vi.clearAllMocks();
  dir = mkdtempSync(join(tmpdir(), 'luxy-admin-request-'));
  mock.menu.mockReturnValue({ popup: vi.fn() });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});
type Item = { label: string; enabled?: boolean; click?: () => void; submenu?: Item[] };
function pick(rows: Item[], name: string) {
  const result = rows.find((r) => r.label === name);
  if (!result) throw Error(name);
  return result;
}

async function setup() {
  const identity = new RemoteIdentityStore(remoteIdentityPath(dir, gateway), mock.safe);
  identity.load();
  const id = crypto.randomUUID(),
    actorId = crypto.randomUUID(),
    targetId = crypto.randomUUID();
  identity.rememberHost(gateway, id);
  const actorKey = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const ap = new Uint8Array(await crypto.subtle.exportKey('raw', actorKey.publicKey)),
    tp = generateIdentity().publicKey;
  for (const [pid, name, raw] of [
    [actorId, 'Administrador', ap],
    [targetId, 'Destino', tp],
  ] as const)
    identity.addDevice({
      id: pid,
      name,
      publicKey: toBase64Url(raw),
      fingerprint: fingerprint(raw),
      kind: 'web',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
      revokedAt: null,
      unattended: false,
      requireBiometrics: false,
      permissions: ['view'],
    });
  const pins: AdminEnrollmentPins = {
    hostId: id,
    hostKey: identity.publicKeyBase64(),
    gatewayOrigin: gateway,
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
    peerId: actorId,
    peerKey: toBase64Url(ap),
  };
  const factor = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const grant: AdminCutGrant = {
    ...pins,
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
    role: 'cut_revoke',
    grantId: crypto.randomUUID(),
    spki: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('spki', factor.publicKey))),
    credentialId: toBase64Url(crypto.getRandomValues(new Uint8Array(32))),
  };
  const store = new AdminCutStore(dir, mock.safe);
  store.save(grant, pins);
  const request = await createAdminRequest(pins, targetId, 'revoke', actorKey.privateKey);
  const packet: { request: typeof request; seen: AdminRequestSeen | null } = {
    request,
    seen: null,
  };
  const io = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ packet }));
  vi.stubGlobal('fetch', io);
  const slot = new SessionHostSlot(),
    cut = vi.spyOn(slot, 'cutExact'),
    stop = vi.spyOn(slot, 'end');
  const report = vi.fn();
  let origin = gateway;
  const host = new AttendedReceiver(
    dir,
    () => ({ gatewayUrl: origin, machineName: 'host' }),
    slot,
    {} as CaptureHostPort,
    report,
  );
  const menu = () => {
    host.showMenu();
    return pick(mock.menu.mock.lastCall![0], 'Peticiones de administración').submenu!;
  };
  const open = () => pick(pick(menu(), 'Revisar petición de').submenu!, 'Administrador').click!();
  return {
    identity,
    pins,
    store,
    grant,
    request,
    packet,
    io,
    cut,
    stop,
    report,
    host,
    menu,
    open,
    targetId,
    actorKey,
    origin: (o: string) => {
      origin = o;
    },
  };
}

it('copia sólo el UUID anclado y únicamente revisa a demanda administradores acreditados', async () => {
  const h = await setup();
  const list = h.menu();
  expect(pick(list, 'Revisar petición de').submenu!.map((i) => i.label)).toEqual(['Administrador']);
  pick(pick(list, 'Copiar referencia de destino').submenu!, 'Destino').click!();
  expect(mock.copy).toHaveBeenCalledWith(h.targetId);
  expect(h.io).not.toHaveBeenCalled();
  const stale = pick(pick(list, 'Revisar petición de').submenu!, 'Administrador');
  h.store.remove(h.pins, h.grant.grantId);
  stale.click!();
  expect(h.io).not.toHaveBeenCalled();
  expect(pick(h.menu(), 'Revisar petición de').enabled).toBe(false);
  h.origin('https://cambiado.fixture.invalid');
  pick(pick(list, 'Copiar referencia de destino').submenu!, 'Destino').click!();
  expect(mock.copy).toHaveBeenCalledTimes(1);
});

it('firma el HTTP y el acuse ligados a la petición tras confirmar, sin cambiar el par o una sesión', async () => {
  const h = await setup();
  const received: AdminRequestSeen[] = [];
  const ops: string[] = [],
    nonces = new Set<string>();
  h.io.mockImplementation(async (url, init) => {
    const path = '/api/remote/admin/requests';
    expect(url).toBe(gateway + path);
    expect(init.method).toBe('POST');
    const text = String(init.body),
      body = JSON.parse(text),
      headers = new Headers(init.headers);
    const wire = {
      deviceId: headers.get('x-luxy-device'),
      timestamp: Number(headers.get('x-luxy-timestamp')),
      nonce: headers.get('x-luxy-nonce')!,
      signature: headers.get('x-luxy-signature'),
    };
    expect(
      verifySignedRequest({
        method: 'POST',
        path,
        headers: wire,
        bodyHash: await hashBody(text),
        publicKey: h.identity.publicKey(),
        revoked: false,
        nonceSeen: nonces.has(wire.nonce),
      }),
    ).toMatchObject({ ok: true });
    nonces.add(wire.nonce);
    expect(body.peerDeviceId).toBe(h.pins.peerId);
    ops.push(body.op);
    if (body.op === 'read') return Response.json({ packet: h.packet });
    expect(body.op).toBe('seen');
    expect(body.id).toBe(h.request.id);
    received.push(body.seen);
    return Response.json({ ok: true });
  });
  mock.ask.mockResolvedValue({ response: 1 });
  h.open();
  await vi.waitFor(() =>
    expect(h.report).toHaveBeenCalledWith(expect.stringContaining('entregado')),
  );
  expect(ops).toEqual(['read', 'seen']);
  expect(verifyAdminRequestSeen(received[0], h.request, h.pins)).toBe(true);
  expect(mock.ask).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Petición de «Administrador»',
      message: expect.stringContaining('Destino'),
      detail: expect.stringContaining(h.targetId),
      defaultId: 0,
    }),
  );
  h.packet.seen = received[0]!;
  h.open();
  await vi.waitFor(() =>
    expect(h.report).toHaveBeenCalledWith(expect.stringContaining('ya acusó recibo')),
  );
  expect(ops).toEqual(['read', 'seen', 'read']);
  expect(mock.ask).toHaveBeenCalledTimes(1);
  expect(h.cut).not.toHaveBeenCalled();
  expect(h.stop).not.toHaveBeenCalled();
  const file = new RemoteIdentityStore(remoteIdentityPath(dir, gateway), mock.safe);
  file.load();
  expect(file.activeDevices()).toHaveLength(2);
});

it.each([
  'rechazo',
  'credencial retirada',
  'credencial sustituida',
  'destino revocado',
  'destino rotado',
  'administrador revocado',
  'gateway cambiado',
  'petición caducada',
])('rechaza %s antes de enviar el acuse', async (change) => {
  const h = await setup();
  const mark = vi.spyOn(RemoteClient.prototype, 'markAdminRequestSeen');
  let finish!: (r: { response: number }) => void;
  mock.ask.mockImplementation(
    () =>
      new Promise((ok) => {
        finish = ok;
      }),
  );
  h.open();
  await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
  if (change === 'credencial retirada' || change === 'credencial sustituida')
    h.store.remove(h.pins, h.grant.grantId);
  if (change === 'credencial sustituida')
    h.store.save({ ...h.grant, grantId: crypto.randomUUID() }, h.pins);
  if (change === 'gateway cambiado') h.origin('https://otro.fixture.invalid');
  if (change.endsWith('revocado') || change === 'destino rotado') {
    const original = RemoteIdentityStore.prototype.findDevice;
    vi.spyOn(RemoteIdentityStore.prototype, 'findDevice').mockImplementation(function (
      this: RemoteIdentityStore,
      id,
    ) {
      const d = original.call(this, id),
        changed = change === 'administrador revocado' ? h.pins.peerId : h.targetId;
      if (!d || id !== changed) return d;
      return change === 'destino rotado'
        ? { ...d, publicKey: toBase64Url(generateIdentity().publicKey) }
        : { ...d, revokedAt: new Date().toISOString() };
    });
  }
  if (change === 'petición caducada') vi.spyOn(Date, 'now').mockReturnValue(h.request.expiresAt);
  finish({ response: change === 'rechazo' ? 0 : 1 });
  await new Promise((ok) => setImmediate(ok));
  expect(mark).not.toHaveBeenCalled();
  expect(h.io).toHaveBeenCalledTimes(1);
  expect(h.cut).not.toHaveBeenCalled();
  expect(h.stop).not.toHaveBeenCalled();
});

it.each([
  'firma ajena',
  'destino desconocido',
  'acuse falso',
  'sin datos',
  'respuesta con claves extra',
])('descarta %s sin ofrecer ni enviar un acuse', async (kind) => {
  const h = await setup();
  if (kind === 'firma ajena') h.packet.request = { ...h.request, signature: 'A'.repeat(86) };
  if (kind === 'destino desconocido')
    h.packet.request = await createAdminRequest(
      h.pins,
      crypto.randomUUID(),
      'cut',
      h.actorKey.privateKey,
    );
  if (kind === 'acuse falso')
    h.packet.seen = {
      ...signAdminRequestSeen(h.request, h.pins, h.identity.privateKey()),
      signature: 'A'.repeat(86),
    };
  if (kind === 'sin datos') h.io.mockResolvedValue(Response.json({ packet: null }));
  if (kind === 'respuesta con claves extra')
    h.io.mockResolvedValue(Response.json({ packet: h.packet, extra: true }));
  h.open();
  await vi.waitFor(() => expect(h.report).toHaveBeenCalledOnce());
  expect(mock.ask).not.toHaveBeenCalled();
  expect(h.io).toHaveBeenCalledTimes(1);
  if (kind === 'acuse falso')
    expect(h.report).toHaveBeenCalledWith(
      expect.stringContaining('no ha superado la verificación'),
    );
});

it('si el administrador pierde el alta durante la firma HTTP del acuse no se envía', async () => {
  const h = await setup();
  const original = RemoteClient.prototype.markAdminRequestSeen;
  let mark = 0;
  vi.spyOn(RemoteClient.prototype, 'markAdminRequestSeen').mockImplementation(function (
    this: RemoteClient,
    ...args
  ) {
    const sent = original.apply(this, args);
    h.store.remove(h.pins, h.grant.grantId);
    return sent.finally(() => { mark++; });
  });
  mock.ask.mockResolvedValue({ response: 1 });
  h.open();
  await vi.waitFor(() => expect(mark).toBe(1));
  expect(h.io).toHaveBeenCalledTimes(1);
  expect(h.stop).not.toHaveBeenCalled();
});

it('una lectura anterior no llega a mostrar diálogo cuando ha empezado otra revisión', async () => {
  const h = await setup();
  let finish!: (res: Response) => void;
  h.io
    .mockImplementationOnce(
      () =>
        new Promise((ok) => {
          finish = ok;
        }),
    )
    .mockResolvedValueOnce(Response.json({ packet: null }));
  h.open();
  await vi.waitFor(() => expect(h.io).toHaveBeenCalledTimes(1));
  h.open();
  await vi.waitFor(() => expect(h.report).toHaveBeenCalledTimes(1));
  finish(Response.json({ packet: h.packet }));
  await new Promise((ok) => setImmediate(ok));
  expect(mock.ask).not.toHaveBeenCalled();
  expect(h.cut).not.toHaveBeenCalled();
});
