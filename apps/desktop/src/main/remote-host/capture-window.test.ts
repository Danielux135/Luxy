import { describe, expect, it, vi } from 'vitest';
import type { NativeCaptureFrame, ToCapture } from '../../shared/capture-ipc.js';
import { CAPTURE_CHANNEL } from '../../shared/channels.js';
import { setTimeout as wait } from 'node:timers/promises';
import { join } from 'node:path';
import { NativeFrameReader } from './native-frame-reader.js';

vi.mock('node:timers/promises', async (loadActual) => {
  const actual = await loadActual<{ setTimeout: typeof wait }>();
  return { ...actual, setTimeout: vi.fn(actual.setTimeout) };
});

const api = vi.hoisted(() => ({
  displayMedia: vi.fn(), permissions: vi.fn(), check: vi.fn(), sources: vi.fn(), destroy: vi.fn(),
  load: vi.fn(),
  contents: { mainFrame: {}, on: vi.fn(), setWindowOpenHandler: vi.fn(), send: vi.fn(), setWebRTCUDPPortRange: vi.fn() },
  rect: vi.fn((_: null, r: { x: number; y: number; width: number; height: number }) => ({ ...r })),
}));
vi.mock('electron', () => ({
  app: { getAppPath: () => '.' },
  BrowserWindow: class {
    webContents = api.contents;
    closed = false;
    on() {}
    isDestroyed() { return this.closed; }
    destroy() { this.closed = true; api.destroy(); }
    async loadURL() { api.load(); }
  },
  session: { fromPartition: () => ({ setDisplayMediaRequestHandler: api.displayMedia,
    setPermissionRequestHandler: api.permissions, setPermissionCheckHandler: api.check }) },
  desktopCapturer: { getSources: api.sources },
  screen: { getPrimaryDisplay: () => ({ id: 1 }), dipToScreenRect: api.rect,
    getAllDisplays: () => [1, 2].map(id => ({ id, label: 'Monitor '+id,
      bounds: { x: 800 * (id - 1), y: 0, width: 800, height: 600 },
      scaleFactor: 1, rotation: 0, internal: false })) },
}));

import { CaptureHost } from './capture-window.js';
import { DIRECT_UDP_PORT } from './direct-candidate.js';

const frame = { width: 1, height: 1, rgba: new Uint8Array([33, 44, 55, 255]) };
const sources = [1, 2].map(id => ({ id: 'screen:'+id+':0', name: 'Monitor '+id, display_id: String(id) }));
async function setup(authorized = () => true, started = true, captureExecutable?: () => string | null) {
  vi.clearAllMocks();
  api.sources.mockResolvedValue(sources);
  const read = vi.fn<() => Promise<NativeCaptureFrame | null>>().mockResolvedValue(frame);
  const close = vi.fn();
  const openFrameSource = vi.fn(() => ({ read, close }));
  const host = new CaptureHost({ onLog: vi.fn(), onMessage: vi.fn(), rendererUrl: 'http://localhost',
    ...(captureExecutable ? { captureExecutable } : { openFrameSource }) });
  await host.refreshDisplays();
  await host.ensureWindow();
  let selected = '1';
  host.bindCaptureSession(() => selected, authorized);
  const ipc = { handle: vi.fn(), on: vi.fn() };
  host.attachListener(ipc as never);
  const [channel, request] = ipc.handle.mock.calls[0]!;
  expect(channel).toBe(CAPTURE_CHANNEL.readNativeFrame);
  const event = { sender: api.contents, senderFrame: api.contents.mainFrame };
  if (started) host.send({ type: 'start', sessionId: 'session', monitorId: '1', quality: { preset:'auto' } } as ToCapture);
  return { host, request, requestTexture: ipc.handle.mock.calls[1]![1], openAudio: ipc.handle.mock.calls[2]![1], notice: ipc.on.mock.calls[0]![1],
    event, read, close, openFrameSource, select: (id: string) => { selected = id; } };
}

