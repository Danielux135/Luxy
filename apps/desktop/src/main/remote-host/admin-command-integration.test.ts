import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { p256 } from '@noble/curves/nist.js';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
  ADMIN_ORDER_RESPONSE_CONTEXT,
  AdminEnrollment,
  AdminOrderVerifier,
  adminEnrollmentResponseParts,
  adminOrderResponseParts,
  fingerprint,
  fromBase64Url,
  generateIdentity,
  hashBody,
  requestParts,
  sign,
  signSdp,
  toBase64Url,
  verify,
  verifyAdminOrderChallenge,
  verifyAdminOrderReceipt,
  type AdminEnrollmentPins,
  type AdminOrderChallenge,
} from '@luxy/remote-crypto';
import { InMemorySignaling, signalingMessage } from '@luxy/remote-protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { safeStorage } from 'electron';
import { RemoteIdentityStore, remoteIdentityPath } from '../remote-identity.js';
import { AdminCutStore } from './admin-cut-store.js';
import type { ToCapture } from '../../shared/capture-ipc.js';
import { AttendedReceiver } from './attended-receiver.js';
import { SessionHost, SessionHostSlot, type CaptureHostPort } from './session-host.js';

// Los archivos temporales sólo retienen referencias; las claves y los valores viven en esta prueba.
vi.mock('electron', () => {
  const opaqueValues = new Map<string, string>();
  return {
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value: string) => {
        const reference = crypto.randomUUID();
        opaqueValues.set(reference, value);
        return Buffer.from(reference);
      },
      decryptString: (reference: Buffer) => opaqueValues.get(reference.toString())!,
    },
  };
});
vi.mock('./input-backend-koffi.js', () => ({
  createKoffiInputBackend: () => {
    throw new Error('El ensayo sólo usa su puerto de entrada sintético.');
  },
}));
vi.mock('./session-indicator.js', () => ({
  SessionIndicator: class {
    constructor() {
      throw new Error('El ensayo sólo usa su indicador sintético.');
    }
  },
}));

const gateway = 'https://fixture.invalid';
const peer = () => ({ id: crypto.randomUUID(), key: generateIdentity() });
type Peer = ReturnType<typeof peer>;
const curve = { name: 'ECDSA', namedCurve: 'P-256' };
async function factor() {
  const key = await crypto.subtle.generateKey(curve, false, ['sign', 'verify']);
  const credentialId = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const spki = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('spki', key.publicKey)));
  async function assertPresence(nonce: string) {
    const client = new TextEncoder().encode(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: nonce,
        origin: ADMIN_ENROLLMENT_ORIGIN,
        crossOrigin: false,
      }),
    );
    const auth = new Uint8Array(37);
    auth.set(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('localhost'))),
    );
    auth[32] = 0x05; // UP y UV del autenticador de prueba.
    const message = new Uint8Array(69);
    message.set(auth);
    message.set(new Uint8Array(await crypto.subtle.digest('SHA-256', client)), 37);
    const compact = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key.privateKey,
      message,
    );
    return {
      credentialId,
      clientDataJSON: toBase64Url(client),
      authenticatorData: toBase64Url(auth),
      signature: toBase64Url(
        p256.Signature.fromBytes(new Uint8Array(compact), 'compact').toBytes('der'),
      ),
    };
  }
  return { credentialId, spki, assertPresence };
}

async function enroll(
  pins: AdminEnrollmentPins,
  admin: Peer,
  store: AdminCutStore,
  hostKey: Uint8Array,
) {
  const verifier = new AdminEnrollment();
  const challenge = verifier.issue(pins, hostKey);
  const device = await factor();
  const proof = {
    version: 1 as const,
    id: challenge.id,
    credentialId: device.credentialId,
    spki: device.spki,
    assertion: await device.assertPresence(challenge.getChallenge),
  };
  const pairSignature = toBase64Url(
    sign(
      admin.key.privateKey,
      ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
      adminEnrollmentResponseParts(challenge, proof),
    ),
  );
  const grant = await verifier.check({ ...proof, pairSignature }, () => pins);
  if (!grant) throw new Error('Falló el alta de prueba');
  store.save(grant, pins);
  return { device, grant };
}

