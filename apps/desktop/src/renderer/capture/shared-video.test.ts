import { afterEach, expect, it, vi } from 'vitest';
import { NativeVideo } from './native-video.js';
import type { NativeTrackBridge, PreparedTrackFrame } from '../../shared/capture-ipc.js';

function fixture() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const source = { kind: 'native-track', width: 1920, height: 1080 } as const;
  const stream = { getTracks: () => [{ stop: vi.fn() }] };
  const element = { remove: vi.fn(), srcObject: stream };
  const context = { clearRect: vi.fn() };
  vi.stubGlobal('document', { body: { append: vi.fn() },
    createElement: (tag: string) => tag === 'video' ? element : { getContext: () => context } });
  const read = vi.fn<NativeTrackBridge['readTrackFrame']>().mockResolvedValue('unchanged');
  read.mockResolvedValueOnce(source);
  const track = { readTrackFrame: read, publishTrackFrame: vi.fn(async () => {}), releaseTrackFrames: vi.fn() };
  const current = vi.fn(() => true);
  const lost = vi.fn();
  const video = new NativeVideo(read, current, lost, undefined, false, track);
  return { video, read, source, stream, track, current, lost, element };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('usa la pista de Luxy, refresca el escritorio estático y libera la pista al terminar', async () => {
  const f = fixture();
  expect(await f.video.start()).toBe(f.stream);
  expect(f.track.publishTrackFrame.mock.calls).toEqual([[false]]);
  await vi.advanceTimersByTimeAsync(1150);
  expect(f.track.publishTrackFrame.mock.calls).toEqual([[false], [true]]);
  f.video.stop();
  expect(f.track.releaseTrackFrames).toHaveBeenCalledWith('stop');
  expect(f.element.remove).toHaveBeenCalledOnce();
});

it.each(['permiso', 'monitor', 'cierre'] as const)('descarta la textura pendiente tras un cambio de %s', async reason => {
  const f = fixture();
  await f.video.start();
  let resolve!: (frame: PreparedTrackFrame) => void;
  f.read.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  await vi.advanceTimersByTimeAsync(20);
  if (reason === 'permiso') f.current.mockReturnValue(false);
  if (reason === 'monitor') f.video.switchMonitor();
  if (reason === 'cierre') f.video.stop();
  resolve(f.source);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.track.releaseTrackFrames).toHaveBeenCalledWith('pending');
  expect(f.track.publishTrackFrame).toHaveBeenCalledTimes(1);
  f.video.stop();
});
