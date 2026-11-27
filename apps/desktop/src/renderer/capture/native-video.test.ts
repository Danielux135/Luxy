import { afterEach, expect, it, vi } from 'vitest';
import { NativeVideo } from './native-video.js';
import { installCanvas, testFrame } from './native-video-fixture.js';
import type { NativeFrameResult } from '../../shared/capture-ipc.js';

function setup() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const stop = vi.fn();
  const view = installCanvas({ getTracks: () => [{ stop }] });
  const read = vi.fn(async (): Promise<NativeFrameResult> => testFrame());
  const authorized = vi.fn(() => true);
  const lost = vi.fn();
  const resized = vi.fn();
  const video = new NativeVideo(read, authorized, lost, resized);
  return { ...view, read, stop, authorized, lost, resized, video };
}

function pendingFrame() {
  let resolve!: (frame: ReturnType<typeof testFrame> | null) => void;
  const promise = new Promise<ReturnType<typeof testFrame> | null>(done => { resolve = done; });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('pinta los bytes RGBA y obtiene una sola pista aunque cambien monitor y dimensiones', async () => {
  const f = setup();
  await f.video.start();
  expect(f.canvas.captureStream).toHaveBeenCalledWith();
  expect(f.canvas.captureStream.mock.invocationCallOrder[0]!).toBeLessThan(f.context.putImageData.mock.invocationCallOrder[0]!);
  const first = f.context.putImageData.mock.calls[0]![0];
  expect(Array.from(first.data)).toEqual(Array(16).fill(1));
  f.video.switchMonitor();
  expect(f.context.clearRect).toHaveBeenCalledWith(0, 0, 2, 2);
  f.read.mockResolvedValueOnce(testFrame(4, 3, 27));
  await vi.advanceTimersByTimeAsync(34);
  const next = f.context.putImageData.mock.calls[1]![0];
  expect([next.width, next.height]).toEqual([4, 3]);
  expect(f.resized.mock.calls).toEqual([[2], [3]]);
  expect(Array.from(next.data)).toEqual(Array(48).fill(27));
  expect(f.canvas.captureStream).toHaveBeenCalledTimes(1);
  f.video.stop();
  expect(f.stop).toHaveBeenCalledTimes(1);
  expect([f.canvas.width, f.canvas.height]).toEqual([0, 0]);
});

it('incluye el coste de leer el fotograma en los treinta intervalos por segundo', async () => {
  const f = setup();
  const starts: number[] = [];
  f.read.mockImplementation(() => new Promise(resolve => {
    starts.push(performance.now());
    setTimeout(() => resolve(testFrame()), 18);
  }));
  const opening = f.video.start();
  await vi.advanceTimersByTimeAsync(1010);
  await opening;
  f.video.stop();
  await vi.advanceTimersByTimeAsync(100);
  expect(starts).toHaveLength(30);
  expect(f.context.putImageData).toHaveBeenCalledTimes(30);
  for (let i = 1; i < starts.length; ++i) {
    const interval = starts[i]! - starts[i - 1]!;
    expect(interval).toBeGreaterThanOrEqual(1000 / 30);
    expect(interval).toBeLessThanOrEqual(35);
  }
});

it('una lectura lenta no acumula peticiones ni provoca una ráfaga al responder', async () => {
  const f = setup();
  await f.video.start();
  const held = pendingFrame();
  f.read.mockImplementationOnce(() => held.promise);
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.read).toHaveBeenCalledTimes(2);
  f.video.switchMonitor();
  held.resolve(testFrame(9, 9));
  await vi.advanceTimersByTimeAsync(20);
  expect(f.read).toHaveBeenCalledTimes(3);
  expect(f.context.putImageData).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(20);
  expect(f.read).toHaveBeenCalledTimes(4);
  f.video.stop();
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.read).toHaveBeenCalledTimes(4);
});

