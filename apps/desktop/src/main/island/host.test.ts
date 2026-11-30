// recorre ventana, atajo, IPC, sesión de Windows y bóveda con ventanas Electron simuladas.
import { EventEmitter } from 'node:events';
import type { BrowserWindow, BrowserWindowConstructorOptions, IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISLAND_CHANNELS } from '../../shared/island-channels.js';
import type { IslandPreferences, IslandState } from '../../shared/island.js';
import { saveIslandPreferences } from './preferences.js';
import { islandBounds } from './placement.js';
import { IslandHost } from './host.js';

const electron = vi.hoisted(() => ({
  idle: vi.fn<() => 'active' | 'idle' | 'locked' | 'unknown'>(),
  shortcut: vi.fn<(accelerator: string, callback: () => void) => boolean>(),
  unregister: vi.fn(),
  handle: vi.fn<(channel: string, listener: (event: IpcMainInvokeEvent, input?: unknown) => Promise<unknown>) => void>(),
  removeHandler: vi.fn(),
}));
let system: EventEmitter, displays: EventEmitter;
let pointer: { x: number; y: number };
const area = { x: 0, y: 0, width: 1920, height: 1080 };
const secondArea = { x: -1200, y: 100, width: 1200, height: 800 };
let monitors: { id: number; workArea: typeof area }[];
let preferences: IslandPreferences;
const instances: FakeWindow[] = [];
class FakeWindow extends EventEmitter {
  webContents = Object.assign(new EventEmitter(), {
    mainFrame: { url: '' }, setWindowOpenHandler: vi.fn(), send: vi.fn(), isDestroyed: () => false,
    getURL: (): string => this.webContents.mainFrame.url,
    session: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn(), webRequest: { onBeforeRequest: vi.fn() } },
  });
  closed = false;
  visible = false;
  constructor(readonly options: BrowserWindowConstructorOptions) { super(); instances.push(this); }
  setContentProtection = vi.fn();
  setMenu = vi.fn();
  bounds = { x: 0, y: 0, width: 200, height: 46 };
  setBounds = (value: typeof this.bounds) => { this.bounds = value; };
  getBounds = () => this.bounds;
  setFocusable = vi.fn();
  showInactive = vi.fn(() => { this.visible = true; });
  focus = vi.fn();
  show = vi.fn(() => { this.visible = true; });
  hide = vi.fn(() => { this.visible = false; });
  isVisible = () => this.visible;
  isFocused = () => false;
  isDestroyed = () => this.closed;
  destroy = () => { this.closed = true; this.emit('closed'); };
  loadURL = async (url: string) => { this.webContents.mainFrame.url = url; this.webContents.emit('did-finish-load'); };
}
vi.mock('electron', () => ({
  app: { getAppPath: () => '/studio' },
  get BrowserWindow() { return FakeWindow; },
  globalShortcut: { register: electron.shortcut, unregister: electron.unregister },
  ipcMain: { handle: electron.handle, removeHandler: electron.removeHandler },
  get powerMonitor() { return Object.assign(system, { getSystemIdleState: electron.idle }); },
  get screen() { return Object.assign(displays, {
    getDisplayNearestPoint: (point: { x: number }) => point.x < 0 && monitors[1] ? monitors[1] : monitors[0],
    getDisplayMatching: (bounds: typeof area) => bounds.x + bounds.width / 2 < 0 && monitors[1] ? monitors[1] : monitors[0],
    getAllDisplays: () => monitors,
    getCursorScreenPoint: () => pointer, screenToDipPoint: (point: unknown) => point,
  }); },
}));
vi.mock('./preferences.js', () => ({
  readIslandPreferences: () => preferences, saveIslandPreferences: vi.fn((_file: string, next: IslandPreferences) => { preferences = next; }),
}));
vi.mock('../windows.js', () => ({ revealWindow: vi.fn() }));

