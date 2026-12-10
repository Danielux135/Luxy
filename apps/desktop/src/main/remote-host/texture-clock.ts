import { setTimeout as sleep } from 'node:timers/promises';
import { openWindowsFrameTimer } from './windows-frame-timer.mjs';

type FrameTimer = Awaited<ReturnType<typeof openWindowsFrameTimer>>;

/** Una lectura en vuelo por CaptureHost. El cierre también cancela la espera de compatibilidad. */
export class TextureClock {
  private readonly stop = new AbortController();
  private timer: FrameTimer | null = null;
  private unavailable = false;

  constructor(private readonly open = openWindowsFrameTimer) {}

  async wait(delayMs: number): Promise<void> {
    if (this.stop.signal.aborted) return;
    const end = performance.now() + delayMs;
    if (!this.unavailable) {
      try {
        if (!this.timer) {
          const created = await this.open();
          if (this.stop.signal.aborted) { created.close(); return; }
          this.timer = created;
        }
        const remaining = end - performance.now();
        if (remaining > 0) await this.timer.wait(remaining);
        return;
      } catch {
        this.timer?.close();
        this.timer = null;
        this.unavailable = true;
      }
    }
    const remaining = end - performance.now();
    if (remaining <= 0 || this.stop.signal.aborted) return;
    try { await sleep(Math.ceil(remaining), undefined, { signal: this.stop.signal }); }
    catch (error) { if (!this.stop.signal.aborted) throw error; }
  }

  close(): void {
    this.stop.abort();
    this.timer?.close();
    this.timer = null;
  }
}
