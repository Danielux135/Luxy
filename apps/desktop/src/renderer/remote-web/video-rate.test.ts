import { describe, expect, it, vi } from 'vitest';
import { measureVideoRate } from './video-rate.js';

describe('frecuencia presentada en el visor', () => {
  it('descuenta los descartes, respeta el tiempo observado y deja de medir al cortar', () => {
    vi.useFakeTimers();
    try {
      let current = { totalVideoFrames: 17, droppedVideoFrames: 7, creationTime: 10, corruptedVideoFrames: 0 };
      const video = { getVideoPlaybackQuality: () => current };
      const report = vi.fn();
      const stop = measureVideoRate(video, report);
      current = { ...current, totalVideoFrames: 89, droppedVideoFrames: 13, creationTime: 3010 };
      vi.advanceTimersByTime(2000);
      expect(report).toHaveBeenLastCalledWith(22);
      current = { ...current, creationTime: 5010 };
      vi.advanceTimersByTime(2000);
      expect(report).toHaveBeenLastCalledWith(0);
      stop();
      vi.advanceTimersByTime(4000);
      expect(report).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
