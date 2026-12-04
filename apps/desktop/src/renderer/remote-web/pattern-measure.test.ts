import { afterEach, expect, it, vi } from 'vitest';
import { bindPatternMeasurement } from './pattern-measure.js';
import { sampleViewerFrames } from './pattern-frame-stats.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('no muestrea antes del clic y limpia la lectura al ocultar, cancelar o finalizar', () => {
  vi.useFakeTimers();
  const context = { drawImage: vi.fn(), getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(8 * 6 * 4) })) };
  const canvas = { width: 0, height: 0, getContext: () => context };
  const page = Object.assign(new EventTarget(), { hidden: false, createElement: vi.fn(() => canvas) });
  vi.stubGlobal('document', page);
  const output = { textContent: '' };
  const button = { textContent: 'Medir patrón de prueba', onclick: () => {} };
  let frame!: VideoFrameRequestCallback;
  const video = { srcObject: {}, videoWidth: 1920, videoHeight: 1080,
    requestVideoFrameCallback: vi.fn((fn: typeof frame) => { frame = fn; return 42; }),
    cancelVideoFrameCallback: vi.fn() };
  const end = bindPatternMeasurement(video as unknown as HTMLVideoElement, button as unknown as HTMLButtonElement, output as HTMLElement);
  expect(page.createElement).not.toHaveBeenCalled();
  expect(video.requestVideoFrameCallback).not.toHaveBeenCalled();
  button.onclick();
  expect(context.drawImage).not.toHaveBeenCalled();
  frame(5, { presentationTime: 5, width: 1920, height: 1080 } as VideoFrameCallbackMetadata);
  expect(context.getImageData).toHaveBeenCalledWith(0, 0, 8, 6);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(output.textContent).toContain('ocultar');
  expect(canvas.width).toBe(0);
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(42);
  page.hidden = false;
  button.onclick(); button.onclick();
  expect(output.textContent).toBe('Medición cancelada.');
  button.onclick(); end();
  expect(output.textContent).toContain('sesión');
  button.onclick();
  vi.advanceTimersByTime(4000);
  expect(output.textContent).toContain('Sin marca');
  expect(vi.getTimerCount()).toBe(0);
});

it('sigue midiendo recepción y decodificación durante una congelación sin callbacks de imagen', async () => {
  vi.useFakeTimers();
  const marker = new Uint8ClampedArray(8 * 6 * 4);
  for (let bit = 0; bit < 8; bit++) {
    marker[(3 * 8 + bit) * 4] = 255;
    marker[((0xa6 & (1 << bit) ? 4 : 5) * 8 + bit) * 4] = 255;
  }
  const ctx = { drawImage: vi.fn(), getImageData: () => ({ data: marker }) };
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    hidden: false, createElement: () => ({ getContext: () => ctx }),
  }));
  const button = { textContent: '', onclick: () => {} };
  const output = { textContent: '' };
  let present!: VideoFrameRequestCallback;
  const video = { srcObject: {}, videoWidth: 1920, videoHeight: 1080,
    requestVideoFrameCallback: (fn: typeof present) => { present = fn; return 1; }, cancelVideoFrameCallback: vi.fn(),
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 8, droppedVideoFrames: 1 }),
  } as unknown as HTMLVideoElement;
  let count = 0;
  const getStats = vi.fn(async () => new Map([
    ['other', { type: 'inbound-rtp', kind: 'video', id: 'other', trackIdentifier: 'other', framesReceived: 0 }],
    ['video', { type: 'inbound-rtp', kind: 'video', id: 'video', trackIdentifier: 'active',
      framesReceived: count++ * 7, framesDecoded: 3 }],
  ]));
  const receiver = { track: { id: 'active' }, getStats } as unknown as RTCRtpReceiver;
  bindPatternMeasurement(video, button as unknown as HTMLButtonElement, output as HTMLElement, () => receiver);
  button.onclick();
  await vi.advanceTimersByTimeAsync(500);
  expect(getStats).not.toHaveBeenCalled();
  const start = performance.now();
  const meta = { presentationTime: start, width: 1920, height: 1080 } as VideoFrameCallbackMetadata;
  present(start, meta);
  await vi.advanceTimersByTimeAsync(2100);
  present(start + 2100, { ...meta, presentationTime: start + 2100 });
  await vi.advanceTimersByTimeAsync(8100);
  expect(getStats).toHaveBeenCalledTimes(11);
  expect(output.textContent).toContain('0.1 fps distintos de media');
  expect(output.textContent).toContain(new Date(performance.timeOrigin + start).toISOString());
  expect(output.textContent).toContain('Recibidos completos   7 7 7 7 7 7 7 7 7 7');
  expect(output.textContent).toContain('Decodificados   0 0 0 0 0 0 0 0 0 0');
  expect(output.textContent).toContain('Presentados   0 0 0 0 0 0 0 0 0 0');
  expect(output.textContent).toContain('Muestras de imagen   1 0 1 0 0 0 0 0 0 0');
  expect(output.textContent).toContain('Marcas distintas   1 0 0 0 0 0 0 0 0 0');
  expect(vi.getTimerCount()).toBe(0);
});

it('marca los contadores ausentes o reiniciados y cancela las lecturas pendientes', async () => {
  vi.useFakeTimers();
  const reports = [
    { id: 'a', framesReceived: 95 },
    { id: 'a', framesReceived: 2 },
    { id: 'a', framesReceived: 9 },
    { id: 'b', framesReceived: 300 },
  ];
  const getStats = vi.fn(async () => {
    const row = reports.shift();
    if (!row) throw new Error('Se cerró la pista');
    return new Map([[row.id, { type: 'inbound-rtp', kind: 'video', ...row }]]);
  });
  const sampling = sampleViewerFrames(performance.now(), {} as HTMLVideoElement,
    { track: { id: 'video' }, getStats } as unknown as RTCRtpReceiver);
  await vi.advanceTimersByTimeAsync(5000);
  sampling.stop();
  await vi.advanceTimersByTimeAsync(10000);
  expect(sampling.report()).toContain('Recibidos completos   – 7 – – – – – – – –');
  expect(sampling.report()).toContain('Decodificados   – – – – – – – – – –');
  expect(sampling.report()).toContain('Presentados   – – – – – – – – – –');
  expect(getStats).toHaveBeenCalledTimes(6);
});
