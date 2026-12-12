import type { MenuItemConstructorOptions, Rectangle } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LuxyTray } from './tray.js';

const electron = vi.hoisted(() => ({
  listeners: new Map<string, (event: object, bounds: Rectangle) => void>(),
  setImage: vi.fn(),
  setToolTip: vi.fn(),
  createFromBuffer: vi.fn(),
  setContextMenu: vi.fn(),
  popUpContextMenu: vi.fn(),
  balloon: vi.fn(),
  toastSupported: vi.fn(),
  showToast: vi.fn(),
  destroy: vi.fn(),
  build: vi.fn((items: MenuItemConstructorOptions[]) => ({ items, once: vi.fn() })),
}));
vi.mock('electron', () => ({
  Tray: class {
    on(event: string, listener: (event: object, bounds: Rectangle) => void) {
      electron.listeners.set(event, listener);
    }
    setImage = electron.setImage;
    setToolTip = electron.setToolTip;
    setContextMenu = electron.setContextMenu;
    popUpContextMenu = electron.popUpContextMenu;
    displayBalloon = electron.balloon;
    destroy = electron.destroy;
  },
  Notification: class {
    static isSupported = electron.toastSupported;
    show = electron.showToast;
  },
  Menu: { buildFromTemplate: electron.build },
  nativeImage: { createFromBuffer: electron.createFromBuffer },
}));

const bounds = { x: -227, y: 911, width: 17, height: 18 };
const actions = () => ({
  onOpen: vi.fn(),
  onStart: vi.fn(),
  onStop: vi.fn(),
  onRestart: vi.fn(),
  onOpenLogs: vi.fn(),
  onQuit: vi.fn(),
  remoteMenuItems: vi.fn<() => MenuItemConstructorOptions[]>(() => []),
});

beforeEach(() => {
  vi.clearAllMocks();
  electron.listeners.clear();
});

