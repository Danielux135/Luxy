import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign as signDer,
} from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
  adminEnrollmentResponseParts,
  sealAdminEnrollmentResponse,
  createAdminEnrollmentOffer,
  hashBody,
  verifySignedRequest,
  type AdminEnrollmentOffer,
  fingerprint,
  generateIdentity,
  sign,
  toBase64Url,
  verifyAdminEnrollmentChallenge,
  type AdminEnrollmentChallenge,
  type AdminEnrollmentPins,
} from '@luxy/remote-crypto';
import { AdminCutStore } from './admin-cut-store.js';
import { HostCutEnrollment } from './admin-cut-enrollment.js';
import { HostCutMailbox } from './admin-cut-mailbox.js';
import type { EnrollmentMailboxPacket } from '../remote-client.js';
import { AttendedReceiver } from './attended-receiver.js';
import { RemoteIdentityStore, remoteIdentityPath } from '../remote-identity.js';
import { SessionHostSlot, type CaptureHostPort } from './session-host.js';

const electron = vi.hoisted(() => ({
  build: vi.fn(),
  ask: vi.fn(),
  copy: vi.fn(),
  paste: vi.fn(),
  safe: {
    isEncryptionAvailable: () => true,
    encryptString: (str: string) => Buffer.from(str, 'utf8').reverse(),
    decryptString: (buf: Buffer) => Buffer.from(buf).reverse().toString('utf8'),
  },
}));
vi.mock('electron', () => ({
  safeStorage: electron.safe,
  Menu: { buildFromTemplate: electron.build },
  dialog: { showMessageBox: electron.ask },
  clipboard: { readText: electron.paste, writeText: electron.copy },
}));
const peer = generateIdentity();
const gateway = 'https://gateway.example.test';
let directory: string;
let pins: AdminEnrollmentPins,
  identity: RemoteIdentityStore,
  store: AdminCutStore,
  ceremony: HostCutEnrollment;
let wall: number, mono: number;

beforeEach(() => {
  vi.clearAllMocks();
  electron.build.mockReturnValue({ popup: vi.fn() });
  directory = mkdtempSync(join(tmpdir(), 'luxy-cut-credential-'));
  identity = new RemoteIdentityStore(remoteIdentityPath(directory, gateway), electron.safe);
  identity.load();
  const hostId = randomUUID(),
    peerId = randomUUID();
  identity.rememberHost(gateway, hostId);
  pins = {
    gatewayOrigin: gateway,
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
    hostId,
    peerId,
    hostKey: identity.publicKeyBase64(),
    peerKey: toBase64Url(peer.publicKey),
  };
  identity.addDevice({
    id: peerId,
    kind: 'web',
    name: 'Controlador',
    publicKey: pins.peerKey,
    fingerprint: fingerprint(peer.publicKey),
    pairedAt: new Date().toISOString(),
    lastSeenAt: null,
    revokedAt: null,
    unattended: false,
    requireBiometrics: false,
    permissions: ['view'],
  });
  store = new AdminCutStore(directory, electron.safe);
  wall = Date.now();
  mono = 1000;
  ceremony = new HostCutEnrollment(
    store,
    () => wall,
    () => mono,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(directory, { recursive: true, force: true });
});

function response(challenge: AdminEnrollmentChallenge, uv = true) {
  const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const credentialId = randomBytes(32).toString('base64url');
  const spki = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url');
  const data = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: challenge.getChallenge,
      origin: pins.controllerOrigin,
    }),
  );
  const auth = Buffer.alloc(37);
  createHash('sha256').update('localhost').digest().copy(auth);
  auth[32] = uv ? 5 : 1;
  const signed = Buffer.concat([auth, createHash('sha256').update(data).digest()]);
  const proof = {
    version: 1 as const,
    id: challenge.id,
    credentialId,
    spki,
    assertion: {
      credentialId,
      clientDataJSON: data.toString('base64url'),
      authenticatorData: auth.toString('base64url'),
      signature: signDer('sha256', signed, keys.privateKey).toString('base64url'),
    },
  };
  return {
    ...proof,
    pairSignature: toBase64Url(
      sign(
        peer.privateKey,
        ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
        adminEnrollmentResponseParts(challenge, proof),
      ),
    ),
  };
}
function issue(uv = true) {
  const attempt = ceremony.begin(pins, identity.privateKey());
  const challenge = verifyAdminEnrollmentChallenge(JSON.parse(attempt.text), pins, wall);
  if (!challenge) throw new Error('Reto sin firma verificable');
  return { ...attempt, challenge, proof: response(challenge, uv) };
}

