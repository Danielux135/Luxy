import { ipcRenderer, sharedTexture } from 'electron';
import { CAPTURE_CHANNEL } from '../shared/channels.js';
import type { NativeFrameResult, PreparedTrackFrame } from '../shared/capture-ipc.js';

type Track = MediaStreamTrack & { writable: WritableStream<VideoFrame> };
const Generator = (globalThis as typeof globalThis & {
  MediaStreamTrackGenerator?: new (options: { kind: 'video' }) => Track;
}).MediaStreamTrackGenerator;
let receiving = false;
let inbound: VideoFrame | undefined;
let prepared: VideoFrame | undefined;
let previous: VideoFrame | undefined;
let track: Track | undefined;
let writer: WritableStreamDefaultWriter<VideoFrame> | undefined;
let writing: Promise<void> | undefined;
let writeFailed = false;
let committing = false;
let generation = 0, readGeneration = 0;
let repeatReady = false;
let clockOffset: number | undefined;
let lastOutput = -1;

export function prepareNativeTrack(): boolean {
  if (!Generator) return false;
  try {
    sharedTexture.setSharedTextureReceiver(async ({ importedSharedTexture }) => {
      try {
        if (receiving && readGeneration === generation) {
          inbound?.close();
          inbound = importedSharedTexture.getVideoFrame();
        }
      } finally { importedSharedTexture.release(); }
    });
    return true;
  } catch { return false; }
}

export async function readTrackFrame(): Promise<PreparedTrackFrame | 'unchanged' | null> {
  if (receiving) return null;
  receiving = true;
  readGeneration = generation;
  repeatReady = false;
  prepared?.close();
  prepared = undefined;
  try {
    let result: NativeFrameResult | 'texture' | 'retry-pixels' =
      await ipcRenderer.invoke(CAPTURE_CHANNEL.readNativeTexture);
    if (readGeneration !== generation) return null;
    if (result === 'retry-pixels') result = await ipcRenderer.invoke(CAPTURE_CHANNEL.readNativeFrame);
    if (readGeneration !== generation || !result) return null;
    if (result === 'unchanged') { repeatReady = !!previous; return repeatReady ? result : null; }
    if (result === 'texture') {
      if (!inbound) return null;
      prepared = inbound;
      inbound = undefined;
    } else if (typeof result === 'object') {
      prepared = new VideoFrame(new Uint8Array(result.rgba), { format: 'RGBA', codedWidth: result.width,
        codedHeight: result.height, timestamp: Math.round(performance.now() * 1000) });
    } else return null;
    return { kind: 'native-track', width: prepared.displayWidth, height: prepared.displayHeight };
  } finally {
    inbound?.close();
    inbound = undefined;
    receiving = false;
  }
}

/** Main has released this frame and the renderer has rechecked its session before committing it. */
export async function publishTrackFrame(repeat: boolean): Promise<void> {
  if (committing || writeFailed || (repeat ? !repeatReady || !previous : !prepared))
    throw Error('Sin fotograma autorizado pendiente');
  repeatReady = false;
  const permittedGeneration = generation;
  const element = document.getElementById('luxy-native-video-track');
  if (!Generator || !(element instanceof HTMLVideoElement)) throw Error('Sin destino para la pista');
  if (!writer) {
    track = new Generator({ kind: 'video' });
    writer = track.writable.getWriter();
    element.srcObject = new MediaStream([track]);
  }
  const currentWriter = writer;
  const snapshot = repeat ? previous! : prepared!;
  if (!repeat) { previous?.close(); previous = snapshot; prepared = undefined; }
  // WGC timestamps are assigned by the compositor. IPC jitter should not turn
  // regularly captured frames into apparent bursts at the WebRTC encoder.
  const now = Math.round(performance.now() * 1000);
  const sourceTime = Number.isSafeInteger(snapshot.timestamp) ? snapshot.timestamp : now;
  clockOffset ??= now - sourceTime;
  lastOutput = Math.max(lastOutput + 1, repeat ? now : sourceTime + clockOffset);
  const frame = new VideoFrame(snapshot, { timestamp: lastOutput });
  committing = true;
  try {
    // Capture of the next approved texture can overlap this write. The writer only
    // accepts one outstanding frame and a late frame cannot cross an invalidation.
    if (writing) await writing;
    if (generation !== permittedGeneration || writer !== currentWriter || writeFailed) { frame.close(); return; }
    const submitted = currentWriter.write(frame).catch(() => {
      if (writer === currentWriter) writeFailed = true;
    }).finally(() => { frame.close(); if (writing === submitted) writing = undefined; });
    writing = submitted;
  } finally { committing = false; }
}

export function releaseTrackFrames(scope: 'pending' | 'monitor' | 'stop'): void {
  generation++;
  repeatReady = false;
  inbound?.close(); inbound = undefined;
  prepared?.close(); prepared = undefined;
  if (scope === 'pending') return;
  clockOffset = undefined;
  previous?.close(); previous = undefined;
  if (scope === 'stop') {
    track?.stop(); track = undefined;
    if (writer) void writer.abort().catch(() => {});
    writer = undefined;
    writeFailed = false;
    lastOutput = -1;
  }
}
