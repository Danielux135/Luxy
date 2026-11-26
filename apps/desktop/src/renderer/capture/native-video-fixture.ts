import { vi } from 'vitest';

export function testFrame(width = 2, height = 2, color = 1) {
  return { width, height, rgba: new Uint8Array(width * height * 4).fill(color) };
}

export function installCanvas(stream: { getTracks(): unknown[] }) {
  const context = {
    createImageData: (width: number, height: number) => ({
      width, height, data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: vi.fn(),
    clearRect: vi.fn(),
  };
  const canvas = {
    width: 0, height: 0, getContext: () => context, captureStream: vi.fn(() => stream),
  };
  vi.stubGlobal('document', { createElement: () => canvas });
  return { canvas, context };
}