const base = 'http://localhost:5173/';
let host: IslandHost;
function setup() {
  let unlocked = false, remote = false;
  const changes = new EventEmitter();
  const vault = { isUnlocked: () => unlocked,
    onUnlock: (callback: () => void) => { changes.on('open', callback); return () => { changes.off('open', callback); }; },
    onLock: (callback: () => void) => { changes.on('close', callback); return () => { changes.off('close', callback); }; },
  };
  const main = new FakeWindow({});
  main.webContents.mainFrame.url = base;
  const bind = vi.fn(async () => ({ hwnd: '12', pid: 3, started: '456', app: 'Editor', focus: '', point: { x: 42, y: 42 } }));
  const read = vi.fn(async () => ({ text: 'ejemplo' }));
  const run = vi.fn(async () => ({ text: 'trabajo creado', jobId: 'a' }));
  host = new IslandHost({ vault, mainWindow: () => main as unknown as BrowserWindow, remote: () => remote, rendererUrl: base,
    log: vi.fn(), preferences: 'island.json', operations: { bind, read, run, targets: () => ({ projects: ['p'], providers: ['m'] }) } });
  host.start();
  const invoke = async (window: FakeWindow, channel: string, input?: unknown) => {
    const pair = electron.handle.mock.calls.find(([name]) => name === channel);
    if (!pair) throw Error('canal desconocido');
    return pair[1]({ sender: window.webContents, senderFrame: window.webContents.mainFrame } as unknown as IpcMainInvokeEvent, input);
  };
  const state = (window: FakeWindow): Promise<IslandState> => invoke(window, ISLAND_CHANNELS.state) as Promise<IslandState>;
  const setVault = (open: boolean): void => { unlocked = open; changes.emit(open ? 'open' : 'close'); };
  return { main, island: instances[1]!, bind, read, run, invoke, state, setVault,
    setRemote: (active: boolean) => { remote = active; } };
}
beforeEach(() => {
  system = new EventEmitter(); displays = new EventEmitter(); instances.length = 0; pointer = { x: 1, y: 1 };
  monitors = [{ id: 1, workArea: area }, { id: 2, workArea: secondArea }];
  preferences = { enabled: true, visibility: 'always', position: null };
  vi.clearAllMocks(); electron.shortcut.mockReturnValue(true); electron.idle.mockReturnValue('active');
});
afterEach(() => host.dispose());