describe('alta local del par para corte y revocación', () => {
  it('libera el intento automáticamente, incluso sin volver a abrir la bandeja', () => {
    vi.useFakeTimers();
    try {
      const first = issue();
      expect(() => ceremony.begin(pins, identity.privateKey())).toThrow(/pendiente/);
      vi.advanceTimersByTime(120000);
      expect(ceremony.current()).toBeNull();
      expect(issue().token).not.toBe(first.token);
      ceremony.cancel();
    } finally {
      vi.useRealTimers();
    }
  });
  it('guarda sólo un registro limitado tras las dos firmas y el consentimiento del host', async () => {
    const { token, challenge, proof } = issue();
    const confirm = vi.fn(async () => {
      expect(store.inspect(pins)).toBeNull();
      return true;
    });
    expect(
      await ceremony.finish(
        token,
        () => JSON.stringify(proof),
        () => pins,
        confirm,
      ),
    ).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
    const persisted = new AdminCutStore(directory, electron.safe).inspect(pins);
    expect(persisted).toEqual({
      matches: true,
      grant: {
        ...pins,
        role: 'cut_revoke',
        grantId: challenge.id,
        spki: proof.spki,
        credentialId: proof.credentialId,
      },
    });
    expect(
      await ceremony.finish(
        token,
        () => JSON.stringify(proof),
        () => pins,
        confirm,
      ),
    ).toBe(false);
    expect(() => ceremony.begin(pins, identity.privateKey())).toThrow(/ya tiene/);
    const file = join(
      directory,
      'remote-cut-credentials',
      readdirSync(join(directory, 'remote-cut-credentials'))[0]!,
    );
    const bytes = readFileSync(file);
    for (const text of [
      proof.spki,
      proof.credentialId,
      proof.pairSignature,
      challenge.getChallenge,
    ])
      expect(bytes.includes(Buffer.from(text))).toBe(false);
    writeFileSync(file, Buffer.from('corrupto'));
    expect(() => store.inspect(pins)).toThrow(/verificar/);
  });

  it.each([
    'factor sin UV',
    'firma del par alterada',
    'JSON inválido',
    'límite en bytes',
    'rechazo local',
  ])('consume el intento ante %s', async (kind) => {
    const { token, proof } = issue(kind !== 'factor sin UV');
    if (kind === 'firma del par alterada') proof.pairSignature = 'A'.repeat(86);
    const confirm = vi.fn(async () => kind !== 'rechazo local');
    const text =
      kind === 'JSON inválido'
        ? '{}x'
        : kind === 'límite en bytes'
          ? JSON.stringify(proof) + ' '.repeat(32768)
          : JSON.stringify(proof);
    expect(
      await ceremony.finish(
        token,
        () => text,
        () => pins,
        confirm,
      ),
    ).toBe(false);
    expect(confirm.mock.calls.length).toBe(kind === 'rechazo local' ? 1 : 0);
    expect(ceremony.current()).toBeNull();
    expect(store.inspect(pins)).toBeNull();
  });

  it.each([
    'veto',
    'reloj de pared',
    'reloj monotónico',
    'hostId',
    'peerId',
    'hostKey',
    'peerKey',
    'gatewayOrigin',
    'controllerOrigin',
  ])('recomprueba después del diálogo final: %s', async (kind) => {
    const { token, proof } = issue();
    let live: AdminEnrollmentPins | null = { ...pins };
    const yes = vi.fn(async () => {
      if (kind === 'veto') live = null;
      else if (kind === 'reloj de pared') wall += 120000;
      else if (kind === 'reloj monotónico') mono += 120000;
      else live = { ...pins, [kind]: 'cambio' };
      return true;
    });
    expect(
      await ceremony.finish(
        token,
        () => JSON.stringify(proof),
        () => live,
        yes,
      ),
    ).toBe(false);
    expect(yes).toHaveBeenCalledOnce();
    expect(store.inspect(pins)).toBeNull();
  });

  it('cancelar e iniciar otro intento no permite que un diálogo antiguo lo confirme ni lo consuma', async () => {
    const a = issue();
    let finish!: (allowed: boolean) => void;
    const yes = vi.fn(
      () =>
        new Promise<boolean>((ok) => {
          finish = ok;
        }),
    );
    const pending = ceremony.finish(
      a.token,
      () => JSON.stringify(a.proof),
      () => pins,
      yes,
    );
    await vi.waitFor(() => expect(yes).toHaveBeenCalledOnce());
    const noRead = vi.fn();
    expect(await ceremony.finish(a.token, noRead, () => pins, yes)).toBe(false);
    expect(noRead).not.toHaveBeenCalled();
    ceremony.cancel(a.token);
    const b = issue();
    finish(true);
    expect(await pending).toBe(false);
    expect(ceremony.current()?.token).toBe(b.token);
    expect(
      await ceremony.finish(
        b.token,
        () => JSON.stringify(b.proof),
        () => pins,
        async () => true,
      ),
    ).toBe(true);
  });

  it('aísla host, origen y par sin reemplazar una fila ni retirar otra credencial por nombre', async () => {
    const one = issue();
    await ceremony.finish(
      one.token,
      () => JSON.stringify(one.proof),
      () => pins,
      async () => true,
    );
    const grant = store.inspect(pins)!.grant;
    expect(() => store.save({ ...grant, grantId: randomUUID() }, pins)).toThrow(/ya hay/i);
    expect(() => store.save(grant, { ...pins, hostKey: pins.peerKey })).toThrow();
    expect(store.inspect({ ...pins, gatewayOrigin: 'https://segundo.example.test' })).toBeNull();
    expect(store.inspect({ ...pins, hostId: randomUUID() })).toBeNull();
    expect(store.inspect({ ...pins, hostKey: pins.peerKey })).toBeNull();
    expect(store.inspect({ ...pins, peerId: randomUUID() })).toBeNull();
    const rotated = { ...pins, peerKey: toBase64Url(generateIdentity().publicKey) };
    expect(store.inspect(rotated)?.matches).toBe(false);
    expect(() => ceremony.begin(rotated, identity.privateKey())).toThrow(/ya tiene/);
    expect(store.remove(rotated, randomUUID())).toBe(false);
    expect(store.inspect(pins)?.matches).toBe(true);
    expect(store.remove(rotated, grant.grantId)).toBe(true);
    expect(store.inspect(pins)).toBeNull();
  });
});