it('una pantalla inmóvil se repinta una vez por segundo para un receptor tardío y se borra al cambiar de monitor', async () => {
  const f = setup();
  await f.video.start();
  f.read.mockResolvedValue('unchanged');
  await vi.advanceTimersByTimeAsync(350);
  expect(f.read.mock.calls.length).toBeGreaterThan(3);
  expect(f.context.putImageData).toHaveBeenCalledTimes(1);
  expect(f.lost).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(645);
  expect(f.context.putImageData).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(155);
  expect(f.context.putImageData).toHaveBeenCalledTimes(2);
  f.video.switchMonitor();
  expect(f.context.clearRect).toHaveBeenCalledWith(0, 0, 2, 2);
  await vi.advanceTimersByTimeAsync(67);
  expect(f.lost).toHaveBeenCalledOnce();
  expect(f.context.putImageData).toHaveBeenCalledTimes(2);
  f.video.stop();
});

it.each(['corte', 'revocación', 'monitor'] as const)(
  'una confirmación de pantalla inmóvil que llega tras %s no refresca los píxeles anteriores', async action => {
    const f = setup();
    await f.video.start();
    let confirm!: (result: 'unchanged') => void;
    f.read.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
    await vi.advanceTimersByTimeAsync(1250);
    if (action === 'corte') f.video.stop();
    if (action === 'revocación') f.authorized.mockReturnValue(false);
    if (action === 'monitor') {
      f.video.switchMonitor();
      expect(f.context.clearRect).toHaveBeenCalledWith(0, 0, 2, 2);
      f.read.mockResolvedValueOnce(testFrame(2, 2, 77));
      f.read.mockResolvedValue('unchanged');
    }
    confirm('unchanged');
    await vi.advanceTimersByTimeAsync(1200);
    const draws = f.context.putImageData.mock.calls.map(call => call[0].data[0]);
    expect(draws).toEqual(action === 'monitor' ? [1, 77, 77] : [1]);
    f.video.stop();
  },
);

it('un arranque nuevo espera al IPC del anterior y descarta el fotograma de ese intento', async () => {
  const a = setup();
  const held = pendingFrame();
  a.read.mockImplementationOnce(() => held.promise);
  const opening = a.video.start();
  a.video.stop();
  const readB = vi.fn(async () => testFrame(4, 4));
  const b = new NativeVideo(readB, () => true, vi.fn());
  const next = b.start();
  expect(readB).not.toHaveBeenCalled();
  held.resolve(testFrame(9, 9));
  expect(await opening).toBeNull();
  await next;
  expect(readB).toHaveBeenCalledTimes(1);
  expect(a.context.putImageData).toHaveBeenCalledTimes(1);
  expect(a.context.putImageData.mock.calls[0]![0].width).toBe(4);
  b.stop();
});

it('la revocación durante una lectura no dibuja sus píxeles ni vuelve a pedir frames', async () => {
  const f = setup();
  await f.video.start();
  const held = pendingFrame();
  f.read.mockImplementationOnce(() => held.promise);
  await vi.advanceTimersByTimeAsync(67);
  f.authorized.mockReturnValue(false);
  held.resolve(testFrame(9, 9));
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.context.putImageData).toHaveBeenCalledTimes(1);
  expect(f.read).toHaveBeenCalledTimes(2);
  f.video.stop();
});

it('un frame nulo al iniciar da un fallo de fuente sin crear pista, y tras arrancar corta la sesión', async () => {
  const f = setup();
  f.read.mockResolvedValueOnce(null);
  await expect(f.video.start()).rejects.toMatchObject({ name: 'NotReadableError' });
  expect(f.canvas.captureStream).not.toHaveBeenCalled();
  await f.video.start();
  f.read.mockResolvedValueOnce(null);
  await vi.advanceTimersByTimeAsync(670);
  expect(f.lost).toHaveBeenCalledTimes(1);
  expect(f.read).toHaveBeenCalledTimes(3);
  f.video.stop();
});
