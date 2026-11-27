import { NATIVE_CAPTURE_MAX_FPS, type NativeFrameResult, type NativeTrackBridge, type PreparedTrackFrame } from '../../shared/capture-ipc.js';

const frameInterval = 1000 / NATIVE_CAPTURE_MAX_FPS;
type CaptureFrame = NativeFrameResult | PreparedTrackFrame;
type ReadFrame = () => Promise<CaptureFrame>;

// Una lectura de la sesión anterior también cuenta hasta que responde el proceso principal.
let reading: Promise<CaptureFrame> | undefined;

export class NativeVideo {
  private readonly canvas = document.createElement('canvas');
  private readonly context = this.canvas.getContext('2d', { alpha: false });
  private pixels?: ImageData;
  private frameHeight = 0;
  private trackElement?: HTMLVideoElement;
  private lastPaint = 0;
  private nextReadAt = 0;
  private stream?: MediaStream;
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private stopped = false;

  constructor(
    private readonly read: ReadFrame,
    private readonly authorized: () => boolean,
    private readonly lost: () => void,
    private readonly resized?: (height: number) => void,
    private readonly hostPacesReads = false,
    private readonly nativeTrack?: NativeTrackBridge,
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
    // El intervalo empieza con la lectura e incluye el IPC y el dibujo de ese fotograma.
    const now = performance.now();
    this.nextReadAt = this.nextReadAt >= now - frameInterval / 2 ? this.nextReadAt + frameInterval : now + frameInterval;
    const pending = this.read();
    reading = pending;
    let frame: CaptureFrame;
    try {
      frame = await pending;
    } catch (error) {
      if (!this.active() || generation !== this.generation) return false;
      throw error;
    } finally {
      reading = undefined;
    }
    if (!this.active() || generation !== this.generation) {
      this.nativeTrack?.releaseTrackFrames('pending');
      return false;
    }
    if (this.nativeTrack && frame && (frame === 'unchanged' || typeof frame === 'object' && 'kind' in frame)) {
      if (frame === 'unchanged') {
        if (!this.frameHeight) throw new DOMException('Sin imagen del monitor.', 'NotReadableError');
        if (performance.now() - this.lastPaint < 1000) return true;
      } else if (!this.trackElement) {
        this.trackElement = document.createElement('video');
        this.trackElement.id = 'luxy-native-video-track';
        this.trackElement.hidden = true;
        this.trackElement.preload = 'none';
        document.body.append(this.trackElement);
      }
      await this.nativeTrack.publishTrackFrame(frame === 'unchanged');
      if (!this.active() || generation !== this.generation) return false;
      this.stream = this.trackElement!.srcObject as MediaStream;
      if (frame !== 'unchanged' && this.frameHeight !== frame.height) {
        this.frameHeight = frame.height;
        this.resized?.(frame.height);
      }
      this.lastPaint = performance.now();
      return true;
    }
    if (frame && typeof frame === 'object' && 'kind' in frame) throw new DOMException('Sin pista nativa.', 'NotReadableError');
    if (frame === 'unchanged' && this.pixels && this.context) {
      // ICE puede conectarse después del primer dibujo. Una imagen por segundo permite
      // empezar a codificar aun con el escritorio inmóvil. Main acaba de revalidar esta fuente.
      if (performance.now() - this.lastPaint >= 1000) {
        this.context.putImageData(this.pixels, 0, 0);
        this.lastPaint = performance.now();
      }
      return true;
    }
    if (!frame || frame === 'unchanged' || !this.context || !Number.isSafeInteger(frame.width) || frame.width <= 0 ||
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
    // Una pantalla inmóvil puede no volver a pintarse: la pista debe existir antes de este primer dibujo.
    this.stream ??= this.canvas.captureStream();
    this.context.putImageData(this.pixels, 0, 0);
    this.lastPaint = performance.now();
    return true;
  }

  async start(): Promise<MediaStream | null> {
    // Durante el primer IPC pueden llegar un corte o un cambio de monitor.
    while (this.active() && !await this.draw()) { /* se descarta la fuente anterior */ }
    if (!this.active()) return null;
    this.schedule();
    return this.stream ?? null;
  }

  private schedule(): void {
    if (!this.active()) return;
    const readNext = () => {
      if (this.active()) void this.draw().then(() => this.schedule(), () => {
        if (this.active()) this.lost();
      });
    };
    // Main enforces the cadence for the real IPC. A second Windows timer here
    // can add a compositor tick between two already-authorized reads.
    if (this.hostPacesReads) readNext();
    else this.timer = setTimeout(readNext, Math.max(0, Math.ceil(this.nextReadAt - performance.now())));
  }

  switchMonitor(): void {
    this.generation++;
    this.nativeTrack?.releaseTrackFrames('monitor');
    this.clearPixels();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.nativeTrack?.releaseTrackFrames('stop');
    this.trackElement?.remove();
    this.trackElement = undefined;
    this.clearPixels();
    this.canvas.width = this.canvas.height = 0;
  }

  private clearPixels(): void {
    this.pixels = undefined;
    this.frameHeight = 0;
    this.context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
