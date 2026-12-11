import { installCanvas, testFrame } from './native-video-fixture.js';
import { afterEach, expect, it, vi } from 'vitest';
import { toCaptureSchema, type ToCapture } from '../../shared/capture-ipc.js';

function channel() {
  return {
    readyState: 'connecting', onopen: null as (() => void) | null, send: vi.fn<(raw: string) => void>(),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('el renderer envía la pausa pendiente y la reanudación por el canal fiable, y las descarta al cerrar', async () => {
  const input = channel();
  const control = channel();
  const track = { stop: vi.fn() };
  const stream = { getVideoTracks: () => [track], getAudioTracks: () => [], getTracks: () => [track] };
  const sender = { getParameters: () => ({ encodings: [] }), setParameters: vi.fn() };
  const sent = vi.fn();
  let command!: (message: ToCapture) => void;
  vi.stubGlobal('window', {
    luxyCapture: { onCommand: (listener: typeof command) => { command = listener; }, send: sent, readNativeFrame: async () => testFrame() },
    addEventListener: vi.fn(),
  });
  installCanvas(stream);
  vi.stubGlobal('RTCRtpSender', { getCapabilities: () => null });
  vi.stubGlobal('RTCPeerConnection', class {
    addTransceiver() { return { sender }; }
    createDataChannel(label: string) { return label === 'luxy-control' ? control : input; }
    async createOffer() { return { sdp: 'v=0' }; }
    setLocalDescription() {}
    close() {}
  });
  await import('./main.js');
  const start = toCaptureSchema.parse({
    type: 'start', sessionId: 'fixture', sourceId: 'fixture', monitorId: '1',
    deadline: { wall: Date.now() + 45000, monotonic: Math.floor(performance.timeOrigin + performance.now() + 45000) },
    sourceHeight: 1080, quality: { preset: 'balanced' },
  });
  command(start);
  await vi.waitFor(() => expect(sent).toHaveBeenCalledWith({ type: 'offer', sdp: 'v=0' }));
  const paused = { type: 'input.protection', paused: true } as const;
  const resumed = { type: 'input.protection', paused: false } as const;
  command(paused);
  expect(control.send).not.toHaveBeenCalled();
  control.readyState = 'open';
  control.onopen?.();
  command(resumed);
  const notices = () => control.send.mock.calls.map(([raw]) => JSON.parse(raw))
    .filter(notice => notice.type === 'input.protection');
  expect(notices()).toEqual([paused, resumed]);
  const revoked = { type: 'input.revoked' } as const;
  control.readyState = 'connecting';
  command(revoked);
  command(resumed);
  control.readyState = 'open';
  control.onopen?.();
  const delivery = control.send.mock.calls.map(([raw]) => JSON.parse(raw)).filter(notice => notice.type.startsWith('input.'));
  expect(delivery).toEqual([paused, resumed, paused, revoked]);
  expect(input.send).not.toHaveBeenCalled();
  command({ type: 'stop', reason: 'fixture' });
  expect(track.stop).toHaveBeenCalledOnce();
  sent.mockClear();
  control.send.mockClear();
  control.readyState = 'connecting';
  command(start);
  await vi.waitFor(() => expect(sent).toHaveBeenCalledWith({ type: 'offer', sdp: 'v=0' }));
  control.readyState = 'open';
  control.onopen?.();
  expect(notices()).toEqual([]);
  expect(control.send.mock.calls.map(([raw]) => JSON.parse(raw))).not.toContainEqual(revoked);
  command({ type: 'stop', reason: 'fixture' });
});
