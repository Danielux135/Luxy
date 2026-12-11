import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { generateKeyPairSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type * as RemoteProtocol from '@luxy/remote-protocol';
import type * as PairingModule from '../remote-pairing.js';
import { generateIdentity, toBase64Url, signLocalCutReceipt, signSdp, verifyLocalCutReceipt } from '@luxy/remote-crypto';
import { InputDispatcher } from './input-dispatcher.js';
import { SessionAudit } from './session-audit.js';
import { HostStartupDiagnostics } from './startup-diagnostics.js';
import { SessionHostSlot, type CaptureHostPort } from './session-host.js';

const mock = vi.hoisted(() => ({
  menu: vi.fn(),
  indicator: vi.fn<(cut: () => void) => void>(),
  withdrawal: vi.fn<(withdraw: () => void) => void>(),
  hostId: '11111111-1111-4111-8111-111111111111',
  listGateway: vi.fn(),
  ask: vi.fn(),
  access: vi.fn(),
  listen: vi.fn(),
  invite: vi.fn(),
  poll: vi.fn(),
  cancel: vi.fn(),
  clipboard: vi.fn(),
  revokeLocal: vi.fn(),
  revokeGateway: vi.fn(),
  remembered: vi.fn(),
  activeDevices: vi.fn(),
  open: vi.fn(),
  backend: vi.fn(),
  chooseControl: vi.fn<(options: { peerName: string; signal: AbortSignal }) => Promise<'view' | 'reject' | 'control'>>(),
}));
const hostIdentity = generateIdentity();
const hostKey = toBase64Url(hostIdentity.publicKey);
const peerIdentities = ['primero', 'segundo'].map(name => ({ name, ...generateIdentity() }));
const peers = peerIdentities.map(({ name, publicKey }, n) => ({
  id: '00000000-0000-4000-8000-00000000000' + (n + 1),
  name,
  publicKey: toBase64Url(publicKey),
  revokedAt: null,
  permissions: ['view'],
}));
vi.mock('electron', () => ({
  Menu: { buildFromTemplate: mock.menu },
  app: { getPath: () => tmpdir() },
  dialog: { showMessageBox: mock.ask },
  clipboard: { writeText: mock.clipboard },
  safeStorage: {},
}));
vi.mock('../remote-client.js', () => ({
  RemoteClient: class {
    adoptHostDeviceId() {}
    currentHostDeviceId() {
      return mock.hostId;
    }
    listDevices = mock.listGateway;
    setAccess = mock.access;
    revokeDevice = mock.revokeGateway;
  },
}));
vi.mock('../remote-identity.js', () => ({
  remoteIdentityPath: () => '',
  RemoteIdentityStore: class {
    load() {}
    registeredHost() {
      return '11111111-1111-4111-8111-111111111111';
    }
    activeDevices = mock.activeDevices;
    listDevices() {
      return peers;
    }
    revokeDevice = mock.revokeLocal;
    publicKeyBase64() {
      return hostKey;
    }
    privateKey() {
      return hostIdentity.privateKey;
    }
    findDevice(id: string) {
      return peers.find((p) => p.id === id) ?? null;
    }
    rememberHost() {}
    rememberedAccess = mock.remembered;
    setPermissions() {}
  },
}));
vi.mock('../remote-pairing.js', async (original) => ({
  ...(await original<typeof PairingModule>()),
  PairingCoordinator: class {
    invite = mock.invite;
    poll = mock.poll;
    cancel = mock.cancel;
  },
}));
vi.mock('@luxy/remote-protocol', async (original) => ({
  ...(await original<typeof RemoteProtocol>()),
  GatewaySignalingTransport: class {
    listenRequests = mock.listen;
    open = mock.open;
  },
}));
vi.mock('./session-indicator.js', () => ({
  SessionIndicator: class {
    constructor(private readonly cut: () => void, private readonly active: (active: boolean) => void,
      withdraw?: () => void) {
      mock.indicator(cut);
      if (withdraw) mock.withdrawal(withdraw);
    }
    show() { this.active(true); }
    update() {}
    hide() { this.active(false); }
    menuItems() { return [{ label: 'Cortar sesión', click: this.cut }]; }
  },
}));
vi.mock('./input-backend-koffi.js', () => ({ createKoffiInputBackend: mock.backend }));
vi.mock('./local-control-confirmation.js', () => ({ chooseLocalControl: mock.chooseControl }));

import { AttendedReceiver } from './attended-receiver.js';

type TestMenuItem = { label?: string; click?: () => void; submenu?: TestMenuItem[] };

function clickMenu(menu: TestMenuItem[], label: string, child?: number) {
  const parent = menu.find((item) => item.label === label);
  const item = child === undefined ? parent : parent?.submenu?.[child];
  if (!item?.click) throw new Error('Falta la acción de menú: ' + label);
  item.click();
}

function setup(
  end: () => Promise<void>,
  configured = true,
  getOrigin: () => string = () => 'https://test.invalid',
  capture = {} as CaptureHostPort,
  diagnostics?: ConstructorParameters<typeof AttendedReceiver>[6],
  getDirectAddress?: ConstructorParameters<typeof AttendedReceiver>[7],
  prepareCapture?: ConstructorParameters<typeof AttendedReceiver>[9],
  rememberedDesktopReady: () => boolean = () => true,
) {
  vi.clearAllMocks();
  mock.menu.mockReturnValue({ popup: vi.fn() });
  mock.remembered.mockReturnValue(null);
  mock.activeDevices.mockReturnValue(peers);
  const slot = new SessionHostSlot();
  vi.spyOn(slot, 'end').mockImplementation(end);
  const audit = new SessionAudit('.');
  vi.spyOn(audit, 'record').mockImplementation(() => {});
  vi.spyOn(audit, 'read').mockReturnValue([]);
  const report = vi.fn();
  const active = vi.fn();
  const receiver = new AttendedReceiver(
    '.',
    () => (configured ? { gatewayUrl: getOrigin(), machineName: 'test' } : null),
    slot,
    capture,
    report,
    audit,
    diagnostics,
    getDirectAddress,
    undefined,
    prepareCapture,
    active,
    rememberedDesktopReady,
  );
  const menu = receiver.menuItems() as TestMenuItem[];
  expect(mock.menu).not.toHaveBeenCalled();
  return { receiver, menu, audit, slot, report, active };
}

describe('primer clic para recibir solicitudes', () => {
  it('muestra la elección antes de preparar la captura y protege el intento frente al segundo clic', async () => {
    let finish!: () => void;
    const preparation = new Promise<void>(resolve => { finish = resolve; });
    const prepare = vi.fn(() => preparation);
    const { menu, report } = setup(async () => {}, true, undefined, undefined, undefined, undefined, prepare);
    let choose!: (answer: { response: number }) => void;
    mock.ask.mockImplementationOnce(() => new Promise(resolve => { choose = resolve; }));
    mock.listen.mockResolvedValue({ close: vi.fn() });
    try {
      clickMenu(menu, 'Recibir solicitudes de', 0);
      await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Permitir solicitudes', defaultId: 0, cancelId: 0,
          detail: expect.stringContaining('para poder autorizar el ratón y el teclado') }),
      ));
      expect(prepare).not.toHaveBeenCalled();
      choose({ response: 1 });
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
      clickMenu(menu, 'Recibir solicitudes de', 0);
      expect(mock.ask).toHaveBeenCalledOnce();
      expect(mock.access).not.toHaveBeenCalled();
      expect(report).not.toHaveBeenCalledWith(expect.stringContaining('Esperando solicitudes'));
      finish();
      await vi.waitFor(() => expect(report).toHaveBeenCalledWith(expect.stringContaining('El permiso máximo permite ver la pantalla.')));
      expect(mock.listen).toHaveBeenCalledOnce();
      expect(mock.access).toHaveBeenCalledWith(peers[0]!.id, { permissions: ['view'] });
    } finally { finish(); choose?.({ response: 0 }); }
  });

  it('permite cancelar sin preparar Windows y vuelve a atender tras un error visible', async () => {
    const prepare = vi.fn(async () => { throw Error('Falló la prueba local de captura.'); });
    const { menu, report } = setup(async () => {}, true, undefined, undefined, undefined, undefined, prepare);
    mock.ask.mockResolvedValueOnce({ response: 0 }).mockResolvedValueOnce({ response: 1 });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
    expect(prepare).not.toHaveBeenCalled();
    expect(mock.listen).not.toHaveBeenCalled();
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith('Falló la prueba local de captura.'));
    expect(mock.access).not.toHaveBeenCalled();
    expect(mock.listen).not.toHaveBeenCalled();
    mock.ask.mockResolvedValueOnce({ response: 0 });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledTimes(3));
  });
});