describe('permiso de la ventana de captura', () => {
  it('pedir audio por IPC exige concesión, orden autenticada, sesión y frame correctos', async () => {
    let active = true;
    const f = await setup(() => active);
    const open = (id: string, event = f.event) => f.openAudio(event, id);
    f.host.send({ type: 'audio.start', muteHost: true });
    expect(await open('session')).toBe(false);
    f.host.send({ type: 'start', sessionId: 'nueva', monitorId: '1', quality: { preset: 'auto' }, audio: true } as ToCapture);
    expect(await open('nueva')).toBe(false);
    f.host.send({ type: 'audio.start', muteHost: false });
    expect(await open('session')).toBe(false);
    expect(await open('nueva', { ...f.event, senderFrame: {} })).toBe(false);
    active = false;
    expect(await open('nueva')).toBe(false);
    f.host.send({ type: 'stop', reason: 'fin' });
    active = true;
    expect(await open('nueva')).toBe(false);
  });
  it('sólo adelanta las consultas de textura tras confirmar el personalizado dentro de esta sesión', async () => {
    const f = await setup();
    let now = 100;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const delay = vi.spyOn(f.host as unknown as { waitForTextureRead(ms:number):Promise<void> }, 'waitForTextureRead')
      .mockImplementation(async ms => { now += ms; });
    const ack = { type:'quality.state', sessionId:'session', status:'applied', requestSeq:1,
      effective:{preset:'custom',maxFps:144,adaptiveBitrate:false} };
    const rate = async (hz:number) => {
      // La primera lectura puede terminar el intervalo del perfil anterior.
      await f.requestTexture(f.event);
      await f.requestTexture(f.event);
      expect(delay.mock.lastCall?.[0]).toBeCloseTo(1000/hz,5);
    };
    try {
      f.notice(f.event, ack);
      await rate(120);
      f.host.send({ type:'quality', requestSeq:1, quality:{preset:'custom',maxFps:144} });
      f.notice(f.event, {...ack,sessionId:'old'});
      await rate(120);
      f.notice(f.event, ack);
      await rate(144);
      f.host.send({ type:'quality', requestSeq:2, quality:{preset:'saver'} });
      f.notice(f.event, {...ack,status:'rejected',requestSeq:2});
      await rate(144);
      f.host.send({ type:'quality', requestSeq:3, quality:{preset:'auto'} });
      f.notice(f.event, {...ack,requestSeq:3,effective:{preset:'auto',maxFps:96,adaptiveBitrate:true}});
      f.notice(f.event, ack);
      await rate(120);
    } finally {delay.mockRestore();clock.mockRestore();}
  });
  it('sólo fija el puerto UDP de la ventana de prueba cuando lo solicita el anfitrión', async () => {
    await setup();
    expect(api.contents.setWebRTCUDPPortRange).not.toHaveBeenCalled();
    const host = new CaptureHost({ onLog: vi.fn(), onMessage: vi.fn(), rendererUrl: 'http://localhost' });
    expect(await host.ensureWindow(DIRECT_UDP_PORT)).toBe(DIRECT_UDP_PORT);
    expect(api.contents.setWebRTCUDPPortRange).toHaveBeenCalledWith({ min: 49352, max: 49352 });
    expect(api.contents.setWebRTCUDPPortRange.mock.invocationCallOrder[0]!).toBeLessThan(api.load.mock.invocationCallOrder[1]!);
  });

  it('continúa cargando la captura y descarta el mapeo si Electron rechaza el rango', async () => {
    vi.clearAllMocks();
    api.contents.setWebRTCUDPPortRange.mockImplementationOnce(() => { throw new Error('fixture'); });
    const host = new CaptureHost({ onLog: vi.fn(), onMessage: vi.fn(), rendererUrl: 'http://localhost' });
    expect(await host.ensureWindow(DIRECT_UDP_PORT)).toBeNull();
    expect(api.load).toHaveBeenCalledOnce();
  });

  it('entrega el monitor que eligió main sólo a su propio frame y sin argumento de destino', async () => {
    const { request, event, openFrameSource } = await setup();
    expect(await request({ ...event, sender: {} })).toBeNull();
    expect(await request({ ...event, senderFrame: {} })).toBeNull();
    expect(await request(event, '2')).toBeNull();
    expect(openFrameSource).not.toHaveBeenCalled();
    expect(await request(event)).toBe(frame);
    expect(openFrameSource).toHaveBeenCalledWith({ x: 0, y: 0, width: 800, height: 600 });
  });

  it.runIf(process.platform === 'win32').each([null, 'alias-de-paquete.exe'])(
    'usa el auxiliar incluido con borde o el alias ya autorizado (%s)', async alias => {
      const { request, event } = await setup(() => true, true, () => alias);
      const open = vi.spyOn(NativeFrameReader, 'open').mockReturnValue({
        read: async () => frame, close: vi.fn(),
      });
      try {
        expect(await request({ ...event, senderFrame: {} })).toBeNull();
        expect(open).not.toHaveBeenCalled();
        expect(await request(event)).toBe(frame);
        expect(open).toHaveBeenCalledWith(alias ?? join('out', 'native', 'windows-capture.exe'),
          { x: 0, y: 0, width: 800, height: 600 }, alias ? 'borderless' : 'standard');
      } finally { open.mockRestore(); }
    });

  it.each(['sin empezar', 'permiso vencido'] as const)('no abre la fuente cuando está %s', async reason => {
    const { request, event, openFrameSource } = await setup(() => reason !== 'permiso vencido', reason !== 'sin empezar');
    expect(await request(event)).toBeNull();
    expect(openFrameSource).not.toHaveBeenCalled();
  });

  it.each(['revocar', 'parar', 'cambiar monitor', 'cambiar geometría'] as const)(
    'descarta un fotograma en vuelo al %s y cancela el productor', async action => {
      let valid = true;
      const { request, event, host, read, close, select } = await setup(() => valid);
      let deliver!: (value: NativeCaptureFrame) => void;
      read.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
      const pending = request(event);
      expect(read).toHaveBeenCalledOnce();
      expect(await request(event)).toBeNull();
      if (action === 'revocar') valid = false;
      if (action === 'parar') host.send({ type: 'stop', reason: 'corte' });
      if (action === 'cambiar monitor') {
        select('2');
        host.send({ type: 'switch-monitor', monitorId: '2' } as ToCapture);
      }
      if (action === 'cambiar geometría')
        api.rect.mockReturnValueOnce({ x: -48, y: 0, width: 800, height: 600 });
      deliver(frame);
      expect(await pending).toBeNull();
      expect(close).toHaveBeenCalledOnce();
    },
  );

  it('limita las solicitudes del renderer a la cadencia de 60 fps', async () => {
    const { request, event, read } = await setup();
    let now = 100;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const delays: number[] = [];
    const timer = vi.mocked(wait);
    timer.mockImplementation(async (milliseconds = 1) => {
      delays.push(milliseconds);
      now += milliseconds;
    });
    try {
      expect(await request(event)).toBe(frame);
      now += 20;
      expect(await request(event)).toBe(frame);
      expect(await request(event)).toBe(frame);
      expect(delays).toEqual([14]);
      expect(read).toHaveBeenCalledTimes(3);
    } finally {
      timer.mockReset();
      clock.mockRestore();
    }
  });

  it('nunca usa la fuente de la geometría anterior para una petición nueva', async () => {
    const { request, event, read, close } = await setup();
    expect(await request(event)).toBe(frame);
    api.rect.mockReturnValueOnce({ x: -48, y: 0, width: 800, height: 600 });
    expect(await request(event)).toBeNull();
    expect(read).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it('libera la captura de pantalla estática al vencer el permiso entre dos lecturas', async () => {
    let valid = true;
    const { request, event, close, read } = await setup(() => valid);
    expect(await request(event)).toBe(frame);
    valid = false;
    expect(await request(event)).toBeNull();
    expect(close).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('un switch sólo abre la geometría del segundo monitor cuando también está autorizado en main', async () => {
    const { request, event, host, openFrameSource, select } = await setup();
    host.send({ type: 'switch-monitor', monitorId: '2' } as ToCapture);
    expect(await request(event)).toBeNull();
    expect(openFrameSource).not.toHaveBeenCalled();
    select('2');
    expect(await request(event)).toBe(frame);
    expect(openFrameSource).toHaveBeenCalledWith({ x: 800, y: 0, width: 800, height: 600 });
  });

  it.each([
    { permission: 'media', mediaTypes: ['video'] },
    { permission: 'media', mediaTypes: ['audio'] },
    { permission: 'media', mediaTypes: ['audio', 'video'] },
    { permission: 'media', mediaTypes: [] },
    { permission: 'display-capture', mediaTypes: ['video'] },
  ])('deniega el permiso de navegador $permission ($mediaTypes) incluso con solo vista concedido', async details => {
    await setup();
    const reply = vi.fn();
    api.permissions.mock.lastCall![0](api.contents, details.permission, reply, { isMainFrame: true, ...details });
    expect(reply).toHaveBeenCalledWith(false);
    expect(api.check.mock.lastCall![0]()).toBe(false);
    const choose = vi.fn();
    api.displayMedia.mock.lastCall![0]({ frame: api.contents.mainFrame }, choose);
    expect(choose).toHaveBeenCalledWith({});
  });

  it('un renderer que no recibe stop pierde su permiso y se destruye', async () => {
    const { host, event, request, close } = await setup();
    await request(event);
    api.contents.send.mockImplementationOnce(() => { throw new Error('renderer cerrado'); });
    await expect(host.dispose('corte')).rejects.toThrow('renderer cerrado');
    expect(host.isActive()).toBe(false);
    expect(close).toHaveBeenCalledOnce();
    expect(api.destroy).toHaveBeenCalledTimes(1);
  });
});
