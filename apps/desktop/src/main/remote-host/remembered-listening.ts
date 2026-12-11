const firstRetryMs = 1000;
const limitRetryMs = 30_000;

export class RememberedListening {
  private peerId: string | undefined;
  private paused = false;
  private epoch = 0;
  private opening: number | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryMs = firstRetryMs;
  private readySince: number | undefined;

  constructor(
    private readonly candidates: () => readonly string[],
    private readonly busy: () => boolean,
    private readonly open: (peerId: string, current: () => boolean) => Promise<boolean>,
  ) {}

  /** Una elección explícita también reanuda una escucha cortada por el operador. */
  select(peerId: string): void {
    if (this.peerId !== peerId || this.paused) {
      this.suspend();
      this.retryMs = firstRetryMs;
    }
    this.peerId = peerId;
    this.paused = false;
    this.readySince = Date.now();
  }

  suspend(): void {
    this.epoch++;
    this.opening = undefined;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  pause(): void {
    this.paused = true;
    this.suspend();
  }

  resetScope(): void {
    this.suspend();
    this.peerId = undefined;
    this.paused = false;
    this.retryMs = firstRetryMs;
    this.readySince = undefined;
  }

  forget(peerId: string): void {
    // Un veto nunca cambia la escucha a un segundo aparato en silencio.
    if (this.peerId === peerId) this.pause();
  }

  expects(peerId: string): boolean {
    return !this.paused && this.peerId === peerId && this.candidates().includes(peerId);
  }

  expectsAnother(peerId: string): boolean {
    return this.peerId !== undefined && this.peerId !== peerId && this.expects(this.peerId);
  }

  status(): { state: 'choosing' } | { state: 'opening' | 'retrying'; peerId: string } | undefined {
    if (this.paused) return;
    if (this.peerId && this.retryTimer !== undefined) return { state: 'retrying', peerId: this.peerId };
    if (this.peerId && this.opening !== undefined) return { state: 'opening', peerId: this.peerId };
    if (!this.peerId && this.candidates().length > 1) return { state: 'choosing' };
  }

  start(): void {
    if (this.paused || this.opening !== undefined || this.retryTimer !== undefined || this.busy()) return;
    const candidates = this.candidates();
    const peerId = this.peerId ?? (candidates.length === 1 ? candidates[0] : undefined);
    if (!peerId || !candidates.includes(peerId)) return;
    this.peerId = peerId;
    const epoch = this.epoch;
    this.opening = epoch;
    const current = () => this.epoch === epoch && this.expects(peerId);
    void this.open(peerId, current).then(ready => {
      if (ready && current()) this.readySince = Date.now();
    }).catch(() => {
      if (current()) this.retry(peerId);
    }).finally(() => {
      if (this.opening === epoch) this.opening = undefined;
    });
  }

  retry(peerId: string): void {
    if (!this.expects(peerId) || this.retryTimer !== undefined) return;
    if (this.readySince !== undefined && Date.now() - this.readySince >= limitRetryMs) {
      this.retryMs = firstRetryMs;
    }
    this.readySince = undefined;
    const delay = this.retryMs;
    this.retryMs = Math.min(limitRetryMs, delay * 2);
    const epoch = this.epoch;
    this.retryTimer = setTimeout(() => {
      if (this.epoch !== epoch) return;
      this.retryTimer = undefined;
      this.start();
    }, delay);
    this.retryTimer.unref?.();
  }
}