describe('escucha recordada', () => {
  it('atiende al nuevo aparato aunque la consulta del aparato retirado siga pendiente', async () => {
    const { receiver } = setup(async () => {});
    const first = peers[0]!, second = peers[1]!;
    const saved = new Set([first.id, second.id]);
    mock.remembered.mockImplementation(id => saved.has(id) ? { grantId: id, permissions: ['view'] } : null);
    const close = vi.fn(async () => {});
    mock.listen.mockResolvedValue({ close });
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    mock.listGateway.mockImplementationOnce(() => new Promise<null>(resolve => { finishFirst = () => resolve(null); }));
    mock.listGateway.mockImplementationOnce(() => new Promise<null>(resolve => { finishSecond = () => resolve(null); }));
    const request = (listener: number, peerId: string) => mock.listen.mock.calls[listener]![0]({
      kind: 'session.request', from: peerId, ts: Date.now(), sessionId: crypto.randomUUID(),
      payload: { type: 'session.request', deviceId: peerId, requested: ['view'], mode: 'unattended' },
    });
    try {
      receiver.rememberedAccessChanged(first.id);
      await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
      request(0, first.id);
      expect(mock.listGateway).toHaveBeenCalledTimes(1);
      saved.delete(first.id);
      receiver.rememberedAccessChanged(first.id);
      await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
      receiver.rememberedAccessChanged(second.id);
      await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledTimes(2));
      request(1, second.id);
      expect(mock.listGateway).toHaveBeenCalledTimes(2);
      finishFirst();
      await new Promise(resolve => setImmediate(resolve));
      request(1, second.id);
      expect(mock.listGateway).toHaveBeenCalledTimes(2);
    } finally {
      await receiver.stop();
      finishFirst?.();
      finishSecond?.();
    }
  });

  it('abre sólo el buzón para un único aparato emparejado sin acceso recordado', async () => {
    const { receiver, slot } = setup(async () => {});
    mock.activeDevices.mockReturnValue([peers[0]]);
    mock.listen.mockResolvedValue({ close: vi.fn(async () => {}) });
    receiver.startRemembered();
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    expect(mock.access).not.toHaveBeenCalled();
    expect(mock.open).not.toHaveBeenCalled();
    expect(mock.ask).not.toHaveBeenCalled();
    expect(slot.activeIdFor(peers[0]!.id)).toBeFalsy();
    await receiver.stop();
    receiver.startRemembered();
    expect(mock.listen).toHaveBeenCalledOnce();
  });

  it('no rearma al arrancar ni reanudar hasta verificar el escritorio', async () => {
    let verified = false;
    const { receiver } = setup(async () => {}, true, undefined, undefined, undefined, undefined, undefined,
      () => verified);
    mock.remembered.mockImplementation(id => id === peers[0]!.id ? { permissions: ['view'] } : null);
    mock.listen.mockResolvedValue({ close: vi.fn(async () => {}) });
    receiver.startRemembered();
    receiver.lock('system_suspend');
    receiver.resume();
    await Promise.resolve();
    expect(mock.listen).not.toHaveBeenCalled();
    verified = true;
    receiver.resume();
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    await receiver.stop();
  });

  it('restaura sólo el buzón ya autorizado y conserva el emparejamiento si se corta', async () => {
    const prepare = vi.fn(async () => {});
    const { receiver, report } = setup(async () => {}, true, undefined, undefined, undefined, undefined, prepare);
    mock.remembered.mockImplementation(id => id === peers[0]!.id ? { permissions: ['view'] } : null);
    const close = vi.fn(async () => {});
    mock.listen.mockResolvedValue({ close });
    receiver.startRemembered();
    await vi.waitFor(() => expect(receiver.menuItems()).toContainEqual(
      expect.objectContaining({ label: 'Recibiendo solicitudes de primero', enabled: false }),
    ));
    expect(mock.listen).toHaveBeenCalledOnce();
    expect(mock.ask).not.toHaveBeenCalled();
    expect(mock.access).not.toHaveBeenCalled();
    expect(prepare).toHaveBeenCalledOnce();
    expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(mock.listen.mock.invocationCallOrder[0]!);
    expect(report).not.toHaveBeenCalled();
    receiver.rememberedAccessChanged(peers[0]!.id);
    expect(mock.listen).toHaveBeenCalledOnce();

    receiver.lock();
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    receiver.unlock();
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledTimes(2));
    await receiver.stop();
    receiver.unlock();
    await Promise.resolve();
    expect(mock.listen).toHaveBeenCalledTimes(2);
    expect(mock.access).not.toHaveBeenCalled();
    expect(mock.revokeLocal).not.toHaveBeenCalled();
  });

  it('muestra la ambigüedad y no cierra un buzón de otro aparato al retirarle su concesión', async () => {
    const { receiver } = setup(async () => {});
    mock.remembered.mockReturnValue({ permissions: ['view'] });
    const close = vi.fn(async () => {});
    mock.listen.mockResolvedValue({ close });
    receiver.startRemembered();
    expect(mock.listen).not.toHaveBeenCalled();
    expect(receiver.menuItems()).toContainEqual(expect.objectContaining({
      label: 'Hay varios aparatos emparejados. Elige de cuál recibir solicitudes.',
    }));
    receiver.rememberedAccessChanged(peers[1]!.id);
    await vi.waitFor(() => expect(receiver.menuItems()).toContainEqual(
      expect.objectContaining({ label: 'Recibiendo solicitudes de segundo' }),
    ));
    mock.remembered.mockImplementation(id => id === peers[1]!.id ? { permissions: ['view'] } : null);
    receiver.rememberedAccessChanged(peers[0]!.id);
    expect(close).not.toHaveBeenCalled();
    mock.remembered.mockReturnValue(null);
    receiver.rememberedAccessChanged(peers[1]!.id);
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(mock.listen).toHaveBeenCalledOnce();
  });
});