describe('entrega opcional por buzón cifrado', () => {
  function setupMailbox() {
    const host = new HostCutEnrollment(
      store,
      () => wall,
      () => mono,
      (t) => box.dismiss(t),
    );
    const box = new HostCutMailbox(host);
    const attempt = host.begin(pins, identity.privateKey());
    const port = {
      publishEnrollment: vi.fn(async (_peer: string, _offer: AdminEnrollmentOffer) => {}),
      readEnrollment: vi.fn<() => Promise<EnrollmentMailboxPacket | null>>(),
      clearEnrollment: vi.fn(async (_peer: string, _id: string) => {}),
    };
    const publish = () =>
      box.publish(attempt.token, attempt.challenge, identity.privateKey(), port, () => pins);
    const packet = async (uv = true) => {
      const offer = port.publishEnrollment.mock.calls[0]![1];
      return {
        id: attempt.challenge.id,
        expiresAt: attempt.challenge.expiresAt,
        challenge: offer,
        reply: await sealAdminEnrollmentResponse(offer, pins, response(attempt.challenge, uv)),
      };
    };
    return { host, box, attempt, port, publish, packet };
  }
  it.each([
    'id exterior',
    'plazo exterior',
    'otra oferta válida',
    'reto manipulado',
    'cifrado alterado',
    'otro pin local',
    'factor sin UV',
    'confirmación rechazada',
  ])('no registra una respuesta con %s', async (kind) => {
    const { host, box, attempt, port, publish, packet } = setupMailbox();
    expect(await publish()).toBe(true);
    const wire = await packet(kind !== 'factor sin UV');
    if (kind === 'id exterior') wire.id = randomUUID();
    if (kind === 'plazo exterior') wire.expiresAt += 1;
    if (kind === 'otra oferta válida')
      wire.challenge = (
        await createAdminEnrollmentOffer(attempt.challenge, identity.privateKey())
      ).offer;
    if (kind === 'reto manipulado')
      wire.challenge = {
        ...wire.challenge,
        challenge: { ...wire.challenge.challenge, peerId: randomUUID() },
      };
    if (kind === 'cifrado alterado') {
      const last = wire.reply.ciphertext[0];
      wire.reply = {
        ...wire.reply,
        ciphertext: (last === 'A' ? 'B' : 'A') + wire.reply.ciphertext.slice(1),
      };
    }
    port.readEnrollment.mockResolvedValue(wire);
    const consent = vi.fn(async () => kind !== 'confirmación rechazada');
    expect(
      await box.collect(
        attempt.token,
        () => (kind === 'otro pin local' ? { ...pins, peerKey: pins.hostKey } : pins),
        consent,
      ),
    ).toBe('invalid');
    expect(consent).toHaveBeenCalledTimes(kind === 'confirmación rechazada' ? 1 : 0);
    expect(port.readEnrollment).toHaveBeenCalledTimes(kind === 'otro pin local' ? 0 : 1);
    expect(store.inspect(pins)).toBeNull();
    host.cancel();
    expect(port.clearEnrollment).toHaveBeenCalledWith(pins.peerId, attempt.challenge.id);
  });
  it('la publicación tardía se retira por su ID tras cancelar; no destruye el nuevo intento', async () => {
    const { host, box, attempt, port, publish } = setupMailbox();
    let release!: () => void;
    port.publishEnrollment.mockImplementation(
      () =>
        new Promise<void>((ok) => {
          release = ok;
        }),
    );
    const delayed = publish();
    await vi.waitFor(() => expect(port.publishEnrollment).toHaveBeenCalledOnce());
    expect(box.ready(attempt.token)).toBe(false);
    expect(await publish()).toBe(false);
    host.cancel(attempt.token);
    expect(box.owns(attempt.token)).toBe(false);
    expect(port.clearEnrollment).toHaveBeenCalledTimes(1);
    const newer = host.begin(pins, identity.privateKey());
    release();
    expect(await delayed).toBe(false);
    expect(host.current()?.token).toBe(newer.token);
    expect(port.clearEnrollment.mock.calls).toEqual([
      [pins.peerId, attempt.challenge.id],
      [pins.peerId, attempt.challenge.id],
    ]);
    host.cancel();
  });
  it('ignora una lectura tardía y una simultánea incluso si el borrado remoto falla', async () => {
    const { host, box, attempt, port, publish, packet } = setupMailbox();
    await publish();
    const wire = await packet();
    let release!: (p: EnrollmentMailboxPacket) => void;
    port.readEnrollment.mockImplementation(
      () =>
        new Promise((ok) => {
          release = ok;
        }),
    );
    port.clearEnrollment.mockRejectedValue(Error('fuera de línea'));
    const consent = vi.fn(async () => true);
    const delayed = box.collect(attempt.token, () => pins, consent);
    expect(await box.collect(attempt.token, () => pins, consent)).toBe('invalid');
    expect(port.readEnrollment).toHaveBeenCalledOnce();
    host.cancel();
    release(wire);
    expect(await delayed).toBe('invalid');
    expect(consent).not.toHaveBeenCalled();
    expect(store.inspect(pins)).toBeNull();
  });
  it('expira y descarta el sobre aunque el menú permanezca cerrado', async () => {
    vi.useFakeTimers();
    try {
      const { host, box, attempt, port, publish } = setupMailbox();
      await publish();
      expect(box.ready(attempt.token)).toBe(true);
      vi.advanceTimersByTime(120000);
      expect(host.current()).toBeNull();
      expect(box.owns(attempt.token)).toBe(false);
      expect(port.clearEnrollment).toHaveBeenCalledOnce();
      expect(port.readEnrollment).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it('un fallo de lectura deja reintentar a petición del usuario; al fallar publicar no lo deja pendiente', async () => {
    const { host, box, attempt, port, publish } = setupMailbox();
    await publish();
    port.readEnrollment.mockRejectedValueOnce(Error('sin red')).mockResolvedValueOnce(null);
    const consent = vi.fn(async () => true);
    await expect(box.collect(attempt.token, () => pins, consent)).rejects.toThrow('sin red');
    expect(await box.collect(attempt.token, () => pins, consent)).toBe('waiting');
    expect(consent).not.toHaveBeenCalled();
    host.cancel();
    const next = setupMailbox();
    next.port.publishEnrollment.mockRejectedValueOnce(Error('sin red'));
    await expect(next.publish()).rejects.toThrow('sin red');
    expect(next.host.current()).toBeNull();
    expect(next.box.owns(next.attempt.token)).toBe(false);
  });
});

type Menu = { label: string; enabled?: boolean; click?: () => void; submenu?: Menu[] };
const pick = (menu: Menu[], label: string) => {
  const item = menu.find((m) => m.label === label);
  if (!item) throw Error(label);
  return item;
};

describe('alta real desde la bandeja con autenticador de prueba', () => {
  function setup() {
    const slot = new SessionHostSlot(),
      stop = vi.spyOn(slot, 'end'),
      report = vi.fn();
    const receiver = new AttendedReceiver(
      directory,
      () => ({ gatewayUrl: gateway, machineName: 'Casa' }),
      slot,
      {} as CaptureHostPort,
      report,
    );
    const menu = () => {
      receiver.showMenu();
      return pick(electron.build.mock.lastCall![0], 'Acreditación para cortes y revocaciones')
        .submenu!;
    };
    const before = readFileSync(remoteIdentityPath(directory, gateway));
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    return { receiver, menu, report, stop, fetch, before };
  }
  it('recorre la bandeja y el cliente firmado sin tocar el portapapeles ni el emparejamiento', async () => {
    const { menu, report, fetch, stop, before } = setup();
    electron.ask.mockResolvedValue({ response: 1 });
    let packet: EnrollmentMailboxPacket | null = null;
    const path = '/api/remote/enrollment/mailbox',
      ops: string[] = [],
      nonces = new Set<string>();
    fetch.mockImplementation(async (url: string, init: RequestInit) => {
      expect(url).toBe(gateway + path);
      expect(init.method).toBe('POST');
      expect(init.redirect).toBe('error');
      const h = new Headers(init.headers),
        raw = String(init.body),
        body = JSON.parse(raw);
      const signature = {
        deviceId: h.get('x-luxy-device'),
        nonce: h.get('x-luxy-nonce')!,
        timestamp: Number(h.get('x-luxy-timestamp')),
        signature: h.get('x-luxy-signature'),
      };
      expect(
        verifySignedRequest({
          headers: signature,
          method: 'POST',
          path,
          bodyHash: await hashBody(raw),
          publicKey: identity.publicKey(),
          nonceSeen: nonces.has(signature.nonce),
          revoked: false,
        }),
      ).toEqual({ ok: true, deviceId: pins.hostId });
      nonces.add(signature.nonce);
      ops.push(body.op);
      expect(body.peerDeviceId).toBe(pins.peerId);
      if (body.op === 'publish') {
        expect(body.id).toBe(body.challenge.challenge.id);
        expect(body.expiresAt).toBe(body.challenge.challenge.expiresAt);
        packet = { id: body.id, expiresAt: body.expiresAt, challenge: body.challenge, reply: null };
      }
      if (body.op === 'read') return Response.json({ packet });
      if (body.op === 'clear') {
        expect(body.id).toBe(packet!.id);
        packet = null;
      }
      return Response.json({ ok: true });
    });
    const start = () =>
      pick(pick(menu(), 'Iniciar alta por gateway para').submenu!, 'Controlador').click!();
    start();
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith(expect.stringContaining('Reto publicado')),
    );
    expect(ops).toEqual(['publish']);
    expect(electron.copy).not.toHaveBeenCalled();
    expect(pick(menu(), 'Importar respuesta del portapapeles…').enabled).toBe(false);
    const collect = () => pick(menu(), 'Recoger respuesta del gateway…').click!();
    collect();
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith(expect.stringContaining('Aún no hay respuesta')),
    );
    expect(ops).toEqual(['publish', 'read']);
    expect(electron.ask).toHaveBeenCalledTimes(1);
    const pending = packet as EnrollmentMailboxPacket | null;
    if (!pending) throw Error('faltó el paquete');
    const proof = response(pending.challenge.challenge);
    pending.reply = await sealAdminEnrollmentResponse(pending.challenge, pins, proof);
    expect(JSON.stringify(pending.reply)).not.toContain(proof.credentialId);
    collect();
    await vi.waitFor(() => expect(ops).toEqual(['publish', 'read', 'read', 'clear']));
    expect(electron.ask).toHaveBeenCalledTimes(2);
    expect(electron.paste).not.toHaveBeenCalled();
    expect(electron.copy).not.toHaveBeenCalled();
    expect(store.inspect(pins)?.grant.credentialId).toBe(proof.credentialId);
    expect(readFileSync(remoteIdentityPath(directory, gateway))).toEqual(before);
    expect(stop).not.toHaveBeenCalled();
  });
  it('al cerrar el host olvida el reto y envía el descarte sin esperar al gateway', async () => {
    const { menu, receiver, fetch, report } = setup();
    electron.ask.mockResolvedValue({ response: 1 });
    const ops: string[] = [];
    fetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const op = JSON.parse(String(init.body)).op;
      ops.push(op);
      if (op === 'clear') throw Error('sin red');
      return Response.json({ ok: true });
    });
    pick(pick(menu(), 'Iniciar alta por gateway para').submenu!, 'Controlador').click!();
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith(expect.stringContaining('Reto publicado')),
    );
    await receiver.stop('host_shutdown');
    expect(pick(menu(), 'Recoger respuesta del gateway…').enabled).toBe(false);
    await vi.waitFor(() => expect(ops).toEqual(['publish', 'clear']));
    expect(store.inspect(pins)).toBeNull();
  });
  it('inicia, importa una vez, confirma, consulta y retira; no altera los permisos ni abre una conexión', async () => {
    const { menu, report, fetch, stop, before } = setup();
    electron.ask.mockResolvedValue({ response: 1 });
    expect(pick(menu(), 'Importar respuesta del portapapeles…').enabled).toBe(false);
    pick(pick(menu(), 'Iniciar alta para').submenu!, 'Controlador').click!();
    await vi.waitFor(() => expect(electron.copy).toHaveBeenCalledOnce());
    const challenge = verifyAdminEnrollmentChallenge(
      JSON.parse(electron.copy.mock.calls[0]![0]),
      pins,
    );
    expect(challenge).not.toBeNull();
    electron.paste.mockReturnValue(JSON.stringify(response(challenge!)));
    pick(menu(), 'Importar respuesta del portapapeles…').click!();
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith(expect.stringContaining('guardada en este PC')),
    );
    expect(electron.paste).toHaveBeenCalledOnce();
    expect(store.inspect(pins)?.grant.grantId).toBe(challenge!.id);
    pick(pick(menu(), 'Consultar o retirar credencial').submenu!, 'Controlador').click!();
    await vi.waitFor(() => expect(store.inspect(pins)).toBeNull());
    expect(fetch).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    expect(readFileSync(remoteIdentityPath(directory, gateway))).toEqual(before);
  });
  it('el bloqueo y la cancelación invalidan los menús de una invitación y conservan el par', async () => {
    const { menu, receiver, fetch } = setup();
    electron.ask.mockResolvedValue({ response: 1 });
    pick(pick(menu(), 'Iniciar alta para').submenu!, 'Controlador').click!();
    await vi.waitFor(() => expect(electron.copy).toHaveBeenCalledOnce());
    const old = pick(menu(), 'Importar respuesta del portapapeles…');
    pick(menu(), 'Cancelar reto pendiente').click!();
    old.click!();
    expect(electron.paste).not.toHaveBeenCalled();
    pick(pick(menu(), 'Iniciar alta para').submenu!, 'Controlador').click!();
    await vi.waitFor(() => expect(electron.copy).toHaveBeenCalledTimes(2));
    const locked = pick(menu(), 'Importar respuesta del portapapeles…');
    receiver.lock();
    receiver.unlock();
    locked.click!();
    expect(electron.paste).not.toHaveBeenCalled();
    expect(pick(menu(), 'Importar respuesta del portapapeles…').enabled).toBe(false);
    expect(store.inspect(pins)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
