import { describe, expect, it, vi } from 'vitest';
import type * as RemoteProtocol from '@luxy/remote-protocol';
import type * as PairingModule from '../remote-pairing.js';
import { generateIdentity, toBase64Url } from '@luxy/remote-crypto';
import { InputDispatcher } from './input-dispatcher.js';
import { SessionAudit } from './session-audit.js';
import { SessionHostSlot, type CaptureHostPort } from './session-host.js';

const mock = vi.hoisted(() => ({
  menu: vi.fn(),
  indicator: vi.fn<(cut: () => void) => void>(),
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
  open: vi.fn(),
  backend: vi.fn(),
}));
const hostKey = toBase64Url(generateIdentity().publicKey);
const peers = ['primero', 'segundo'].map((name, n) => ({
  id: '00000000-0000-4000-8000-00000000000' + (n + 1),
  name,
  publicKey: toBase64Url(generateIdentity().publicKey),
  revokedAt: null,
}));
vi.mock('electron', () => ({
  Menu: { buildFromTemplate: mock.menu },
  dialog: { showMessageBox: mock.ask },
  clipboard: { writeText: mock.clipboard },
  safeStorage: {},
}));
vi.mock('../remote-client.js', () => ({
  RemoteClient: class {
    adoptHostDeviceId() {}
    currentHostDeviceId() {
      return '11111111-1111-4111-8111-111111111111';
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
      return 'host';
    }
    activeDevices() {
      return peers;
    }
    listDevices() {
      return peers;
    }
    revokeDevice = mock.revokeLocal;
    publicKeyBase64() {
      return hostKey;
    }
    privateKey() {
      return new Uint8Array(32);
    }
    findDevice(id: string) {
      return peers.find((p) => p.id === id) ?? null;
    }
    rememberHost() {}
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
    constructor(cut: () => void) { mock.indicator(cut); }
    hide() {}
  },
}));
vi.mock('./input-backend-koffi.js', () => ({ createKoffiInputBackend: mock.backend }));

import { AttendedReceiver } from './attended-receiver.js';

function setup(
  end: () => Promise<void>,
  configured = true,
  getOrigin: () => string = () => 'https://test.invalid',
) {
  vi.clearAllMocks();
  mock.menu.mockReturnValue({ popup: vi.fn() });
  const slot = new SessionHostSlot();
  vi.spyOn(slot, 'end').mockImplementation(end);
  const audit = new SessionAudit('.');
  vi.spyOn(audit, 'record').mockImplementation(() => {});
  vi.spyOn(audit, 'read').mockReturnValue([]);
  const report = vi.fn();
  const receiver = new AttendedReceiver(
    '.',
    () => (configured ? { gatewayUrl: getOrigin(), machineName: 'test' } : null),
    slot,
    {} as CaptureHostPort,
    report,
    audit,
  );
  receiver.showMenu();
  return { receiver, menu: mock.menu.mock.lastCall![0], audit, slot, report };
}

describe('cortes y consentimiento del receptor atendido', () => {
  it('drena la entrada física de la sesión anterior y conserva sólo vista mientras siga pendiente', async () => {
    const { menu, audit } = setup(async () => {});
    const peer = peers[0]!;
    const choices: string[][] = [];
    mock.ask.mockImplementation(async (options: { title: string; buttons: string[] }) => {
      if (options.title === 'Permitir solicitudes') return { response: 2 };
      choices.push(options.buttons);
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
      menu[1].submenu[0].click();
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
    menu[1].submenu[0].click();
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
  it('el historial funciona sin cliente ni conexión', async () => {
    const { menu, audit } = setup(async () => {}, false);
    mock.ask.mockResolvedValue({ response: 0 });
    menu.find((item: { label: string }) => item.label.startsWith('Historial')).click();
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
      menu[3].submenu[0].click();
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
      receiver.showMenu();
      const refreshed = mock.menu.mock.lastCall![0];
      expect(refreshed[1].submenu.map((x: { label: string }) => x.label)).not.toContain(
        peers[0]!.name,
      );
      refreshed[3].submenu[0].click();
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
    menu[1].submenu[1].click();
    await vi.waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
    expect(slot.end).toHaveBeenCalledOnce();
    mock.ask.mockResolvedValue({ response: 1 });
    menu[3].submenu[0].click();
    await vi.waitFor(() => expect(audit.record).toHaveBeenCalledTimes(2));
    expect(slot.end).toHaveBeenCalledOnce();
    confirmListen({ response: 1 });
    await vi.waitFor(() => expect(mock.listen).toHaveBeenCalledOnce());
    menu[3].submenu[1].click();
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
    menu[3].submenu[0].click();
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
    menu[3].submenu[0].click();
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
    menu[1].submenu[0].click();
    menu[1].submenu[1].click();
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
    menu[0].click();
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
    receiver.showMenu();
    const newMenu = mock.menu.mock.lastCall![0];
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
