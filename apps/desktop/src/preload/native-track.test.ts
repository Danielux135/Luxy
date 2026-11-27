import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CAPTURE_CHANNEL } from '../shared/channels.js';

class TestFrame {
  readonly close = vi.fn();
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly bytes: Uint8Array;

  constructor(source: Uint8Array | TestFrame, options?: { codedWidth?: number; codedHeight?: number }) {
    this.bytes = source instanceof TestFrame ? source.bytes : source;
    this.displayWidth = source instanceof TestFrame ? source.displayWidth : options?.codedWidth ?? 1;
    this.displayHeight = source instanceof TestFrame ? source.displayHeight : options?.codedHeight ?? 1;
  }
}

type ReceivedTexture = { getVideoFrame(): TestFrame; release(): void };
type TextureReceiver = (event: { importedSharedTexture: ReceivedTexture }) => Promise<void>;

const ipc = vi.hoisted(() => ({
  invoke: vi.fn<(channel: string) => Promise<unknown>>(),
  register: vi.fn<(receive: TextureReceiver) => void>(),
}));
vi.mock('electron', () => ({
  ipcRenderer: { invoke: ipc.invoke },
  sharedTexture: { setSharedTextureReceiver: ipc.register },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { resolve, promise };
}

function texture() {
  const frame = new TestFrame(new Uint8Array([1, 2, 3, 255]));
  return { frame, getVideoFrame: vi.fn(() => frame), release: vi.fn() };
}

beforeEach(() => {
  vi.resetModules();
  ipc.invoke.mockReset();
  ipc.register.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); });

async function fixture() {
  const write = vi.fn(async (_frame: TestFrame) => {});
  const abort = vi.fn(async () => {});
  const stop = vi.fn();
  class TestTrack {
    readonly stop = stop;
    readonly writable = { getWriter: () => ({ write, abort }) };
  }
  class TestVideo { srcObject: unknown; }
  const element = new TestVideo();
  vi.stubGlobal('MediaStreamTrackGenerator', TestTrack);
  vi.stubGlobal('VideoFrame', TestFrame);
  vi.stubGlobal('HTMLVideoElement', TestVideo);
  vi.stubGlobal('document', { getElementById: () => element });
  vi.stubGlobal('MediaStream', class { constructor(public readonly tracks: TestTrack[]) {} });

  const native = await import('./native-track.js');
  expect(native.prepareNativeTrack()).toBe(true);
  const receive = ipc.register.mock.calls[0]![0];
  async function prepareFrame() {
    const confirm = deferred<'texture'>();
    ipc.invoke.mockReturnValueOnce(confirm.promise);
    const reading = native.readTrackFrame();
    const imported = texture();
    await receive({ importedSharedTexture: imported });
    confirm.resolve('texture');
    expect(await reading).toEqual({ kind: 'native-track', width: 1, height: 1 });
    return imported;
  }
  // Un puente puede rechazar la operación o ignorarla. Lo que debe vigilarse
  // es que ningún fotograma de la fuente revocada llegue al escritor.
  const attempt = (repeat: boolean) => native.publishTrackFrame(repeat).catch(() => {});
  return { ...native, write, abort, stop, receive, prepareFrame, attempt };
}

it('una textura recibida sin solicitud se libera sin obtener ni publicar su imagen', async () => {
  const f = await fixture();
  const stray = texture();
  await f.receive({ importedSharedTexture: stray });
  expect(stray.release).toHaveBeenCalledOnce();
  expect(stray.getVideoFrame).not.toHaveBeenCalled();
  await f.attempt(false);
  expect(f.write).not.toHaveBeenCalled();
});

it('una textura en vuelo solo se publica tras la confirmación del main y la orden de publicación', async () => {
  const f = await fixture();
  const confirm = deferred<'texture'>();
  ipc.invoke.mockReturnValueOnce(confirm.promise);
  const reading = f.readTrackFrame();
  const imported = texture();
  await f.receive({ importedSharedTexture: imported });
  await f.attempt(false);
  expect(imported.release).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
  confirm.resolve('texture');
  await reading;
  expect(f.write).not.toHaveBeenCalled();
  await f.publishTrackFrame(false);
  expect(f.write).toHaveBeenCalledTimes(1);
  const sent = f.write.mock.calls[0]![0];
  expect(sent.bytes).toEqual(imported.frame.bytes);
  await vi.waitFor(() => expect(sent.close).toHaveBeenCalledOnce(), { interval: 1, timeout: 500 });
  await f.attempt(false);
  expect(f.write).toHaveBeenCalledTimes(1);
});

it.each(['monitor', 'stop'] as const)('una respuesta de textura tardía tras %s no repuebla la caché', async scope => {
  const f = await fixture();
  const confirm = deferred<'texture'>();
  ipc.invoke.mockReturnValueOnce(confirm.promise);
  const reading = f.readTrackFrame();
  const imported = texture();
  await f.receive({ importedSharedTexture: imported });
  f.releaseTrackFrames(scope);
  confirm.resolve('texture');
  expect(await reading).toBeNull();
  expect(imported.frame.close).toHaveBeenCalledOnce();
  await f.attempt(false); await f.attempt(true);
  expect(f.write).not.toHaveBeenCalled();
});

it('descartar una lectura preparada por pérdida de permiso impide que se publique', async () => {
  const f = await fixture();
  const imported = await f.prepareFrame();
  f.releaseTrackFrames('pending');
  await f.attempt(false);
  expect(imported.frame.close).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

it('la repetición de un escritorio inmóvil consume una sola lectura revalidada', async () => {
  const f = await fixture();
  await f.prepareFrame();
  await f.publishTrackFrame(false);
  await f.attempt(true);
  expect(f.write).toHaveBeenCalledTimes(1);
  ipc.invoke.mockResolvedValueOnce('unchanged');
  expect(await f.readTrackFrame()).toBe('unchanged');
  await f.publishTrackFrame(true);
  await f.attempt(true);
  expect(f.write).toHaveBeenCalledTimes(2);
});

it.each(['monitor', 'stop'] as const)('al recibir %s se libera también la última imagen publicada', async scope => {
  const f = await fixture();
  const original = await f.prepareFrame();
  await f.publishTrackFrame(false);
  ipc.invoke.mockResolvedValueOnce('unchanged');
  await f.readTrackFrame();
  f.releaseTrackFrames(scope);
  await f.attempt(true);
  expect(f.write).toHaveBeenCalledTimes(1);
  expect(original.frame.close).toHaveBeenCalledOnce();
  if (scope === 'stop') {
    expect(f.stop).toHaveBeenCalledOnce();
    expect(f.abort).toHaveBeenCalledOnce();
  }
});


it('una publicación en cola detrás del writer no cruza un corte', async () => {
  const f = await fixture();
  const written = deferred<void>();
  f.write.mockReturnValueOnce(written.promise);
  await f.prepareFrame();
  await f.publishTrackFrame(false);
  await f.prepareFrame();
  const queued = f.publishTrackFrame(false);
  expect(f.write).toHaveBeenCalledTimes(1);
  f.releaseTrackFrames('stop');
  written.resolve();
  await queued;
  expect(f.write).toHaveBeenCalledTimes(1);
  expect(f.stop).toHaveBeenCalledOnce();
});

it('si falla la importación GPU recupera por IPC los píxeles RGBA de la misma lectura autorizada', async () => {
  const f = await fixture();
  const pixels = new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]);
  ipc.invoke.mockResolvedValueOnce('retry-pixels').mockResolvedValueOnce({ width: 2, height: 1, rgba: pixels.buffer });
  expect(await f.readTrackFrame()).toEqual({ kind: 'native-track', width: 2, height: 1 });
  expect(ipc.invoke.mock.calls).toEqual([[CAPTURE_CHANNEL.readNativeTexture], [CAPTURE_CHANNEL.readNativeFrame]]);
  expect(f.write).not.toHaveBeenCalled();
  await f.publishTrackFrame(false);
  expect(f.write.mock.calls[0]![0].bytes).toEqual(pixels);
});

it('un cambio de monitor mientras se solicita la vía RGBA descarta también esos píxeles', async () => {
  const f = await fixture();
  const pixelsStarted = deferred<void>(), reply = deferred<unknown>();
  ipc.invoke.mockResolvedValueOnce('retry-pixels').mockImplementationOnce(() => {
    pixelsStarted.resolve();
    return reply.promise;
  });
  const reading = f.readTrackFrame();
  await pixelsStarted.promise;
  f.releaseTrackFrames('monitor');
  reply.resolve({ width: 1, height: 1, rgba: new Uint8Array([1, 2, 3, 255]).buffer });
  expect(await reading).toBeNull();
  await f.attempt(false);
  expect(f.write).not.toHaveBeenCalled();
});