describe('bandeja de Windows', () => {
  it('el portable muestra el aviso en su icono sin inicializar el activador de notificaciones de Windows', () => {
    const tray = new LuxyTray(actions(), true);
    tray.create();
    tray.notify('Luxy Remote', 'No se pudo abrir el visor.');
    expect(electron.balloon).toHaveBeenCalledWith({ title: 'Luxy Remote', content: 'No se pudo abrir el visor.' });
    expect(electron.toastSupported).not.toHaveBeenCalled();
    expect(electron.showToast).not.toHaveBeenCalled();
  });

  it('la instalación habitual conserva las notificaciones de Windows cuando están disponibles', () => {
    const tray = new LuxyTray(actions());
    electron.toastSupported.mockReturnValueOnce(false).mockReturnValueOnce(true);
    tray.notify('Luxy', 'Uno');
    tray.notify('Luxy', 'Dos');
    expect(electron.showToast).toHaveBeenCalledOnce();
    expect(electron.balloon).not.toHaveBeenCalled();
  });

  it('los cambios de estado sólo actualizan icono y tooltip, sin preparar el menú de Remote', () => {
    const a = actions();
    const tray = new LuxyTray(a);
    tray.create();
    tray.update({ runState: 'starting', agent: null, lastError: null });
    tray.update({ runState: 'running', agent: null, lastError: null });
    expect(electron.setImage).toHaveBeenCalledTimes(3);
    expect(electron.setToolTip).toHaveBeenLastCalledWith('Luxy - Agente en marcha, sin gateway');
    expect(electron.build).not.toHaveBeenCalled();
    expect(electron.setContextMenu).not.toHaveBeenCalled();
    expect(electron.popUpContextMenu).not.toHaveBeenCalled();
    expect(a.remoteMenuItems).not.toHaveBeenCalled();
  });

  it('marca la sesión remota durante los cambios del agente y restaura el estado al cortar', () => {
    const tray = new LuxyTray(actions());
    tray.create();
    const idleIcon = electron.createFromBuffer.mock.lastCall?.[0];
    tray.setRemoteActive(true);
    const activeIcon = electron.createFromBuffer.mock.lastCall?.[0];
    expect(activeIcon).not.toEqual(idleIcon);
    expect(electron.setToolTip).toHaveBeenLastCalledWith('Luxy Remote - Sesión remota activa');
    tray.update({ runState: 'starting', agent: null, lastError: null });
    expect(electron.createFromBuffer.mock.lastCall?.[0]).toEqual(activeIcon);
    expect(electron.setToolTip).toHaveBeenLastCalledWith('Luxy Remote - Sesión remota activa');
    tray.setRemoteActive(false);
    expect(electron.setToolTip).toHaveBeenLastCalledWith('Luxy - Arrancando el agente...');
    expect(electron.createFromBuffer.mock.lastCall?.[0]).toEqual(idleIcon);
  });

  it('abre una sola raíz en el icono con los pares y el estado vigentes en cada gesto', () => {
    const a = actions();
    const recibir = vi.fn();
    a.remoteMenuItems
      .mockReturnValueOnce([{ label: 'Emparejar un aparato…' }])
      .mockReturnValueOnce([{ label: 'Portátil de prueba', click: recibir }]);
    const tray = new LuxyTray(a);
    tray.create();
    const rightClick = electron.listeners.get('right-click')!;
    rightClick({}, bounds);
    const first: ReturnType<typeof electron.build> = electron.build.mock.results[0]!.value;
    expect(first.items.find((item) => item.label === 'Luxy Remote')).toMatchObject({
      submenu: [{ label: 'Emparejar un aparato…' }],
    });
    expect(first.items.find((item) => item.label === 'Iniciar agente')?.enabled).toBe(true);
    expect(electron.popUpContextMenu).toHaveBeenCalledTimes(1);
    expect(electron.popUpContextMenu).toHaveBeenLastCalledWith(first, { x: -218, y: 920 });

    tray.update({ runState: 'stopping', agent: null, lastError: null });
    expect(electron.popUpContextMenu).toHaveBeenCalledTimes(1);
    rightClick({}, bounds);
    const second: ReturnType<typeof electron.build> = electron.build.mock.results[1]!.value;
    expect(second.items.find((item) => item.label === 'Luxy Remote')).toEqual({
      label: 'Luxy Remote',
      submenu: [{ label: 'Portátil de prueba', click: recibir }],
    });
    expect(second.items.find((item) => item.label === 'Iniciar agente')?.enabled).toBe(false);
    expect(electron.popUpContextMenu).toHaveBeenCalledTimes(2);
    expect(electron.popUpContextMenu).toHaveBeenLastCalledWith(second, { x: -218, y: 920 });
    expect(a.remoteMenuItems).toHaveBeenCalledTimes(2);
    expect(recibir).not.toHaveBeenCalled();
  });

  it('sin rectángulo de Windows deja la posición al shell', () => {
    new LuxyTray(actions()).create();
    electron.listeners.get('right-click')!({}, { x: 0, y: 0, width: 0, height: 0 });
    expect(electron.popUpContextMenu.mock.lastCall).toEqual([
      electron.build.mock.results[0]!.value,
    ]);
  });

  it('el doble clic abre Studio y destruir la bandeja impide una apertura tardía', () => {
    const a = actions();
    const tray = new LuxyTray(a);
    tray.create();
    electron.listeners.get('double-click')!({}, bounds);
    expect(a.onOpen).toHaveBeenCalledOnce();
    expect(electron.build).not.toHaveBeenCalled();
    tray.destroy();
    electron.listeners.get('right-click')!({}, bounds);
    expect(electron.destroy).toHaveBeenCalledOnce();
    expect(a.remoteMenuItems).not.toHaveBeenCalled();
    expect(electron.popUpContextMenu).not.toHaveBeenCalled();
  });

  it('pausa la entrada remota mientras el menú está abierto y la reanuda al cerrarlo', () => {
    const release = vi.fn();
    const a = { ...actions(), holdRemoteInput: vi.fn(() => release) };
    const tray = new LuxyTray(a);
    tray.create();
    electron.listeners.get('right-click')!({}, bounds);
    expect(a.holdRemoteInput).toHaveBeenCalledOnce();
    expect(release).not.toHaveBeenCalled();
    const menu = electron.build.mock.results[0]!.value;
    const close = vi.mocked(menu.once).mock.calls.find((call: unknown[]) => call[0] === 'menu-will-close')?.[1];
    if (!close) throw new Error('No se registró el cierre del menú.');
    (close as () => void)();
    expect(release).toHaveBeenCalledOnce();
  });
});