describe('acceso local al diagnóstico', () => {
  it('el menú concede archivos solo en la dirección elegida y lo registra en el historial', async () => {
    const { menu, audit } = setup(async () => {});
    mock.ask.mockResolvedValueOnce({ response: 1, checkboxChecked: true })
      .mockResolvedValueOnce({ response: 3 }) // techo local: ambos sentidos
      .mockResolvedValueOnce({ response: 1, checkboxChecked: true })
      .mockResolvedValueOnce({ response: 1 }); // solo recibir en casa
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.backend.mockResolvedValue({ ok: true, backend: {} });
    const send = vi.fn(async () => {});
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, send, close: async () => {} });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const peer = peers[0]!.id, sessionId = crypto.randomUUID();
    expect(mock.access).toHaveBeenCalledWith(peer, { permissions: ['view', 'file_receive', 'file_send'] });
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peer, ts: Date.now(), sessionId,
      payload: { type: 'session.request', mode: 'attended', deviceId: peer, requested: ['view','file_send','file_receive'] } });
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'session.accept', payload: { granted: ['view', 'file_receive'] },
    })));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ kind: 'allowed', files: ['file_receive'] }));
  });

  it('cierra sólo la ventana de permisos pendiente al bloquear Windows', async () => {
    const { receiver, menu, audit, slot } = setup(async () => {});
    vi.mocked(slot.end).mockRestore();
    mock.ask.mockResolvedValueOnce({ response: 1, checkboxChecked: true })
      .mockResolvedValueOnce({ response: 3 })
      .mockResolvedValueOnce({ response: 1, checkboxChecked: true })
      .mockImplementationOnce(({ signal }: { signal: AbortSignal }) => new Promise(resolve => {
        signal.addEventListener('abort', () => resolve({ response: 1 }), { once: true });
      }));
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.backend.mockResolvedValue({ ok: true, backend: {} });
    const send = vi.fn(async () => {});
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, send, close: async () => {} });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());

    const peer = peers[0]!.id, sessionId = crypto.randomUUID();
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peer, ts: Date.now(), sessionId,
      payload: { type: 'session.request', mode: 'attended', deviceId: peer, requested: ['view', 'file_receive'] } });
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledTimes(4));
    const consentSignal: AbortSignal = mock.ask.mock.calls[2]![0].signal;
    const filesSignal: AbortSignal = mock.ask.mock.calls[3]![0].signal;
    expect(filesSignal.aborted).toBe(false);

    receiver.lock();
    await vi.waitFor(() => expect(filesSignal.aborted).toBe(true));
    expect(consentSignal.aborted).toBe(false);
    await vi.waitFor(() => expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'ended', cause: 'system_lock' }),
    ));
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.accept' }));
  });

  it.each([true, false])('el botón consulta el informe sin abrir una sesión (configurada: %s)', async (configured) => {
    const diagnostics = {
      describe: vi.fn(async () => 'Primer fallo · accept_send_failed'),
      newAttempt: vi.fn(),
    };
    const { menu, report } = setup(async () => {}, configured, undefined, undefined, diagnostics);
    clickMenu(menu, 'Diagnóstico del último arranque…');
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith('Primer fallo · accept_send_failed'));
    expect(diagnostics.newAttempt).not.toHaveBeenCalled();
    expect(mock.open).not.toHaveBeenCalled();
    expect(mock.clipboard).not.toHaveBeenCalled();
  });

  it('tras aceptar la solicitud muestra desde el menú el arranque y el primer fallo de captura', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'luxy-receiver-trace-'));
    try {
      await writeFile(join(dir, 'luxy-remote-diagnostics-v1.flag'), 'luxy-remote-diagnostics-v1\n');
      const diagnostics = HostStartupDiagnostics.forPackage(true, dir, dir)!;
      const display = {
        id: '1', label: '', sourceId: 'pantalla de prueba', primary: true, rotation: 0,
        scaleFactor: 1, bounds: { x: 0, y: 0, width: 10, height: 10 }, physical: { x: 0, y: 0, width: 10, height: 10 },
      };
      const capture = {
        refreshDisplays: async () => [display], resolveSource: () => display,
        bindCaptureSession: vi.fn(), ensureWindow: vi.fn(async () => 49352 as const), send: vi.fn(), dispose: async () => {},
      };
      const getDirectAddress = vi.fn(async () => '82.12.34.56');
      const { receiver, menu, report, slot } = setup(async () => {}, true, undefined, capture, diagnostics, getDirectAddress);
      let decide: ((result: { response: number }) => void) | undefined;
      mock.ask.mockResolvedValueOnce({ response: 1 }).mockImplementationOnce(
        () => new Promise<{ response: number }>((resolve) => { decide = resolve; }),
      );
      mock.backend.mockResolvedValue({ ok: true, backend: {} });
      mock.listen.mockResolvedValue({ close: vi.fn() });
      const send = vi.fn(async () => {});
      mock.open.mockResolvedValue({
        closed: false, authorizationRemainingMs: () => 45000,
        subscribe: () => () => {}, send, close: async () => {},
      });

      clickMenu(menu, 'Recibir solicitudes de', 0);
      await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
      const peerId = peers[0]!.id, sessionId = crypto.randomUUID();
      mock.listen.mock.calls[0]![0]({
        kind: 'session.request', from: peerId, ts: Date.now(), sessionId,
        payload: { type: 'session.request', deviceId: peerId, requested: ['view'], mode: 'attended' },
      });
      await vi.waitFor(() => expect(decide).toBeTypeOf('function'));
      clickMenu(menu, 'Diagnóstico del último arranque…');
      await vi.waitFor(() => expect(report).toHaveBeenCalledWith('Todavía no se ha registrado un intento aceptado.'));
      expect(capture.send).not.toHaveBeenCalled();
      expect(getDirectAddress).not.toHaveBeenCalled();

      decide!({ response: 1 });
      await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'start', sessionId, diagnostics: true }),
      ));
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.accept', sessionId }));
      expect(getDirectAddress).toHaveBeenCalledOnce();
      expect(capture.ensureWindow).toHaveBeenCalledWith();
      await slot.handleCaptureMessage({ type: 'diagnostic', stage: 'display_requested' });
      await slot.handleCaptureMessage({ type: 'diagnostic', stage: 'display_denied' });
      await slot.handleCaptureMessage({ type: 'error', code: 'orden_fallida', detail: 'detalle privado de Windows' });

      clickMenu(receiver.menuItems() as TestMenuItem[], 'Diagnóstico del último arranque…');
      await vi.waitFor(() => expect(report.mock.lastCall?.[0]).toContain('display_denied'));
      const text = report.mock.lastCall![0] as string;
      expect(text).toMatch(/· allowed\n[\s\S]*· accept_sent\n[\s\S]*· capture_start_requested\n[\s\S]*· display_requested\nPrimer fallo · \+\d+ ms · display_denied$/);
      expect(text).not.toContain('direct_ipv4_port_ready');
      for (const privateValue of [peerId, sessionId, peers[0]!.name, 'detalle privado de Windows', '82.12.34.56']) {
        expect(text).not.toContain(privateValue);
      }
      await diagnostics.drain();
      const reopened = HostStartupDiagnostics.forPackage(true, dir, dir)!;
      expect(await reopened.describe()).toBe(text);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('la edición habitual deja fuera el botón de diagnóstico', () => {
    const { menu } = setup(async () => {});
    expect(menu.map(item => item.label)).not.toContain('Diagnóstico del último arranque…');
  });
});