async function answerOrder(
  challenge: AdminOrderChallenge,
  pins: AdminEnrollmentPins,
  admin: Peer,
  device: Awaited<ReturnType<typeof factor>>,
  intended: { action: 'cut' | 'revoke'; sessionId: string | null; targetId: string },
) {
  const trusted = verifyAdminOrderChallenge(challenge, pins);
  expect(trusted).toMatchObject({
    peerId: admin.id,
    action: intended.action,
    targetId: intended.targetId,
    sessionId: intended.sessionId,
  });
  const proof = {
    version: 1 as const,
    id: challenge.id,
    assertion: await device.assertPresence(challenge.nonce),
  };
  return {
    ...proof,
    pairSignature: toBase64Url(
      sign(
        admin.key.privateKey,
        ADMIN_ORDER_RESPONSE_CONTEXT,
        adminOrderResponseParts(challenge, proof),
      ),
    ),
  };
}

function capture() {
  const bounds = { x: 0, y: 0, width: 10, height: 10 };
  const display = {
    id: '1',
    sourceId: 'fixture',
    label: 'Prueba',
    bounds,
    physical: bounds,
    scaleFactor: 1,
    rotation: 0,
    primary: true,
  };
  return {
    refreshDisplays: async () => [display],
    resolveSource: () => display,
    installDisplayMediaHandler: () => {},
    ensureWindow: async () => {},
    send: vi.fn<(message: ToCapture) => void>(),
    dispose: vi.fn(async () => {}),
  };
}