describe('host nativo de la isla', () => {
  it('en modo atajo empieza sin ventana, la actividad no la abre y Escape mantiene el atajo', async () => {
    preferences.visibility = 'shortcut';
    const { main, bind, read, invoke, state } = setup();
    expect(instances).toHaveLength(1);
    await invoke(main, ISLAND_CHANNELS.activity, 'work');
    expect(instances).toHaveLength(1);
    expect(bind).not.toHaveBeenCalled();
    let finish!: () => void;
    bind.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ hwnd: '12', pid: 3, started: '456', app: 'Editor', focus: '', point: pointer });
    }));
    electron.shortcut.mock.calls[0]![1]();
    expect(instances).toHaveLength(1);
    expect(read).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(instances).toHaveLength(2));
    const win = instances[1]!;
    expect(win.isVisible()).toBe(true);
    expect(win.showInactive).not.toHaveBeenCalled();
    expect((await state(win)).mode).toBe('compose');
    await invoke(win, ISLAND_CHANNELS.action, { type: 'collapse' });
    expect(win.isVisible()).toBe(false);
    expect(electron.unregister).not.toHaveBeenCalled();
    pointer = { x: win.bounds.x + 10, y: win.bounds.y + 10 };
    await new Promise(resolve => setTimeout(resolve, 350));
    await invoke(main, ISLAND_CHANNELS.activity, 'reply');
    expect((await state(win)).mode).toBe('compact');
    expect(win.isVisible()).toBe(false);
    await invoke(main, ISLAND_CHANNELS.open);
    expect(win.isVisible()).toBe(true);
    expect(bind).toHaveBeenCalledTimes(1);
  });

  it('cambia visibilidad sin desregistrar y no abre la ventana al terminar una identificación invalidada por Privado', async () => {
    const { island, main, bind, invoke, setVault } = setup();
    await expect(invoke(island, ISLAND_CHANNELS.configure, { visibility: 'shortcut' })).rejects.toThrow('ventana');
    await expect(invoke(main, ISLAND_CHANNELS.configure, { visibility: 'hidden' })).rejects.toThrow();
    await invoke(main, ISLAND_CHANNELS.configure, { visibility: 'shortcut' });
    expect(island.isVisible()).toBe(false);
    expect(electron.unregister).not.toHaveBeenCalled();
    await invoke(main, ISLAND_CHANNELS.configure, { visibility: 'always' });
    expect(island.showInactive).toHaveBeenCalledTimes(2);
    await invoke(main, ISLAND_CHANNELS.configure, { visibility: 'shortcut' });
    let finish!: () => void;
    bind.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ hwnd: '12', pid: 3, started: '456', app: 'Editor', focus: '', point: pointer });
    }));
    electron.shortcut.mock.calls[0]![1]();
    setVault(true);
    finish();
    await Promise.resolve();
    expect(island.closed).toBe(true);
    expect(host.settingsTrayItem().enabled).toBe(false);
    setVault(false);
    expect(instances).toHaveLength(2);
    expect(preferences.visibility).toBe('shortcut');
  });

  it('guarda el movimiento humano en otro monitor y al quitarlo recoloca la isla sin sobrescribir la posición', async () => {
    const { island, main, invoke } = setup();
    island.emit('moved');
    expect(saveIslandPreferences).not.toHaveBeenCalled();
    island.emit('will-move');
    const moved = { ...island.bounds, x: -745, y: 413 };
    island.setBounds(moved);
    displays.emit('display-metrics-changed');
    expect(island.bounds).toEqual(moved);
    island.emit('moved');
    expect(saveIslandPreferences).toHaveBeenCalledTimes(1);
    expect(preferences.position?.displayId).toBe(2);
    expect(Math.abs(island.bounds.x - moved.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(island.bounds.y - moved.y)).toBeLessThanOrEqual(1);
    const pos = preferences.position;
    await invoke(main, ISLAND_CHANNELS.open);
    expect(island.bounds).toEqual(islandBounds('compose', secondArea, 'idle', pos));
    monitors = [monitors[0]!];
    displays.emit('display-removed');
    expect(island.bounds).toEqual(islandBounds('compose', area, 'idle', pos));
    expect(saveIslandPreferences).toHaveBeenCalledTimes(1);
    monitors.push({ id: 2, workArea: secondArea });
    displays.emit('display-added');
    expect(island.bounds).toEqual(islandBounds('compose', secondArea, 'idle', pos));
    await invoke(main, ISLAND_CHANNELS.configure, { corner: 'bottom-right' });
    expect(await invoke(main, ISLAND_CHANNELS.settings)).toMatchObject({ positioned: true, corner: 'bottom-right' });
    expect(preferences.position?.displayId).toBe(2);
    await invoke(main, ISLAND_CHANNELS.configure, { resetPosition: true });
    expect(island.bounds).toEqual(islandBounds('compose', area, 'idle'));
    expect(await invoke(main, ISLAND_CHANNELS.settings)).toMatchObject({ positioned: false, corner: null });
  });

  it('desde la bandeja se puede configurar una isla desactivada y desde el compositor se conserva el borrador al volver de Ajustes', async () => {
    const { main, island, invoke, state, read } = setup();
    await invoke(main, ISLAND_CHANNELS.open);
    const original = await state(island);
    await invoke(island, ISLAND_CHANNELS.action, { type: 'openSettings' });
    expect(main.webContents.send).toHaveBeenCalledWith(ISLAND_CHANNELS.showSettings);
    expect(island.isVisible()).toBe(false);
    await invoke(main, ISLAND_CHANNELS.configure, { visibility: 'shortcut' });
    await invoke(main, ISLAND_CHANNELS.open);
    expect(island.isVisible()).toBe(true);
    expect((await state(island)).session).toBe(original.session);
    await invoke(island, ISLAND_CHANNELS.action, { type: 'openSettings' });
    electron.shortcut.mock.calls[0]![1]();
    expect(island.isVisible()).toBe(true);
    expect((await state(island)).session).toBe(original.session);
    expect(read).not.toHaveBeenCalled();
    await invoke(main, ISLAND_CHANNELS.enable, false);
    expect(host.settingsTrayItem().enabled).toBe(true);
    main.webContents.send.mockClear();
    host.settingsTrayItem().click();
    expect(main.webContents.send).toHaveBeenCalledWith(ISLAND_CHANNELS.showSettings);
  });
  it.each(['idle', 'unknown'] as const)('tras reanudar en estado %s, recupera el atajo al volver la actividad sin otro unlock', async (wakeState) => {
    vi.useFakeTimers();
    try {
      const { island, main, invoke } = setup();
      system.emit('suspend');
      expect(island.closed).toBe(true);
      await vi.advanceTimersByTimeAsync(2000);
      expect(instances).toHaveLength(2);
      electron.idle.mockReturnValue(wakeState);
      system.emit('resume');
      expect(instances).toHaveLength(2);
      electron.idle.mockReturnValue('active');
      await vi.advanceTimersByTimeAsync(1000);
      expect(instances).toHaveLength(3);
      expect(await invoke(main, ISLAND_CHANNELS.settings)).toMatchObject({ shortcutAvailable: true });
    } finally { vi.useRealTimers(); }
  });
  it('reanudar no sustituye el desbloqueo explícito de Windows ni el cierre de Privado', async () => {
    vi.useFakeTimers();
    try {
      const { main, invoke, setVault } = setup();
      system.emit('lock-screen'); system.emit('suspend'); system.emit('resume');
      await vi.advanceTimersByTimeAsync(2000);
      expect(instances).toHaveLength(2);
      expect(await invoke(main, ISLAND_CHANNELS.settings)).toMatchObject({ pausedBy: 'windows' });
      setVault(true);
      system.emit('unlock-screen');
      expect(await invoke(main, ISLAND_CHANNELS.settings)).toMatchObject({ pausedBy: 'vault', shortcutAvailable: false });
      expect(main.webContents.send).toHaveBeenCalledWith(ISLAND_CHANNELS.settingsChanged, expect.objectContaining({ pausedBy: 'vault' }));
      expect(instances).toHaveLength(2);
      setVault(false);
      expect(instances).toHaveLength(3);
    } finally { vi.useRealTimers(); }
  });
  it('el compacto y la vista de actividad no toman el foco, y el atajo enfoca tras identificar la ventana', async () => {
    const { main, island, bind, read, run, invoke, state, setRemote } = setup();
    expect(island.options).toMatchObject({ focusable: false, skipTaskbar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    expect(island.setContentProtection).toHaveBeenCalledWith(true);
    expect(island.showInactive).toHaveBeenCalled();
    pointer = { x: island.bounds.x + 45, y: island.bounds.y + 15 };
    await vi.waitFor(() => expect(island.bounds.height).toBe(200));
    expect((await state(island)).mode).toBe('peek');
    expect(island.focus).not.toHaveBeenCalled();
    pointer = { x: 1, y: 1 };
    await vi.waitFor(() => expect(island.bounds.height).toBe(46));
    await invoke(main, ISLAND_CHANNELS.activity, 'work');
    expect((await state(island)).activity).toBe('work');
    setRemote(true);
    expect((await state(island)).activity).toBe('remote');
    electron.shortcut.mock.calls[0]![1]();
    await vi.waitFor(() => expect(island.focus).toHaveBeenCalled());
    expect(bind).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    const current = await state(island);
    await invoke(island, ISLAND_CHANNELS.action, { type: 'capture', kind: 'selection', session: current.session });
    expect(run).not.toHaveBeenCalled();
    await invoke(island, ISLAND_CHANNELS.action, { type: 'handoff', destination: 'job', attachment: 'text', provider: 'm',
      project: 'p', prompt: 'Hazlo', model: '', session: current.session });
    await invoke(island, ISLAND_CHANNELS.action, { type: 'openActivity' });
    expect(main.webContents.send).toHaveBeenCalledWith(ISLAND_CHANNELS.destination, 'work', 'a');
  });

  it('al abrir la bóveda, suspender o desactivar, destruye la ventana y rechaza remitentes antiguos', async () => {
    const { main, island, setVault, invoke, state } = setup();
    await expect(invoke(island, ISLAND_CHANNELS.enable, false)).rejects.toThrow('ventana');
    await expect(state(main)).rejects.toThrow('ventana');
    await expect(invoke(main, ISLAND_CHANNELS.activity, 'contenido privado')).rejects.toThrow();
    setVault(true);
    expect(host.trayItem().enabled).toBe(false);
    expect(island.closed).toBe(true);
    expect(electron.unregister).toHaveBeenCalledTimes(1);
    await expect(state(island)).rejects.toThrow('ventana');
    setVault(false);
    const second = instances[2]!;
    expect((await state(second)).context).toBeNull();
    await expect(state(island)).rejects.toThrow('ventana');
    system.emit('lock-screen');
    expect(second.closed).toBe(true);
    system.emit('unlock-screen');
    const third = instances[3]!;
    system.emit('suspend');
    expect(third.closed).toBe(true);
    system.emit('resume');
    const last = instances[4]!;
    await invoke(main, ISLAND_CHANNELS.enable, false);
    expect(last.closed).toBe(true);
    expect(await invoke(main, ISLAND_CHANNELS.settings)).toEqual({ enabled: false, visibility: 'always', positioned: false, corner: null, shortcutAvailable: false, shortcutLabel: '', pausedBy: null });
    await expect(invoke(main, ISLAND_CHANNELS.open)).rejects.toThrow('Activa');
    host.dispose();
    expect(electron.removeHandler.mock.calls.length).toBe(electron.handle.mock.calls.length);
    expect(system.listenerCount('lock-screen')).toBe(0);
  });

  it('informa si el sistema reserva el atajo y deja abrir el compositor desde la bandeja', async () => {
    electron.shortcut.mockReturnValue(false);
    const { main, island, bind, invoke, state } = setup();
    expect(await invoke(main, ISLAND_CHANNELS.settings)).toEqual({ enabled: true, visibility: 'always', positioned: false, corner: null, shortcutAvailable: false, shortcutLabel: '', pausedBy: null });
    host.trayItem().click();
    await vi.waitFor(() => expect(island.focus).toHaveBeenCalled());
    expect(bind).not.toHaveBeenCalled();
    expect((await state(island)).sourceAvailable).toBe(false);
    host.dispose();
    expect(electron.unregister).not.toHaveBeenCalled();
  });

  it('vuelve a registrar al liberarse una combinación y actualiza Ajustes mientras sigue abierto', async () => {
    vi.useFakeTimers();
    try {
      electron.shortcut.mockReturnValue(false);
      const { main, invoke } = setup();
      electron.shortcut.mockReturnValue(true);
      await vi.advanceTimersByTimeAsync(14_999);
      expect(electron.shortcut).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(await invoke(main, ISLAND_CHANNELS.settings)).toMatchObject({ shortcutAvailable: true });
      expect(main.webContents.send).toHaveBeenLastCalledWith(ISLAND_CHANNELS.settingsChanged,
        expect.objectContaining({ shortcutLabel: 'Ctrl + Alt + Espacio' }));
    } finally { vi.useRealTimers(); }
  });

  it('si el primer atajo está reservado enseña y libera el que Windows sí ha concedido', async () => {
    electron.shortcut.mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { island, state } = setup();
    expect((await state(island)).shortcutLabel).toBe('Ctrl + Shift + Espacio');
    host.dispose();
    expect(electron.unregister).toHaveBeenCalledWith('Control+Shift+Space');
    expect(electron.unregister).not.toHaveBeenCalledWith('Control+Alt+Space');
  });
});
