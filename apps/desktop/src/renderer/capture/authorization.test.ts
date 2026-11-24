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
    },
    addEventListener: vi.fn(),
  });
  const first = media();
  let resolve!: (value: ReturnType<typeof media>) => void;
  const getMedia = vi.fn(() =>
    delayed
      ? new Promise<ReturnType<typeof media>>((done) => {
          resolve = done;
        })
      : Promise.resolve(first),
  );
  vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: getMedia } });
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
    getMedia,
    finish: () => resolve(first),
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

it('descarta una pista que Windows entrega después de caducar, antes de crear la conexión', async () => {
  const f = await fixture(true);
  expect(f.getMedia).toHaveBeenCalledOnce();
  f.clock.wall += 100;
  f.finish();
  await settle();
  expect(f.first.track.stop).toHaveBeenCalledOnce();
  expect(f.sent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'offer' }));
});

it('detiene también una nueva pista obtenida después de caducar un cambio de monitor', async () => {
  const f = await fixture();
  const other = media();
  let finish!: (s: typeof other) => void;
  f.getMedia.mockImplementationOnce(
    () =>
      new Promise<typeof other>((done) => {
        finish = done;
      }),
  );
  f.command({ type: 'switch-monitor', sourceId: 'other', monitorId: '2', sourceHeight: 800 });
  f.clock.wall += 100;
  await vi.advanceTimersByTimeAsync(100);
  finish(other);
  await settle();
  expect(f.first.track.stop).toHaveBeenCalledOnce();
  expect(other.track.stop).toHaveBeenCalledOnce();
  expect(f.replace).not.toHaveBeenCalled();
});