describe('cortes y consentimiento del receptor atendido', () => {
  it.each([
    { max: 1, requested: ['view', 'control'], requestText: 'ver la pantalla y usar el ratón y el teclado',
      maxText: 'ver la pantalla', nextStep: 'cambia el permiso máximo' },
    { max: 2, requested: ['view'], requestText: 'ver la pantalla',
      maxText: 'ver la pantalla y usar el ratón y el teclado', nextStep: 'marca «Solicitar ratón y teclado» en el visor' },
  ])('explica por qué sólo se ofrece ver con máximo $max y solicitud $requested', async ({ max, requested, requestText, maxText, nextStep }) => {
    const { menu } = setup(async () => {});
    mock.ask.mockResolvedValueOnce({ response: max }).mockResolvedValue({ response: 0 });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.backend.mockResolvedValue({ ok: true, backend: {} });
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, send: async () => {}, close: async () => {} });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const peer = peers[0]!;
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peer.id, sessionId: crypto.randomUUID(), ts: Date.now(),
      payload: { type: 'session.request', deviceId: peer.id, mode: 'attended', requested } });
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Solicitud de Luxy Remote', buttons: ['Rechazar', 'Solo ver'], defaultId: 0, cancelId: 0,
    })));
    const { detail } = mock.ask.mock.calls.find(([value]) => value.title === 'Solicitud de Luxy Remote')![0];
    expect(detail).toContain('El visor solicita ' + requestText + '.');
    expect(detail).toContain('El permiso máximo de este aparato permite ' + maxText + '.');
    expect(detail).toContain(nextStep);
    expect(detail).not.toContain('pendiente liberar');
  });
  it.each([true, false])('explica el alcance de la confirmación local si Luxy está elevado (%s)', async hostElevated => {
    const { menu } = setup(async () => {});
    mock.ask.mockResolvedValueOnce({ response: 2 }).mockResolvedValue({ response: 0 });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.backend.mockResolvedValue({ ok: true, hostElevated, backend: {} });
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, send: async () => {}, close: async () => {} });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const peer=peers[0]!;
    mock.listen.mock.calls[0]![0]({kind:'session.request',from:peer.id,sessionId:crypto.randomUUID(),ts:Date.now(),
      payload:{type:'session.request',deviceId:peer.id,mode:'attended',requested:['view','control','audio']}});
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledWith(expect.objectContaining({ title:'Solicitud de Luxy Remote' })));
    const prompt=mock.ask.mock.calls.find(([value]) => value.title === 'Solicitud de Luxy Remote')![0];
    expect(prompt.detail.includes('como administrador')).toBe(hostElevated);
    expect(prompt.detail.includes('aplicaciones del escritorio abierto con los permisos de tu cuenta')).toBe(hostElevated);
    expect(prompt.buttons).toContain('Ver y controlar');
    expect(mock.chooseControl).not.toHaveBeenCalled();
  });
  it.each(['rechazado', 'vista', 'error', 'corte previo'] as const)('resuelve la elección local elevada en un solo diálogo de sesión (%s)', async outcome => {
    const { receiver, menu, slot, audit } = setup(async () => {});
    vi.mocked(slot.end).mockRestore();
    mock.ask.mockResolvedValue({ response: 2 });
    mock.backend.mockResolvedValue({ ok: true, hostElevated: true, backend: {} });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    const send = vi.fn(async () => {});
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, send, close: async () => {} });
    let finish!: (choice: 'view' | 'reject' | 'control') => void;
    mock.chooseControl.mockImplementationOnce(() => outcome === 'error'
      ? Promise.reject(new Error('Windows no está disponible')) : new Promise(resolve => { finish = resolve; }));
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const peer = peers[0]!, sessionId = crypto.randomUUID();
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peer.id, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peer.id, requested: ['view', 'control'], mode: 'attended' } });
    await vi.waitFor(() => expect(mock.chooseControl).toHaveBeenCalledOnce());
    const { peerName, signal } = mock.chooseControl.mock.calls[0]![0];
    expect(mock.ask).toHaveBeenCalledTimes(1); // Sólo la elección previa del techo.
    expect(peerName).toBe(peer.name);
    const allowed = mock.backend.mock.calls[0]![0] as () => boolean;
    expect(allowed()).toBe(false);
    if (outcome === 'corte previo') {
      receiver.lock();
      expect(signal.aborted).toBe(true);
      finish('control'); // Una respuesta tardía que ignora la cancelación no es válida.
      await vi.waitFor(() => expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ended', cause: 'system_lock' })));
      expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.accept' }));
    } else if (outcome === 'vista') {
      finish('view');
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({
        kind: 'session.accept', payload: { granted: ['view'] },
      })));
    } else {
      if (outcome === 'rechazado') finish('reject');
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.deny' })));
      expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.accept' }));
    }
    expect(allowed()).toBe(false);
    await receiver.stop();
  });
  it.each(['corte', 'caducidad', 'retirada'] as const)('liga el control elevado a la sesión firmada, lo pausa en la gestión y lo retira por %s', async ending => {
    const display = { id: '1', label: '', sourceId: 'test', primary: true, rotation: 0,
      scaleFactor: 1, bounds: { x: 0, y: 0, width: 10, height: 10 }, physical: { x: 0, y: 0, width: 10, height: 10 } };
    const capture = { refreshDisplays: async () => [display], resolveSource: () => display,
      bindCaptureSession: vi.fn(), ensureWindow: async () => {}, send: vi.fn(), dispose: async () => {} };
    const { receiver, menu, slot } = setup(async () => {}, true, undefined, capture);
    vi.mocked(slot.end).mockRestore();
    const adopted = vi.spyOn(slot, 'adopt');
    const subscribe = vi.fn<(handler: (message: RemoteProtocol.SignalingMessage) => void) => () => void>(() => () => {});
    let remaining = 45_000;
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => remaining,
      subscribe, close: async () => {}, send: async () => {} });
    mock.backend.mockResolvedValue({ ok: true, hostElevated: true, backend: {} });
    mock.ask.mockResolvedValue({ response: 2 });
    mock.chooseControl.mockResolvedValueOnce('control');
    mock.listen.mockResolvedValue({ close: vi.fn() });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const sessionId = crypto.randomUUID(), peerId = peers[0]!.id;
    const receive = mock.listen.mock.calls[0]![0];
    receive({ kind: 'session.request', from: peerId, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peerId, requested: ['view', 'control'], mode: 'attended' } });
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'start' })));
    const allowed = mock.backend.mock.calls[0]![0] as () => boolean;
    const host = adopted.mock.calls[0]![0];
    expect(allowed()).toBe(false);
    const sdp = 'v=0\r\na=fingerprint:sha-256 AA:BB:CC\r\n';
    await host.handleCaptureMessage({ type: 'offer', sdp });
    subscribe.mock.lastCall![0]({ kind: 'sdp.answer', from: peerId, ts: Date.now(), sessionId,
      payload: signSdp(peerIdentities[0]!.privateKey, 'answer', sessionId, sdp) });
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith({ type: 'answer', sdp }));
    expect(allowed()).toBe(false);
    await host.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
    expect(allowed()).toBe(true);
    let dismiss!: (value: { response: number }) => void;
    mock.ask.mockImplementationOnce(() => new Promise(resolve => { dismiss = resolve; }));
    clickMenu(receiver.menuItems() as TestMenuItem[], 'Revocar un aparato o reintentar', 1);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Revocar aparato' })));
    expect(allowed()).toBe(false);
    dismiss({ response: 0 });
    await vi.waitFor(() => expect(allowed()).toBe(true));
    const withdraw = mock.withdrawal.mock.calls[0]![0];
    if (ending === 'retirada') {
      withdraw();
      expect(allowed()).toBe(false);
      expect(host.snapshot()).toMatchObject({ state: 'active', granted: ['view'] });
    } else if (ending === 'caducidad') {
      remaining = 0;
      expect(allowed()).toBe(false); // Comprueba el siguiente lote sin esperar al vigilante.
      expect(host.snapshot()?.endCause).toBe('permission_expired');
    }
    const cut = host.cutFromIndicator();
    expect(allowed()).toBe(false);
    await cut;
    remaining = 45_000;
    mock.ask.mockResolvedValueOnce({ response: 1 });
    receive({ kind: 'session.request', from: peerId, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peerId, requested: ['view'], mode: 'attended' } });
    await vi.waitFor(() => expect(adopted).toHaveBeenCalledTimes(2));
    const nextWithdraw = vi.spyOn(adopted.mock.calls[1]![0], 'withdrawControl');
    withdraw();
    expect(nextWithdraw).not.toHaveBeenCalled();
    expect(mock.chooseControl).toHaveBeenCalledTimes(1);
    expect(allowed()).toBe(false);
    await receiver.stop();
  });
  it.each(['archivos', 'guardar', 'recordado'] as const)('excluye el control administrativo al pedir %s', async mode => {
    const { receiver, menu, slot } = setup(async () => {});
    vi.mocked(slot.end).mockRestore();
    const peer = peers[0]!, permissions = ['view', 'control'];
    const send = vi.fn(async () => {});
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, close: async () => {}, send });
    mock.backend.mockResolvedValue({ ok: true, hostElevated: true, backend: {} });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.ask.mockResolvedValueOnce({ response: 2, checkboxChecked: mode === 'archivos' });
    if (mode === 'archivos') {
      mock.ask.mockResolvedValueOnce({ response: 1 }); // Permitir recibir archivos en este PC.
      permissions.push('file_receive');
    }
    if (mode === 'recordado') {
      const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      mock.remembered.mockReturnValue({ grantId: crypto.randomUUID(), permissions,
        credentialId: 'YQ', spki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url') });
      mock.listGateway.mockResolvedValue({ self: { id: mock.hostId, publicKey: hostKey, revoked: false },
        devices: [{ ...peer, permissions, revoked: false, unattended: true, requireBiometrics: true }] });
    } else {
      mock.ask.mockResolvedValueOnce({ response: mode === 'guardar' ? 1 : 2, checkboxChecked: true });
      if (mode === 'archivos') mock.ask.mockResolvedValueOnce({ response: 1 });
    }
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const sessionId = crypto.randomUUID();
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peer.id, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peer.id, requested: permissions,
        mode: mode === 'recordado' ? 'unattended' : 'attended', ...(mode === 'guardar' ? { rememberable: true } : {}) } });
    try {
      if (mode === 'archivos') {
        await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({
          kind: 'session.accept', payload: { granted: ['view', 'file_receive'] },
        })));
      } else {
        await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.challenge',
          payload: expect.objectContaining({ ceiling: ['view'], mode: mode === 'guardar' ? 'enroll' : 'connect' }),
        })));
      }
      expect(mock.chooseControl).not.toHaveBeenCalled();
      if (mode === 'guardar') expect(mock.ask).toHaveBeenCalledWith(expect.objectContaining({
        checkboxLabel: 'Recordar este permiso', buttons: ['Rechazar', 'Solo ver'],
        detail: expect.stringContaining('solicita asistencia puntual'),
      }));
      expect(mock.backend.mock.calls[0]![0]()).toBe(false);
    } finally { await receiver.stop(); }
  });
  it.each(['reject', 'view', 'control'] as const)('respeta %s en la confirmación adicional de una sesión con sonido', async choice => {
    const { receiver, menu, slot } = setup(async () => {});
    vi.mocked(slot.end).mockRestore();
    const send = vi.fn(async () => {});
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {}, close: async () => {}, send });
    mock.backend.mockResolvedValue({ ok: true, hostElevated: true, backend: {} });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.ask.mockResolvedValue({ response: 4 });
    mock.chooseControl.mockResolvedValueOnce(choice);
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const peer = peers[0]!, sessionId = crypto.randomUUID();
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peer.id, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peer.id, requested: ['view', 'control', 'audio'], mode: 'attended' } });
    try {
      if (choice === 'reject') {
        await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.deny' })));
        expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.accept' }));
      } else {
        await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.accept',
          payload: { granted: choice === 'view' ? ['view'] : ['view', 'control', 'audio'] },
        })));
      }
      expect(mock.chooseControl).toHaveBeenCalledOnce();
    } finally { await receiver.stop(); }
  });
  it('drena la entrada física de la sesión anterior y conserva sólo vista mientras siga pendiente', async () => {
    const { menu, audit } = setup(async () => {});
    const peer = peers[0]!;
    const choices: string[][] = [];
    const details: string[] = [];
    mock.ask.mockImplementation(async (options: { title: string; buttons: string[]; detail: string }) => {
      if (options.title === 'Permitir solicitudes') return { response: 2 };
      choices.push(options.buttons);
      details.push(options.detail);
      return { response: choices.length === 2 ? 1 : 0 };
    });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.backend.mockResolvedValue({ ok: true, backend: {} });
    mock.open.mockImplementation(async () => ({
      closed: false,
      authorizationRemainingMs: () => Infinity,
      subscribe: () => () => {},
      send: async () => {},
      close: async () => {},
    }));
    const dispatchers = new Set<InputDispatcher>();
    let pending = false;
    let windowsAllowsRelease = false;
    const release = vi.spyOn(InputDispatcher.prototype, 'releaseAll').mockImplementation(function (
      this: InputDispatcher,
    ) {
      dispatchers.add(this);
      if (dispatchers.size === 1 && windowsAllowsRelease) pending = false;
    });
    const count = vi.spyOn(InputDispatcher.prototype, 'pressedCount').mockImplementation(function (
      this: InputDispatcher,
    ) {
      return dispatchers.has(this) && dispatchers.size === 1 && pending ? 1 : 0;
    });
    const resets = vi.spyOn(InputDispatcher.prototype, 'updateDisplays');
    try {
      clickMenu(menu, 'Recibir solicitudes de', 0);
      await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
      const receive = mock.listen.mock.calls[0]![0];
      for (let i = 1; i <= 3; i++) {
        if (i === 2) pending = true;
        if (i === 3) windowsAllowsRelease = true;
        const sessionId = '22222222-2222-4222-8222-22222222222' + i;
        receive({
          kind: 'session.request',
          from: peer.id,
          ts: Date.now(),
          sessionId,
          payload: {
            type: 'session.request',
            deviceId: peer.id,
            requested: ['view', 'control'],
            mode: 'attended',
          },
        });
        await vi.waitFor(() =>
          expect(audit.record).toHaveBeenCalledWith(
            expect.objectContaining({ kind: 'ended', sessionId }),
          ),
        );
      }
      expect(choices).toEqual([
        ['Rechazar', 'Solo ver', 'Ver y controlar'],
        ['Rechazar', 'Solo ver'],
        ['Rechazar', 'Solo ver', 'Ver y controlar'],
      ]);
      expect(details.map(detail => detail.includes('pendiente liberar una tecla o un botón'))).toEqual([false, true, false]);
      expect(details[1]).toContain('El visor solicita ver la pantalla y usar el ratón y el teclado.');
      expect(details[1]).toContain('El permiso máximo de este aparato permite ver la pantalla y usar el ratón y el teclado.');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'allowed', permission: 'view' }),
      );
      expect(mock.backend).toHaveBeenCalledOnce();
      expect(dispatchers.size).toBe(1);
      expect(resets.mock.calls.filter(([displays]) => displays.length === 0)).toHaveLength(3);
    } finally {
      release.mockRestore();
      count.mockRestore();
      resets.mockRestore();
    }
  });
  it('Cortar desde la bandeja limpia el aviso y firma el resultado aunque la red no confirme el fin', async () => {
    const display = { id: '1', label: '', sourceId: 'test', primary: true, rotation: 0,
      scaleFactor: 1, bounds: { x: 0, y: 0, width: 10, height: 10 }, physical: { x: 0, y: 0, width: 10, height: 10 } };
    const capture = { refreshDisplays: async () => [display], resolveSource: () => display,
      bindCaptureSession: vi.fn(), ensureWindow: async () => {}, send: vi.fn(), dispose: async () => {} };
    const { receiver, menu, audit, slot, active } = setup(async () => {}, true, undefined, capture);
    const adopted = vi.spyOn(slot, 'adopt');
    const sessionId = crypto.randomUUID(), peerId = peers[0]!.id;
    const subscribe = vi.fn<(handler: (message: RemoteProtocol.SignalingMessage) => void) => () => void>(() => () => {});
    let resume!: () => void;
    mock.open.mockResolvedValue({ closed: false, authorizationRemainingMs: () => 45_000,
      subscribe, close: async () => {},
      send: (message: { kind: string }) => message.kind === 'session.end' ? new Promise<void>(resolve => { resume = resolve; }) : Promise.resolve(),
    });
    mock.backend.mockResolvedValue({ ok: true, backend: {} });
    mock.ask.mockResolvedValue({ response: 1 });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    mock.listen.mock.calls[0]![0]({ kind: 'session.request', from: peerId, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peerId, requested: ['view'], mode: 'attended' } });
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'start' })));
    const host = adopted.mock.calls[0]![0];
    const sdp = 'v=0\r\na=fingerprint:sha-256 AA:BB:CC\r\n';
    await host.handleCaptureMessage({ type: 'offer', sdp });
    subscribe.mock.lastCall![0]({ kind: 'sdp.answer', from: peerId, ts: Date.now(), sessionId,
      payload: signSdp(peerIdentities[0]!.privateKey, 'answer', sessionId, sdp) });
    await vi.waitFor(() => expect(capture.send).toHaveBeenCalledWith({ type: 'answer', sdp }));
    await host.handleCaptureMessage({ type: 'state', state: 'connected', detail: '' });
    expect(active.mock.calls).toEqual([[true]]);
    clickMenu(receiver.menuItems() as TestMenuItem[], 'Cortar sesión');
    try {
      await vi.waitFor(() => expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ kind: 'cleanup', receipt: expect.any(Object) })));
      expect(active.mock.calls).toEqual([[true], [false]]);
      expect(receiver.menuItems().some(item => item.label === 'Cortar sesión')).toBe(false);
      const event = vi.mocked(audit.record).mock.calls.map(call => call[0]).find(e => e.kind === 'cleanup');
      expect(event?.kind === 'cleanup' && verifyLocalCutReceipt(event.receipt, {
        hostKey: hostIdentity.publicKey, hostId: mock.hostId, peerId, sessionId,
      })).toMatchObject({ capture: 'closed', input: 'no_control' });
    } finally { resume?.(); }
  });
  it('un corte atrasado del indicador de A conserva B y el botón de B puede cortarla', async () => {
    const { menu, audit, slot } = setup(async () => {});
    vi.mocked(slot.end).mockRestore();
    const adopted = vi.spyOn(slot, 'adopt');
    const peer = peers[0]!;
    mock.ask.mockResolvedValue({ response: 1 });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.backend.mockResolvedValue({ ok: true, backend: {} });
    let finishOpen!: () => void;
    mock.open.mockRejectedValueOnce(Error('fin de la primera sesión')).mockImplementationOnce(
      () => new Promise((_, reject) => { finishOpen = () => reject(Error('canal cerrado')); }),
    );
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    const receive = mock.listen.mock.calls[0]![0];
    const open = (sessionId: string) => receive({
      kind: 'session.request', from: peer.id, ts: Date.now(), sessionId,
      payload: { type: 'session.request', deviceId: peer.id, requested: ['view'], mode: 'attended' },
    });
    const first = crypto.randomUUID(), second = crypto.randomUUID();
    open(first);
    await vi.waitFor(() => expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ended', sessionId: first })));
    open(second);
    await vi.waitFor(() => expect(mock.open).toHaveBeenCalledTimes(2));
    try {
      const host = adopted.mock.calls[1]![0];
      const [oldButton, currentButton] = mock.indicator.mock.calls;
      oldButton![0]();
      expect(host.snapshot()?.state).not.toBe('ended');
      currentButton![0]();
      expect(host.snapshot()).toMatchObject({ state: 'ended', endCause: 'user_ended_local' });
      currentButton![0]();
      const ends = vi.mocked(audit.record).mock.calls.filter(([event]) => event.kind === 'ended' && event.sessionId === second);
      expect(ends).toHaveLength(1);
    } finally {
      finishOpen();
    }
  });
  it.each(['origen', 'host', 'clave'] as const)('una revocación confirmada con otro %s conserva el par y la sesión', async change => {
    let origin = 'https://a.invalid';
    const { menu, audit, slot } = setup(async () => {}, true, () => origin);
    let answer!: (result: { response: number }) => void;
    mock.ask.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    clickMenu(menu, 'Revocar un aparato o reintentar', 0);
    const previous = peers[0]!;
    const initialHost = mock.hostId;
    try {
      if (change === 'origen') origin = 'https://b.invalid';
      if (change === 'host') mock.hostId = crypto.randomUUID();
      if (change === 'clave') peers[0] = { ...previous, publicKey: peers[1]!.publicKey };
      answer({ response: 1 });
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(mock.revokeLocal).not.toHaveBeenCalled();
      expect(mock.revokeGateway).not.toHaveBeenCalled();
      expect(slot.end).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    } finally {
      mock.hostId = initialHost;
      peers[0] = previous;
    }
  });
  it('descarta un permiso concedido después de cambiar de origen, incluso antes de refrescar el menú', async () => {
    let origin = 'https://a.invalid';
    const { menu } = setup(async () => {}, true, () => origin);
    let answer!: (result: { response: number }) => void;
    mock.ask.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    clickMenu(menu, 'Recibir solicitudes de', 0);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalled());
    origin = 'https://b.invalid';
    answer({ response: 2 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(mock.access).not.toHaveBeenCalled();
    expect(mock.listen).not.toHaveBeenCalled();
  });
  it('el historial copia sólo el recibo elegido sin red y no produce uno para eventos históricos', async () => {
    const { menu, audit } = setup(async () => {}, false);
    const receipts = [1, 2].map(at => signLocalCutReceipt({
      hostId: mock.hostId, peerId: peers[0]!.id, sessionId: crypto.randomUUID(), at, input: 'pending', capture: 'unknown',
    }, hostIdentity.privateKey));
    vi.mocked(audit.read).mockReturnValueOnce([
      { at: 0, event: { kind: 'cleanup', input: 'clear', capture: 'closed', deviceId: peers[0]!.id, sessionId: crypto.randomUUID() } },
      ...receipts.map(receipt => ({ at: receipt.at, event: {
        kind: 'cleanup' as const, input: receipt.input, capture: receipt.capture, deviceId: receipt.peerId, sessionId: receipt.sessionId, receipt,
      } })),
    ]);
    mock.ask.mockResolvedValue({ response: 1 });
    clickMenu(menu, 'Historial local de Remote…');
    await vi.waitFor(() => expect(mock.menu).toHaveBeenCalledOnce());
    const choices = mock.menu.mock.lastCall![0];
    expect(choices).toHaveLength(2);
    expect(mock.clipboard).not.toHaveBeenCalled();
    choices[1].click();
    expect(mock.clipboard.mock.calls).toEqual([[JSON.stringify(receipts[0])]]);
    expect(mock.listen).not.toHaveBeenCalled();
  });
  it('el historial funciona sin cliente ni conexión', async () => {
    const { menu, audit, report } = setup(async () => {}, false);
    expect(menu.map((item) => item.label)).toEqual(['Historial local de Remote…', 'Estado de Remote…']);
    clickMenu(menu, 'Estado de Remote…');
    expect(report).toHaveBeenCalledWith('Configura el gateway de Luxy antes de abrir Remote.');
    mock.ask.mockResolvedValue({ response: 0 });
    clickMenu(menu, 'Historial local de Remote…');
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledTimes(1));
    expect(audit.read).toHaveBeenCalledOnce();
    expect(mock.listen).not.toHaveBeenCalled();
  });

  it.each(['local', 'gateway'] as const)(
    'corta y permite reintentar si falla %s',
    async (failure) => {
      const { receiver, menu, audit, slot, report } = setup(async () => {});
      mock.ask.mockResolvedValue({ response: 1 });
      mock.revokeLocal.mockReturnValue(true);
      mock.revokeGateway.mockResolvedValue({ revoked: true });
      if (failure === 'local')
        mock.revokeLocal.mockImplementationOnce(() => {
          throw Error('disco');
        });
      else mock.revokeGateway.mockRejectedValueOnce(Error('gateway'));
      clickMenu(menu, 'Revocar un aparato o reintentar', 0);
      await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());
      expect(slot.end).toHaveBeenCalledWith('device_revoked', 'device_revoked');
      expect(mock.revokeLocal).toHaveBeenCalledWith(peers[0]!.id);
      expect(mock.revokeGateway).toHaveBeenCalledWith(peers[0]!.id);
      expect(audit.record).toHaveBeenCalledWith({
        kind: 'revocation',
        deviceId: peers[0]!.id,
        sessionId: null,
        local: failure !== 'local',
        gateway: failure !== 'gateway',
      });
      const refreshed = receiver.menuItems() as TestMenuItem[];
      const receive = refreshed.find((item) => item.label === 'Recibir solicitudes de');
      expect(receive!.submenu!.map((item) => item.label)).not.toContain(
        peers[0]!.name,
      );
      clickMenu(refreshed, 'Revocar un aparato o reintentar', 0);
      await vi.waitFor(() =>
        expect(audit.record).toHaveBeenLastCalledWith({
          kind: 'revocation',
          deviceId: peers[0]!.id,
          sessionId: null,
          local: true,
          gateway: true,
        }),
      );
    },
  );

  it.each(['system_lock', 'system_suspend'] as const)('distingue %s en el corte local', (cause) => {
    const { receiver, slot } = setup(async () => {});
    receiver.lock(cause);
    expect(slot.end).toHaveBeenCalledWith('user_ended_local', cause);
  });

  it('revocar A preserva la escucha de B incluso con su confirmación todavía en vuelo', async () => {
    const { menu, slot, audit } = setup(async () => {});
    let confirmListen!: (result: { response: number }) => void;
    mock.ask.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          confirmListen = resolve;
        }),
    );
    mock.listen.mockResolvedValue({ close: vi.fn() });
    mock.revokeLocal.mockReturnValue(true);
    mock.revokeGateway.mockResolvedValue({ revoked: true });
    clickMenu(menu, 'Recibir solicitudes de', 1);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
    expect(slot.end).toHaveBeenCalledOnce();
    mock.ask.mockResolvedValue({ response: 1 });
    clickMenu(menu, 'Revocar un aparato o reintentar', 0);
    await vi.waitFor(() => expect(audit.record).toHaveBeenCalledTimes(2));
    expect(slot.end).toHaveBeenCalledOnce();
    confirmListen({ response: 1 });
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    clickMenu(menu, 'Revocar un aparato o reintentar', 1);
    await vi.waitFor(() => expect(audit.record).toHaveBeenCalledTimes(4));
    expect(slot.end).toHaveBeenLastCalledWith('device_revoked', 'device_revoked');
  });

  it('registra el veto de la sesión afectada antes de recibir respuesta del gateway', async () => {
    const { menu, audit, slot } = setup(async () => {});
    const id = peers[0]!.id;
    const sessionId = '44444444-4444-4444-8444-444444444444';
    let active: string | null = sessionId;
    vi.spyOn(slot, 'activeIdFor').mockImplementation((deviceId) => deviceId === id ? active : null);
    mock.ask.mockResolvedValue({ response: 1 });
    mock.revokeLocal.mockReturnValue(true);
    let finish!: (v: unknown) => void;
    mock.revokeGateway.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    clickMenu(menu, 'Revocar un aparato o reintentar', 0);
    await vi.waitFor(() => expect(audit.record).toHaveBeenCalledWith({ kind: 'revocation_veto', deviceId: id, sessionId }));
    expect(slot.end).toHaveBeenCalledWith('device_revoked', 'device_revoked');
    expect(audit.record).toHaveBeenCalledOnce();
    active = null;
    finish({ revoked: true });
    await vi.waitFor(() => expect(audit.record).toHaveBeenLastCalledWith({
      kind: 'revocation', deviceId: id, sessionId, local: true, gateway: true,
    }));
  });

  it('el registro confirmado en el gateway aparece aunque siga en curso la limpieza de la sesión', async () => {
    let finish!: () => void;
    const { menu, audit } = setup(() => new Promise(resolve => { finish = resolve; }));
    mock.ask.mockResolvedValue({ response: 1 });
    mock.revokeLocal.mockReturnValue(true);
    mock.revokeGateway.mockResolvedValue({ revoked: true });
    clickMenu(menu, 'Revocar un aparato o reintentar', 0);
    await vi.waitFor(() => expect(audit.record).toHaveBeenLastCalledWith({
      kind: 'revocation', deviceId: peers[0]!.id, sessionId: null, local: true, gateway: true,
    }));
    expect(audit.record).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'cleanup' }));
    finish();
  });
  it('sólo escucha la última selección si dos cortes de la bandeja están en vuelo', async () => {
    let release!: () => void;
    const blocker = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { menu } = setup(() => blocker);
    mock.ask.mockResolvedValue({ response: 1 });
    mock.listen.mockResolvedValue({ close: vi.fn() });
    clickMenu(menu, 'Recibir solicitudes de', 0);
    clickMenu(menu, 'Recibir solicitudes de', 1);
    release();
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalled());
    expect(mock.ask).toHaveBeenCalledTimes(1);
    expect(mock.access.mock.calls.map((call) => call[0])).toEqual([peers[1]!.id]);
    expect(mock.listen).toHaveBeenCalledTimes(1);
  });

  it('cancela el anclaje antes de que vuelva una consulta de emparejamiento pendiente', async () => {
    const { receiver, menu } = setup(async () => {});
    mock.ask.mockResolvedValue({ response: 1 });
    mock.invite.mockResolvedValue({
      code: '12345678',
      qrPayload: 'fixture',
      expiresAt: Date.now() + 60000,
    });
    let release!: (value: unknown) => void;
    mock.poll.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    clickMenu(menu, 'Emparejar un aparato…');
    await vi.waitFor(() => expect(mock.poll).toHaveBeenCalled());
    await receiver.stop();
    expect(mock.cancel).toHaveBeenCalledTimes(1);
    release({ state: 'rejected' });
  });
});

