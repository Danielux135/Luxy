import { SYSTEM_AUDIO } from '../shared/system-audio.js';

type AudioGenerator = MediaStreamTrack & { writable: WritableStream<AudioData> };
interface AudioConstructors {
  MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack; maxBufferSize: number }) => { readable: ReadableStream<AudioData> };
  MediaStreamTrackGenerator: new (init: { kind: 'audio' }) => AudioGenerator;
}
const constructors = globalThis as typeof globalThis & AudioConstructors;
type Block = { data: Float32Array<ArrayBuffer>; sampleRate: number; frames: number; channels: number; timestamp: number };

/** Un puerto de salida por documento. Sólo se admiten «pull» y «stop». */
export async function publishSystemAudio(port: MessagePort): Promise<void> {
  let live = true;
  let track: MediaStreamTrack | undefined;
  let reader: ReadableStreamDefaultReader<AudioData> | undefined;
  let reading = false;
  function stop() {
    if (!live) return;
    live = false;
    track?.stop();
    void reader?.cancel().catch(() => {});
    port.close();
  }
  function failed() {
    if (live) port.postMessage('unavailable');
    stop();
  }
  async function pull() {
    if (!live || !reader || reading) return;
    reading = true;
    try {
      const { value, done } = await reader.read();
      if (done) { failed(); return; }
      try {
        if (!live) return;
        const { numberOfChannels: channels, numberOfFrames: frames, sampleRate, timestamp } = value;
        const data = new Float32Array(frames * channels);
        value.copyTo(data, { planeIndex: 0, format: 'f32' });
        port.postMessage({ data, frames, channels, sampleRate, timestamp } satisfies Block, [data.buffer]);
      } finally { value.close(); }
    } catch { failed(); }
    finally { reading = false; }
  }
  port.onmessage = event => {
    if (event.data === 'pull') void pull();
    else if (event.data === 'stop') stop();
  };
  port.addEventListener('close', stop);
  window.addEventListener('pagehide', stop, { once: true });
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: { frameRate: 1 },
    });
    const audio = stream.getAudioTracks();
    for (const other of stream.getTracks()) if (!live || other !== audio[0]) other.stop();
    if (!live) return;
    track = audio[0];
    if (!track || track.readyState !== 'live') { failed(); return; }
    track.addEventListener('ended', failed, { once: true });
    reader = new constructors.MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
    port.postMessage('ready');
  } catch { failed(); }
}

/** Reconstruye audio con los tiempos originales y como máximo un bloque pendiente. */
export class SystemAudioReceiver {
  private session?: string;
  private port?: MessagePort;
  private track?: AudioGenerator;
  private writer?: WritableStreamDefaultWriter<AudioData>;
  private ready?: (ok: boolean) => void;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly closeSource: (session: string) => void) {}

  open(session: string, request: () => Promise<boolean>): Promise<boolean> {
    this.stop();
    this.session = session;
    return new Promise(resolve => {
      this.ready = resolve;
      this.timer = setTimeout(() => this.stop(), 5000);
      void request().then(ok => { if (!ok && this.session === session) this.stop(); },
        () => { if (this.session === session) this.stop(); });
    });
  }

  connect(session: unknown, port: MessagePort): void {
    if (session !== this.session || !this.ready || this.port) { port.postMessage('stop'); port.close(); return; }
    this.port = port;
    port.addEventListener('close', () => { if (this.port === port) this.stop(); });
    port.onmessage = async event => {
      if (this.port !== port) return;
      try {
        if (event.data === 'ready') {
          const element = document.getElementById(SYSTEM_AUDIO.element);
          if (!this.ready || !(element instanceof HTMLAudioElement)) throw Error('Ausencia de destino de audio');
          this.track = new constructors.MediaStreamTrackGenerator({ kind: 'audio' });
          this.writer = this.track.writable.getWriter();
          element.srcObject = new MediaStream([this.track]);
          clearTimeout(this.timer);
          this.ready(true);
          this.ready = undefined;
        } else {
          if (!this.writer || event.data === 'unavailable') throw Error('Salida de audio interrumpida');
          const { data, frames, channels, sampleRate, timestamp } = event.data as Block;
          const frame = new AudioData({ format: 'f32', sampleRate, numberOfFrames: frames,
            numberOfChannels: channels, timestamp, data });
          try { await this.writer.write(frame); } finally { frame.close(); }
        }
        if (this.port === port) port.postMessage('pull');
      } catch { if (this.port === port) this.stop(); }
    };
  }

  stop(): void {
    const session = this.session;
    this.session = undefined;
    if (session) this.closeSource(session);
    clearTimeout(this.timer);
    this.ready?.(false);
    this.ready = undefined;
    this.port?.postMessage('stop');
    this.port?.close();
    this.port = undefined;
    if (this.track) {
      this.track.stop();
      document.getElementById(SYSTEM_AUDIO.element)?.dispatchEvent(new Event(SYSTEM_AUDIO.ended));
    }
    this.track = undefined;
    void this.writer?.abort().catch(() => {});
    this.writer = undefined;
  }
}
