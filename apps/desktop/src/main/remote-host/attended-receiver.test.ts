import { describe, expect, it, vi } from 'vitest';
import type * as RemoteProtocol from '@luxy/remote-protocol';
import { SessionHostSlot, type CaptureHostPort } from './session-host.js';

const mock = vi.hoisted(() => ({
  menu: vi.fn(),
  ask: vi.fn(),
  access: vi.fn(),
  listen: vi.fn(),
  invite: vi.fn(),
  poll: vi.fn(),
  cancel: vi.fn(),
  clipboard: vi.fn(),
}));
const peers = ['primero', 'segundo'].map((name, n) => ({
  id: '00000000-0000-4000-8000-00000000000' + (n + 1),
  name,
  publicKey: 'fixture-' + n,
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
      return 'host';
    }
    setAccess = mock.access;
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
    findDevice(id: string) {
      return peers.find((p) => p.id === id) ?? null;
    }
    rememberHost() {}
    setPermissions() {}
  },
}));
vi.mock('../remote-pairing.js', () => ({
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
  },
}));
vi.mock('./session-indicator.js', () => ({ SessionIndicator: class {} }));
vi.mock('./input-backend-koffi.js', () => ({ createKoffiInputBackend: vi.fn() }));

import { AttendedReceiver } from './attended-receiver.js';

function setup(end: () => Promise<void>) {
  vi.clearAllMocks();
  mock.menu.mockReturnValue({ popup: vi.fn() });
  const slot = new SessionHostSlot();
  vi.spyOn(slot, 'end').mockImplementation(end);
  const receiver = new AttendedReceiver(
    '.',
    () => ({ gatewayUrl: 'https://test.invalid', machineName: 'test' }),
    slot,
    {} as CaptureHostPort,
    vi.fn(),
  );
  receiver.showMenu();
  return { receiver, menu: mock.menu.mock.lastCall![0] };
}

describe('cortes y consentimiento del receptor atendido', () => {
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
