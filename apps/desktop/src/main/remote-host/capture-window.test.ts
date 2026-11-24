import { describe, expect, it, vi } from 'vitest';
import type { ToCapture } from '../../shared/capture-ipc.js';

const api = vi.hoisted(() => ({
  displayMedia: vi.fn(), permissions: vi.fn(), sources: vi.fn(), destroy: vi.fn(),
  contents: { mainFrame: {}, on: vi.fn(), setWindowOpenHandler: vi.fn(), send: vi.fn() },
}));
vi.mock('electron', () => ({
  app: { getAppPath: () => '.' },
  BrowserWindow: class {
    webContents = api.contents;
    closed = false;
    on() {}
    isDestroyed() { return this.closed; }
    destroy() { this.closed = true; api.destroy(); }
    async loadURL() {}
  },
  session: { fromPartition: () => ({ setDisplayMediaRequestHandler: api.displayMedia,
    setPermissionRequestHandler: api.permissions, setPermissionCheckHandler: vi.fn() }) },
  desktopCapturer: { getSources: api.sources },
  screen: { getPrimaryDisplay: () => ({ id: 1 }),
    getAllDisplays: () => [1,2].map(id => ({ id, label: 'Monitor '+id,
      bounds: { x: 0, y: 0, width: 800, height: 600 }, scaleFactor: 1, rotation: 0, internal: false })) },
}));

import { CaptureHost } from './capture-window.js';

const sources = [1,2].map(id => ({ id: 'screen:'+id+':0', name: 'Monitor '+id, display_id: String(id) }));
async function setup(authorized = () => true) {
  vi.clearAllMocks();
  api.sources.mockResolvedValue(sources);
  const host = new CaptureHost({ onLog: vi.fn(), onMessage: vi.fn(), rendererUrl: 'http://localhost' });
  await host.refreshDisplays();
  await host.ensureWindow();
  let selected = '1';
  host.installDisplayMediaHandler(() => selected, authorized);
  host.send({type:'start'} as ToCapture);
  const handle = api.displayMedia.mock.lastCall![0];
  return { host, select: (id: string) => { selected = id; }, handle };
}

describe('permiso de la ventana de captura', () => {
  it('deniega la fuente cuando caduca la autorización durante la consulta a Windows', async () => {
    let valid = true;
    const { handle } = await setup(() => valid);
    let complete!: (value: typeof sources) => void;
    api.sources.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
    const reply = vi.fn();
    handle({ frame: api.contents.mainFrame }, reply);
    valid = false;
    complete(sources);
    await vi.waitFor(() => expect(reply).toHaveBeenCalledWith({}));
  });
  it.each(['parar', 'cambiar monitor'] as const)('vuelve a validar la fuente tras %s durante la enumeración', async action => {
    const { host, select, handle } = await setup();
    let release!: (value: typeof sources) => void;
    api.sources.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const reply = vi.fn();
    handle({ frame: api.contents.mainFrame }, reply);
    if (action === 'parar') host.send({type:'stop',reason:'corte'});
    else select('2');
    release(sources);
    await vi.waitFor(() => expect(reply).toHaveBeenCalledWith({}));
  });

  it('sólo la ventana y el frame de la sesión autorizada pueden obtener una fuente', async () => {
    const { handle } = await setup();
    const reply = vi.fn();
    handle({ frame: {} }, reply);
    expect(reply).toHaveBeenCalledWith({});
    const owned = vi.fn();
    handle({ frame: api.contents.mainFrame }, owned);
    await vi.waitFor(() => expect(owned).toHaveBeenCalledWith({video:sources[0]}));
    const allow = api.permissions.mock.lastCall![0];
    for (const [contents, expected] of [[{}, false], [api.contents, true]] as const) {
      const response = vi.fn();
      allow(contents, 'display-capture', response);
      expect(response).toHaveBeenCalledWith(expected);
    }
  });

  it('un renderer que no recibe stop pierde su permiso y se destruye', async () => {
    const { host } = await setup();
    api.contents.send.mockImplementationOnce(() => { throw new Error('renderer cerrado'); });
    await expect(host.dispose('corte')).rejects.toThrow('renderer cerrado');
    expect(host.isActive()).toBe(false);
    expect(api.destroy).toHaveBeenCalledTimes(1);
  });
});