async function startSession(
  slot: SessionHostSlot,
  identity: RemoteIdentityStore,
  who: Peer,
  hostId: string,
) {
  const sessionId = crypto.randomUUID();
  const transport = new InMemorySignaling();
  const controller = await transport.open(sessionId, who.id);
  const screen = capture();
  const release = vi.fn();
  const host = new SessionHost({
    hostDeviceId: hostId,
    deviceName: 'Prueba',
    privateKey: identity.privateKey(),
    pinnedPublicKey: who.key.publicKey,
    policy: {
      devicePermissions: ['view', 'control'],
      unattended: false,
      deviceActive: true,
      idleTimeoutMs: 120000,
    },
    signaling: transport,
    captureHost: screen,
    dispatcher: {
      currentMonitorId: () => '1',
      updateDisplays: () => {},
      dispatch: () => ({ ok: true }),
      pressedCount: () => 0,
      releaseAll: release,
    },
    indicator: { show: () => {}, update: () => {}, hide: () => {} },
    askUser: async (_request, available) => ({ accepted: true, granted: available }),
    isDeviceActive: () => identity.findDevice(who.id)?.revokedAt === null,
  });
  expect(slot.adopt(host)).toBe(true);
  expect(
    await host.start({ sessionId, deviceId: who.id, requested: ['view', 'control'] }),
  ).toMatchObject({ ok: true });
  const sdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('AA').join(':') + '\r\n';
  await host.handleCaptureMessage({ type: 'offer', sdp });
  await controller.send(
    signalingMessage(
      'sdp.answer',
      sessionId,
      who.id,
      signSdp(who.key.privateKey, 'answer', sessionId, sdp),
    ),
  );
  await vi.waitFor(() => expect(screen.send).toHaveBeenCalledWith({ type: 'answer', sdp }));
  await host.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
  expect(host.snapshot()).toMatchObject({ state: 'active' });
  return { host, sessionId, screen, release };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('corta la sesión exacta, revoca A mientras B sigue activa y exige otra verificación para reintentar', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'luxy-admin-command-'));
  const slot = new SessionHostSlot();
  try {
    const hostId = crypto.randomUUID();
    const admin = peer(),
      a = peer(),
      b = peer();
    const file = remoteIdentityPath(dir, gateway);
    const identity = new RemoteIdentityStore(file, safeStorage);
    identity.load();
    identity.rememberHost(gateway, hostId);
    for (const [name, device] of [
      ['Admin', admin],
      ['A', a],
      ['B', b],
    ] as const) {
      identity.addDevice({
        id: device.id,
        name,
        kind: 'desktop',
        publicKey: toBase64Url(device.key.publicKey),
        fingerprint: fingerprint(device.key.publicKey),
        pairedAt: new Date().toISOString(),
        lastSeenAt: null,
        permissions: ['view', 'control'],
        unattended: false,
        requireBiometrics: true,
        revokedAt: null,
      });
    }
    const pins = {
      hostId,
      peerId: admin.id,
      hostKey: identity.publicKeyBase64(),
      peerKey: toBase64Url(admin.key.publicKey),
      gatewayOrigin: gateway,
      controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
    };
    const store = new AdminCutStore(dir, safeStorage);
    const remoteRevoked = new Set<string>();
    let gatewayWrites = 0;
    const remote = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      expect(String(url)).toBe(gateway + path);
      expect([a.id, b.id].map(id => '/api/remote/devices/' + id + '/revoke')).toContain(path);
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('x-luxy-device')).toBe(hostId);
      const parts = requestParts('POST', path, await hashBody(''), {
        deviceId: hostId,
        timestamp: Number(headers.get('x-luxy-timestamp')),
        nonce: headers.get('x-luxy-nonce')!,
      });
      expect(
        verify(
          identity.publicKey(),
          'luxy.auth.challenge.v1',
          parts,
          fromBase64Url(headers.get('x-luxy-signature')!),
        ),
      ).toBe(true);
      gatewayWrites++;
      if (path === '/api/remote/devices/' + b.id + '/revoke') {
        remoteRevoked.add(b.id);
        return Response.json({ revoked: true });
      }
      if (!remoteRevoked.has(a.id)) {
        remoteRevoked.add(a.id);
        throw new TypeError('Respuesta perdida en el gateway de prueba');
      }
      return Response.json({ alreadyRevoked: true });
    });
    vi.stubGlobal('fetch', remote);
    const receiver = new AttendedReceiver(
      dir,
      () => ({ gatewayUrl: gateway, machineName: 'Prueba' }),
      slot,
      capture() satisfies CaptureHostPort,
      () => {},
    );
    const orders = receiver.localAdminOrders();
    const activeA = await startSession(slot, identity, a, hostId);
    const cut = {
      adminId: admin.id,
      targetId: a.id,
      action: 'cut' as const,
      sessionId: activeA.sessionId,
    };
    const revoke = {
      adminId: admin.id,
      targetId: a.id,
      action: 'revoke' as const,
      sessionId: null,
    };
    const first = await enroll(pins, admin, store, identity.privateKey());
    const oldChallenge = orders.issue(cut)!;
    const oldReply = await answerOrder(oldChallenge, pins, admin, first.device, cut);
    const check = AdminOrderVerifier.prototype.check;
    vi.spyOn(AdminOrderVerifier.prototype, 'check').mockImplementationOnce(async function (
      this: AdminOrderVerifier,
      raw: unknown,
    ) {
      const verified = await check.call(this, raw);
      expect(verified).not.toBeNull();
      expect(store.remove(pins, first.grant.grantId)).toBe(true);
      return verified;
    });
    expect(await orders.execute(oldReply)).toBeNull();
    expect(activeA.host.snapshot()?.state).toBe('active');
    expect(activeA.screen.dispose).not.toHaveBeenCalled();
    expect(orders.issue(cut)).toBeNull();

    const current = await enroll(pins, admin, store, identity.privateKey());
    const expiring = orders.issue(cut)!;
    const expiringReply = await answerOrder(expiring, pins, admin, current.device, cut);
    let advanced = false;
    vi.spyOn(AdminOrderVerifier.prototype, 'check').mockImplementationOnce(async function (this: AdminOrderVerifier, raw: unknown) {
      const verified = await check.call(this, raw);
      expect(verified).not.toBeNull();
      const afterDeadline = performance.now() + expiring.expiresAt - expiring.issuedAt + 1000;
      vi.spyOn(performance, 'now').mockReturnValue(afterDeadline);
      advanced = true;
      return verified;
    });
    expect(await orders.execute(expiringReply)).toBeNull();
    expect(advanced).toBe(true);
    vi.mocked(performance.now).mockRestore();
    expect(activeA.host.snapshot()?.state).toBe('active');
    expect(activeA.screen.dispose).not.toHaveBeenCalled();
    const challenge = orders.issue(cut)!;
    const reply = await answerOrder(challenge, pins, admin, current.device, cut);
    const receipt = await orders.execute(reply);
    const verified = verifyAdminOrderReceipt(receipt, challenge, pins);
    expect(verified?.result).toMatchObject({
      sessionId: activeA.sessionId,
      veto: 'applied',
      input: 'clear',
      capture: 'closed',
      localRevocation: 'not_applicable',
      gatewayRevocation: 'not_applicable',
    });
    expect(verifyAdminOrderReceipt(receipt, oldChallenge, pins)).toBeNull();
    expect(
      verifyAdminOrderReceipt(receipt, challenge, {
        ...pins,
        hostKey: toBase64Url(peer().key.publicKey),
      }),
    ).toBeNull();
    expect(activeA.host.snapshot()?.state).toBe('ended');
    expect(activeA.release).toHaveBeenCalled();
    expect(activeA.screen.dispose).toHaveBeenCalledOnce();
    expect(gatewayWrites).toBe(0);

    const activeB = await startSession(slot, identity, b, hostId);
    expect(await orders.execute(reply)).toBeNull();
    expect(orders.issue(cut)).toBeNull();
    const forB = orders.issue({ ...cut, targetId: b.id, sessionId: activeB.sessionId })!;
    expect(verifyAdminOrderReceipt(receipt, forB, pins)).toBeNull();
    orders.cancel();
    const revocation = orders.issue(revoke)!;
    const revokeReply = await answerOrder(revocation, pins, admin, current.device, revoke);
    const partial = await orders.execute(revokeReply);
    const partialResult = verifyAdminOrderReceipt(partial, revocation, pins)?.result;
    expect(partialResult).toMatchObject({
      sessionId: null,
      veto: 'applied',
      input: 'not_applicable',
      capture: 'not_applicable',
      localRevocation: 'saved',
      gatewayRevocation: 'pending',
    });
    expect(await orders.execute(revokeReply)).toBeNull();
    expect(gatewayWrites).toBe(1);
    const durable = new RemoteIdentityStore(file, safeStorage);
    durable.load();
    expect(durable.findDevice(a.id)?.revokedAt).toEqual(expect.any(String));
    expect(durable.findDevice(b.id)?.revokedAt).toBeNull();
    expect(activeB.host.snapshot()?.state).toBe('active');

    expect(orders.issue(revoke)).not.toBeNull();
    expect(await orders.execute(revokeReply)).toBeNull();
    expect(gatewayWrites).toBe(1);
    const retry = orders.issue(revoke)!;
    expect(retry.id).not.toBe(revocation.id);
    expect(retry.nonce).not.toBe(revocation.nonce);
    const done = await orders.execute(
      await answerOrder(retry, pins, admin, current.device, revoke),
    );
    const completed = verifyAdminOrderReceipt(done, retry, pins);
    expect(completed?.result).toMatchObject({
      sessionId: null,
      veto: 'applied',
      localRevocation: 'saved',
      gatewayRevocation: 'confirmed',
    });
    expect(verifyAdminOrderReceipt(done, revocation, pins)).toBeNull();
    expect(
      verifyAdminOrderReceipt(
        { ...done, result: { ...done?.result, sessionId: activeB.sessionId } },
        retry,
        pins,
      ),
    ).toBeNull();
    expect(gatewayWrites).toBe(2);
    expect(slot.activeIdFor(b.id)).toBe(activeB.sessionId);
    expect(activeB.host.snapshot()?.state).toBe('active');
    expect(activeB.screen.dispose).not.toHaveBeenCalled();

    const revokeB = { ...revoke,targetId:b.id };
    const last = orders.issue(revokeB)!;
    const receiptB = await orders.execute(await answerOrder(last,pins,admin,current.device,revokeB));
    expect(verifyAdminOrderReceipt(receiptB,last,pins)?.result).toMatchObject({
      sessionId:activeB.sessionId, input:'clear',capture:'closed',localRevocation:'saved',gatewayRevocation:'confirmed',
    });
    expect(activeB.screen.dispose).toHaveBeenCalledOnce();
    expect(activeB.host.snapshot()?.state).toBe('ended');
  } finally {
    await slot.end('user_ended_local');
    rmSync(dir, { recursive: true, force: true });
  }
});
