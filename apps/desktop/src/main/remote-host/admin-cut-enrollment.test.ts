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
