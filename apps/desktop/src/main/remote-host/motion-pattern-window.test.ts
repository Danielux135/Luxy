import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import type { MenuItemConstructorOptions } from 'electron';
import { motionPatternMenu } from './motion-pattern-window.js';

const fx = vi.hoisted(() => ({
  displays: [{ id: 1, label: 'Ensayo', bounds: { x: -1920, y: 0, width: 1920, height: 1080 } }],
  windows: [] as WindowDouble[],
  requests: vi.fn(),
  denyCheck: vi.fn(),
  denyRequest: vi.fn(),
}));

class WindowDouble extends EventEmitter {
  webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn() });
  setMenu = vi.fn();
  setFullScreen = vi.fn();
  show = vi.fn();
  loadFile = vi.fn().mockResolvedValue(undefined);
  isDestroyed = () => false;
  close = vi.fn();
  destroy = vi.fn();
  constructor(readonly options: { webPreferences: Record<string, unknown> }) { super(); fx.windows.push(this); }
}
vi.mock('electron', () => ({
  get BrowserWindow() { return WindowDouble; },
  app: { isPackaged: true, getAppPath: () => 'C:/ensayo' },
  screen: { getAllDisplays: () => fx.displays },
  session: { fromPartition: () => ({
    webRequest: { onBeforeRequest: fx.requests }, setPermissionCheckHandler: fx.denyCheck,
    setPermissionRequestHandler: fx.denyRequest,
  }) },
}));

it('un clic local abre sólo el monitor elegido, sin red ni preload y Esc lo cierra', async () => {
  const menu = motionPatternMenu(vi.fn());
  expect(fx.windows).toHaveLength(0);
  const display = (menu.submenu as MenuItemConstructorOptions[])[0]!;
  expect(display.label).toBe('Ensayo');
  (display.click as () => void)();
  const win = fx.windows[0]!;
  await vi.waitFor(() => expect(win.setFullScreen).toHaveBeenCalledWith(true));
  expect(win.options).toMatchObject({ x: -1920, y: 0, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } });
  expect(win.options.webPreferences).not.toHaveProperty('preload');
  const filter = fx.requests.mock.calls[0]![0];
  for (const url of ['https://outside.invalid', 'file:///C:/otro.html']) {
    const reply = vi.fn();
    filter({ url }, reply);
    expect(reply).toHaveBeenCalledWith({ cancel: true });
  }
  const event = { preventDefault: vi.fn() };
  win.webContents.emit('before-input-event', event, { key: 'Escape', type: 'keyDown' });
  expect(win.close).toHaveBeenCalledOnce();
});
