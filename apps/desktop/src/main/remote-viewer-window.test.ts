import { EventEmitter } from 'node:events';
import { expect, it, vi, beforeEach } from 'vitest';
import { RemoteViewerWindow } from './remote-viewer-window.js';

const fx = vi.hoisted(() => ({
  windows: [] as FakeWindow[],
  profile: { setPermissionCheckHandler: vi.fn(), setPermissionRequestHandler: vi.fn(),
    setDisplayMediaRequestHandler: vi.fn(), on: vi.fn() },
  fromPartition: vi.fn(),
  bind: vi.fn(),
  load: vi.fn(),
}));

class FakeWindow extends EventEmitter {
  webContents = Object.assign(new EventEmitter(), {
    setWindowOpenHandler: vi.fn(), setIgnoreMenuShortcuts: vi.fn(),
    getURL: vi.fn(() => address + '/'),
  });
  setMenu = vi.fn();
  loadURL = fx.load;
  destroyed = false;
  isDestroyed = () => this.destroyed;
  isMinimized = () => false;
  isVisible = () => false;
  show = vi.fn();
  focus = vi.fn();
  destroy() { this.destroyed = true; this.emit('closed'); }
  constructor(readonly options: { webPreferences: Record<string, unknown> }) {
    super();
    fx.windows.push(this);
  }
}

vi.mock('electron', () => ({
  app: { getAppPath: () => '/app' },
  session: { fromPartition: fx.fromPartition },
  get BrowserWindow() { return FakeWindow; },
}));
vi.mock('./remote-host/viewer-file-window.js', () => ({ bindViewerFileWindow: fx.bind }));

beforeEach(() => {
  vi.clearAllMocks();
  fx.windows.length = 0;
  fx.fromPartition.mockReturnValue(fx.profile);
  fx.load.mockResolvedValue(undefined);
});

const address = 'http://localhost:47831';

it('usa una ventana propia, un único perfil persistente y el puente limitado de archivos', async () => {
  const viewer = new RemoteViewerWindow();
  await viewer.open(address);
  const [win] = fx.windows;
  expect(fx.fromPartition).toHaveBeenCalledWith('persist:luxy-remote-viewer');
  expect(win!.options.webPreferences).toMatchObject({
    session: fx.profile, sandbox: true, contextIsolation: true, nodeIntegration: false,
    webSecurity: true, devTools: false, webviewTag: false,
  });
  expect(String(win!.options.webPreferences.preload)).toMatch(/[/\\]viewer\.cjs$/);
  expect(fx.bind).toHaveBeenCalledWith(win);
  expect(fx.load).toHaveBeenCalledWith(address + '/');
  await viewer.open(address);
  expect(fx.windows).toHaveLength(1);
  expect(win!.focus).toHaveBeenCalledTimes(2);
  viewer.close();
  expect(win!.isDestroyed()).toBe(true);
  await viewer.open(address);
  expect(fx.windows).toHaveLength(2);
  expect(fx.fromPartition).toHaveBeenCalledTimes(1);
});

it('cierra ventanas fallidas y permite abrir de nuevo tras un error o un cierre del usuario', async () => {
  const viewer = new RemoteViewerWindow();
  fx.load.mockRejectedValueOnce(new Error('carga fallida'));
  await expect(viewer.open(address)).rejects.toThrow('carga fallida');
  expect(fx.windows[0]!.isDestroyed()).toBe(true);
  await viewer.open(address);
  fx.windows[1]!.destroy();
  await viewer.open(address);
  expect(fx.windows).toHaveLength(3);
});

it('restringe navegación, nuevas ventanas, marcos, capturas, descargas y permisos', async () => {
  const viewer = new RemoteViewerWindow();
  await expect(viewer.open('https://outside.invalid')).rejects.toThrow();
  expect(fx.windows).toHaveLength(0);
  await viewer.open(address);
  const contents = fx.windows[0]!.webContents;
  expect(contents.setWindowOpenHandler.mock.calls[0]![0]()).toEqual({ action: 'deny' });
  for (const name of ['will-navigate', 'will-redirect']) {
    const event = { preventDefault: vi.fn() };
    contents.emit(name, event, address + '/');
    expect(event.preventDefault).not.toHaveBeenCalled();
    contents.emit(name, event, address + '/otro');
    contents.emit(name, event, 'https://outside.invalid');
    expect(event.preventDefault).toHaveBeenCalledTimes(2);
  }
  const event = { preventDefault: vi.fn(), isMainFrame: false, url: address + '/' };
  contents.emit('will-frame-navigate', event);
  contents.emit('will-attach-webview', event);
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
  expect(fx.profile.setPermissionCheckHandler.mock.calls[0]![0]()).toBe(false);
  const respond = vi.fn();
  fx.profile.setPermissionRequestHandler.mock.calls[0]![0](null, 'media', respond);
  expect(respond).toHaveBeenCalledWith(false);
  fx.profile.setDisplayMediaRequestHandler.mock.calls[0]![0]({}, respond);
  expect(respond).toHaveBeenCalledWith({});
  const download = { preventDefault: vi.fn() };
  fx.profile.on.mock.calls.find(([name]) => name === 'will-download')![1](download);
  expect(download.preventDefault).toHaveBeenCalledOnce();
});

it('permite sólo el fullscreen por gesto del documento principal en el visor vigente', async () => {
  const viewer = new RemoteViewerWindow();
  await viewer.open(address);
  const contents = fx.windows[0]!.webContents;
  const check = fx.profile.setPermissionCheckHandler.mock.calls[0]![0];
  const request = fx.profile.setPermissionRequestHandler.mock.calls[0]![0];
  const details = { isMainFrame: true, requestingUrl: address + '/' };
  const respond = vi.fn();
  expect(check(contents, 'fullscreen', address, details)).toBe(true);
  request(contents, 'fullscreen', respond, details);
  expect(respond).toHaveBeenLastCalledWith(true);
  expect(check(contents, 'fullscreen', 'https://outside.invalid', details)).toBe(false);
  for (const [source, permission, frame] of [
    [null, 'fullscreen', details],
    [contents, 'automatic-fullscreen', details],
    [contents, 'display-capture', details],
    [contents, 'fullscreen', { ...details, isMainFrame: false }],
    [contents, 'fullscreen', { ...details, requestingUrl: address + '/otro' }],
  ] as const) {
    expect(check(source, permission, address, frame)).toBe(false);
    request(source, permission, respond, frame);
    expect(respond).toHaveBeenLastCalledWith(false);
  }
  contents.getURL.mockReturnValueOnce(address + '/otro');
  expect(check(contents, 'fullscreen', address, details)).toBe(false);
  viewer.close();
  expect(check(contents, 'fullscreen', address, details)).toBe(false);
  await viewer.open(address);
  expect(check(contents, 'fullscreen', address, details)).toBe(false);
  expect(check(fx.windows[1]!.webContents, 'fullscreen', address, details)).toBe(true);
});
