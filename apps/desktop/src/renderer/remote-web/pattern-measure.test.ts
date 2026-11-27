import { afterEach, expect, it, vi } from 'vitest';
import { bindPatternMeasurement } from './pattern-measure.js';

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