describe('comprobación voluntaria de aparatos desde la bandeja', () => {
  const self = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'PC',
    publicKey: hostKey,
    revoked: false,
  };
  const devices = peers.map((peer) => ({ ...peer, revoked: false }));
  const directory = { self, devices };
  const action = (menu: Array<{ label?: string; click?: () => void }>) => {
    const item = menu.find((entry) => entry.label === 'Comprobar aparatos con el gateway…');
    expect(item).toBeDefined();
    item!.click!();
  };
  const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

  it('consulta sólo al pulsar, informa con el nombre local y ofrece el corte ya existente sin ejecutarlo', async () => {
    const { menu, slot } = setup(async () => {});
    mock.listGateway.mockResolvedValue({
      self,
      devices: [{ ...devices[0], name: 'NO_PUBLICAR', revoked: true }, devices[1]],
    });
    mock.ask.mockResolvedValue({ response: 0 });
    expect(mock.listGateway).not.toHaveBeenCalled();
    action(menu);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
    const options = mock.ask.mock.calls[0]![0];
    expect(options.detail).toContain('primero');
    expect(options.detail).toContain('Cortar y dejar de recibir');
    expect(options.detail).toContain('Revocar un aparato o reintentar');
    expect(options.detail).not.toContain('NO_PUBLICAR');
    expect(options.detail).not.toContain(hostKey);
    expect(options.detail).not.toContain(peers[0]!.publicKey);
    expect(options.buttons).toEqual(['Cerrar']);
    for (const change of [
      mock.revokeLocal,
      mock.revokeGateway,
      mock.access,
      mock.listen,
      slot.end,
    ]) {
      expect(change).not.toHaveBeenCalled();
    }
  });

  it('da orientación para reintentar sin divulgar el error devuelto y distingue un listado inválido', async () => {
    const { menu, report } = setup(async () => {});
    mock.listGateway
      .mockRejectedValueOnce(new Error('NO_PUBLICAR'))
      .mockResolvedValueOnce({ ...directory, self: { ...self, publicKey: peers[0]!.publicKey } });
    action(menu);
    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());
    expect(report.mock.calls[0]![0]).toMatch(/conexión.*gateway.*Comprobar aparatos/);
    expect(report.mock.calls[0]![0]).not.toContain('NO_PUBLICAR');
    action(menu);
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(2));
    expect(report.mock.calls[1]![0]).toContain('no permite verificar');
    expect(mock.ask).not.toHaveBeenCalled();
  });

  it('conserva sólo la respuesta de la consulta más reciente aunque la anterior termine después', async () => {
    const { menu, report } = setup(async () => {});
    let reject!: (reason: Error) => void;
    mock.listGateway
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, fail) => {
            reject = fail;
          }),
      )
      .mockResolvedValueOnce(directory);
    action(menu);
    action(menu);
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith(expect.stringContaining('coinciden')),
    );
    reject(new Error('consulta anterior'));
    await settled();
    expect(report).toHaveBeenCalledOnce();
    expect(mock.ask).not.toHaveBeenCalled();
  });

  it('una acción de menú antigua tras cambiar de gateway no consulta ni cancela una nueva consulta', async () => {
    let origin = 'https://test.invalid';
    const {
      menu: oldMenu,
      receiver,
      report,
    } = setup(
      async () => {},
      true,
      () => origin,
    );
    origin = 'https://nuevo.invalid';
    await receiver.changedConfig();
    const newMenu = receiver.menuItems() as TestMenuItem[];
    let finish!: (v: unknown) => void;
    mock.listGateway.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    action(newMenu);
    action(oldMenu);
    expect(mock.listGateway).toHaveBeenCalledOnce();
    finish(directory);
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith(expect.stringContaining('coinciden')),
    );
  });

  it('descarta una respuesta en vuelo cuando cambia el origen incluso antes de reconstruir el menú', async () => {
    let origin = 'https://test.invalid';
    const { menu, report } = setup(
      async () => {},
      true,
      () => origin,
    );
    let finish!: (v: unknown) => void;
    mock.listGateway.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    action(menu);
    origin = 'https://nuevo.invalid';
    finish(directory);
    await settled();
    expect(report).not.toHaveBeenCalled();
    expect(mock.ask).not.toHaveBeenCalled();
  });

  it('descarta la consulta pendiente si se corta la escucha sin cambiar de origen', async () => {
    const { receiver, menu, report } = setup(async () => {});
    let finish!: (v: unknown) => void;
    mock.listGateway.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    action(menu);
    await receiver.stop();
    finish(directory);
    await settled();
    expect(report).not.toHaveBeenCalled();
    expect(mock.ask).not.toHaveBeenCalled();
  });

  it('un cambio de origen cierra el recorrido entre páginas antes de mostrar más datos', async () => {
    let origin = 'https://test.invalid';
    const { menu, report } = setup(
      async () => {},
      true,
      () => origin,
    );
    const unknown = Array.from({ length: 5 }, () => ({
      id: crypto.randomUUID(),
      publicKey: toBase64Url(generateIdentity().publicKey),
      name: 'NO_PUBLICAR',
      revoked: false,
    }));
    mock.listGateway.mockResolvedValueOnce({ self, devices: [...devices, ...unknown] });
    let next!: (v: { response: number }) => void;
    mock.ask.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          next = resolve;
        }),
    );
    action(menu);
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
    expect(mock.ask.mock.calls[0]![0].buttons).toEqual(['Cerrar', 'Siguientes']);
    expect(mock.ask.mock.calls[0]![0].detail).not.toContain('NO_PUBLICAR');
    origin = 'https://nuevo.invalid';
    next({ response: 1 });
    await settled();
    expect(mock.ask).toHaveBeenCalledOnce();
    expect(report).not.toHaveBeenCalled();
  });
});
