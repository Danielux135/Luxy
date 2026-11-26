import { installCanvas, testFrame } from './native-video-fixture.js';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaptureDeadline, ToCapture } from '../../shared/capture-ipc.js';

function media() {
  const track = { stop: vi.fn() };
  return {
    track,
    getTracks: () => [track],
    getVideoTracks: () => [track],
    getAudioTracks: () => [],
  };
}

async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

async function fixture(delayed = false) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const clock = { wall: 10000, monotonic: 1000 };
  vi.spyOn(Date, 'now').mockImplementation(() => clock.wall);
  vi.stubGlobal('performance', { timeOrigin: 0, now: () => clock.monotonic });
  let command!: (value: ToCapture) => void;
  const sent = vi.fn();
  vi.stubGlobal('window', {
    luxyCapture: {
      onCommand: (fn: typeof command) => {
        command = fn;
      },
      send: sent,
      readNativeFrame: () => readFrame(),
    },
    addEventListener: vi.fn(),
  });
  const first = media();
  const { context, canvas } = installCanvas(first);
  let resolve!: (value: ReturnType<typeof testFrame>) => void;
  const readFrame = vi.fn(() =>
    delayed
      ? new Promise<ReturnType<typeof testFrame>>((done) => {
          resolve = done;
        })
      : Promise.resolve(testFrame()),
  );
  vi.stubGlobal('RTCRtpSender', { getCapabilities: () => null });
  const close = vi.fn();
  const replace = vi.fn();
  vi.stubGlobal(
    'RTCPeerConnection',
    class {
      close = close;
      addTransceiver() {
        return {
          sender: {
            getParameters: () => ({ encodings: [] }),
            setParameters: vi.fn(),
            replaceTrack: replace,
          },
        };
      }
      createDataChannel() {
        return { readyState: 'connecting', send: vi.fn() };
      }
      async createOffer() {
        return { sdp: 'v=0' };
      }
      setLocalDescription() {}
    },
  );
  await import('./main.js');
  const deadline = (ms: number): CaptureDeadline => ({
    wall: clock.wall + ms,
    monotonic: clock.monotonic + ms,
  });
  const start: ToCapture = {
    type: 'start',
    sessionId: 'fixture',
    deadline: deadline(100),
    sourceId: 'fixture',
    monitorId: '1',
    sourceHeight: 800,
    quality: { preset: 'balanced' },
    iceServers: [],
    audio: false,
  };
  command(start);
  await settle();
  return {
    clock,
    command,
    sent,
    first,
    close,
    replace,
    deadline,
    readFrame, context, canvas,
    finish: () => resolve(testFrame()),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

it.each(['pared', 'monotónico'] as const)(
  'cierra WebRTC y la pista por su propio reloj %s si el main queda detenido',
  async (which) => {
    const f = await fixture();
    expect(f.sent).toHaveBeenCalledWith({ type: 'offer', sdp: 'v=0' });
    f.command({ type: 'authorization', sessionId: 'otro', deadline: f.deadline(10000) });
    if (which === 'pared') f.clock.wall += 100;
    else {
      f.clock.monotonic += 100;
      f.clock.wall -= 1000;
    }
    await vi.advanceTimersByTimeAsync(100);
    expect(f.first.track.stop).toHaveBeenCalledOnce();
    expect(f.close).toHaveBeenCalledOnce();
  },
);

it('sólo una ampliación a tiempo de la propia sesión conserva la captura hasta el nuevo plazo', async () => {
  const f = await fixture();
  f.clock.wall += 20;
  f.clock.monotonic += 20;
  f.command({ type: 'authorization', sessionId: 'fixture', deadline: f.deadline(200) });
  f.clock.wall += 100;
  f.clock.monotonic += 100;
  await vi.advanceTimersByTimeAsync(100);
  expect(f.close).not.toHaveBeenCalled();
  f.clock.wall += 100;
  f.clock.monotonic += 100;
  await vi.advanceTimersByTimeAsync(100);
  expect(f.close).toHaveBeenCalledOnce();
});

it('un IPC tardío no revive el permiso aunque el temporizador siga pendiente', async () => {
  const f = await fixture();
  f.clock.monotonic += 100;
  f.command({ type: 'authorization', sessionId: 'fixture', deadline: f.deadline(300) });
  expect(f.first.track.stop).toHaveBeenCalledOnce();
  expect(f.close).toHaveBeenCalledOnce();
});

it('descarta un fotograma que Windows entrega después de caducar, antes de crear pista o conexión', async () => {
  const f = await fixture(true);
  expect(f.readFrame).toHaveBeenCalledOnce();
  f.clock.wall += 100;
  f.finish();
  await settle();
  expect(f.canvas.captureStream).not.toHaveBeenCalled();
  expect(f.context.putImageData).not.toHaveBeenCalled();
  expect(f.sent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'offer' }));
});

it('descarta un fotograma tardío al cambiar de monitor y vencer, sin reactivar la pista', async () => {
  const f = await fixture();
  let finish!: (frame: ReturnType<typeof testFrame>) => void;
  f.readFrame.mockImplementationOnce(() => new Promise(done => { finish = done; }));
  await vi.advanceTimersByTimeAsync(67);
  f.command({ type: 'switch-monitor', sourceId: 'other', monitorId: '2', sourceHeight: 800 });
  f.clock.wall += 100;
  await vi.advanceTimersByTimeAsync(100);
  finish(testFrame(4, 4));
  await settle();
  expect(f.first.track.stop).toHaveBeenCalledOnce();
  expect(f.context.putImageData).toHaveBeenCalledTimes(1);
  expect(f.replace).not.toHaveBeenCalled();
});
