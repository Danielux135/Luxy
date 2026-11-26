import type { NativeCaptureFrame } from '../../shared/capture-ipc.js';

const frameInterval = Math.ceil(1000 / 15);
type ReadFrame = () => Promise<NativeCaptureFrame | null>;

// Una lectura de la sesión anterior también cuenta hasta que responde el proceso principal.
let reading: Promise<NativeCaptureFrame | null> | undefined;

export class NativeVideo {
  private readonly canvas = document.createElement('canvas');
  private readonly context = this.canvas.getContext('2d', { alpha: false });
  private pixels?: ImageData;
  private stream?: MediaStream;
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private stopped = false;

  constructor(
    private readonly read: ReadFrame,
    private readonly authorized: () => boolean,
    private readonly lost: () => void,
    private readonly resized?: (height: number) => void,
  ) {}

  private active(): boolean {
    return !this.stopped && this.authorized();
  }

  private async draw(): Promise<boolean> {
    while (reading) {
      try { await reading; } catch { /* el resultado corresponde a otra sesión */ }
    }
    if (!this.active()) return false;
    const generation = this.generation;
    const pending = this.read();
    reading = pending;
    let frame: NativeCaptureFrame | null;
    try {
      frame = await pending;
    } catch (error) {
      if (!this.active() || generation !== this.generation) return false;
      throw error;
    } finally {
      reading = undefined;
    }
    if (!this.active() || generation !== this.generation) return false;
    if (!frame || !this.context || !Number.isSafeInteger(frame.width) || frame.width <= 0 ||
        !Number.isSafeInteger(frame.height) || frame.height <= 0 ||
        frame.rgba.byteLength !== frame.width * frame.height * 4) {
      throw new DOMException('La fuente de vídeo no está disponible.', 'NotReadableError');
    }
    if (!this.pixels || this.pixels.width !== frame.width || this.pixels.height !== frame.height) {
      this.canvas.width = frame.width;
      this.canvas.height = frame.height;
      this.pixels = this.context.createImageData(frame.width, frame.height);
      this.resized?.(frame.height);
    }
    this.pixels.data.set(frame.rgba);
    this.context.putImageData(this.pixels, 0, 0);
    return true;
  }

  async start(): Promise<MediaStream | null> {
    // Durante el primer IPC pueden llegar un corte o un cambio de monitor.
    while (this.active() && !await this.draw()) { /* se descarta la fuente anterior */ }
    if (!this.active()) return null;
    this.stream = this.canvas.captureStream(15);
    this.schedule();
    return this.stream;
  }

  private schedule(): void {
    if (!this.active()) return;
    this.timer = setTimeout(() => {
      if (this.active()) void this.draw().then(() => this.schedule(), () => {
        if (this.active()) this.lost();
      });
    }, frameInterval);
  }

  switchMonitor(): void {
    this.generation++;
    this.clearPixels();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.clearPixels();
    this.canvas.width = this.canvas.height = 0;
  }

  private clearPixels(): void {
    this.pixels = undefined;
    this.context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
