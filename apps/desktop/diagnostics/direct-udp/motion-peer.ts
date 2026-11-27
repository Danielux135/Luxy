// Dos ventanas ocultas participan con identidades de prueba. El patrón se lee
// del vídeo ya decodificado; el número de callbacks por sí solo no mide movimiento.
import { NativeVideo } from '../../src/renderer/capture/native-video';
import {
  CONTENT_HINT,
  DEGRADATION_PREFERENCE,
  encodingFor,
  orderCodecs,
} from '../../src/shared/codec-preferences';
import type { NativeFrameResult } from '../../src/shared/capture-ipc';
import { measureVideoRate } from '../../src/renderer/remote-web/video-rate';

const width = 1280;
const height = 720;
const peer = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
const fixtureWindow = window as Window & {
  fixture?: unknown;
};
const candidates: RTCIceCandidate[] = [];
let sameMachineAddress = '127.0.0.1';
peer.onicecandidate = (event) => {
  const ice = event.candidate;
  if (ice?.protocol === 'udp' && ice.type === 'host') candidates.push(ice);
};

const pixels = new Uint32Array(width * height);
const rgba = new Uint8Array(pixels.buffer);
let reads = 0;
let authorized = true;
let capture: NativeVideo | undefined;
let sender: RTCRtpSender | undefined;
async function read(): Promise<NativeFrameResult> {
  reads++;
  await new Promise((resolve) => setTimeout(resolve, 10));
  // Traza ancha en movimiento. El contador y su complemento ocupan dos franjas
  // de luminancia; se puede leer pese a la compresión YUV del vídeo.
  const id = reads & 255;
  const on = 0xffffffff;
  const off = 0xff151515;
  for (let y = 0; y < height; y++) {
    const base = y * width;
    if (y < height / 2) {
      for (let bit = 0; bit < 8; bit++) {
        const value = Boolean(id & (1 << bit)) !== y >= height / 4;
        pixels.fill(value ? on : off, base + (bit * width) / 8, base + ((bit + 1) * width) / 8);
      }
    } else {
      pixels.fill(0xff973860, base, base + width);
      const left = (reads * 13 + Math.floor(y / 24) * 7) % (width - 190);
      pixels.fill(0xff32a7e9, base + left, base + left + 190);
    }
  }
  return { width, height, rgba };
}

const video = document.createElement('video');
video.muted = true;
video.autoplay = true;
document.body.appendChild(video);
const marker = document.createElement('canvas');
marker.width = 8;
marker.height = 4;
const context = marker.getContext('2d', { willReadFrequently: true })!;
context.imageSmoothingEnabled = false;
let first = false;
let sampling = false;
let validFrames = 0;
let invalidFrames = 0;
let repeats = 0;
let previousId: number | undefined;
let times: number[] = [];
function inspect(_now: number, meta: VideoFrameCallbackMetadata): void {
  context.drawImage(video, 0, 0, 8, 4);
  const { data } = context.getImageData(0, 0, 8, 2);
  let id = 0;
  let valid = true;
  for (let i = 0; i < 8; i++) {
    const bright = data[4 * i]!;
    const inverse = data[4 * (8 + i)]!;
    if (Math.abs(bright - inverse) < 100) valid = false;
    if (bright > inverse) id |= 1 << i;
  }
  if (valid) first = true;
  if (sampling) {
    if (!valid) invalidFrames++;
    else {
      validFrames++;
      if (id !== previousId) times.push(meta.expectedDisplayTime);
      else repeats++;
      previousId = id;
    }
  }
  if (authorized) video.requestVideoFrameCallback(inspect);
}
peer.ontrack = ({ track }) => {
  video.srcObject = new MediaStream([track]);
  video.requestVideoFrameCallback(inspect);
  void video.play();
};

fixtureWindow.fixture = {
  async offer() {
    capture = new NativeVideo(
      read,
      () => authorized,
      () => {
        authorized = false;
      },
    );
    const stream = await capture.start();
    if (!stream) throw Error('No se pudo iniciar el vídeo sintético.');
    const track = stream.getVideoTracks()[0]!;
    track.contentHint = CONTENT_HINT;
    const transceiver = peer.addTransceiver(track, { direction: 'sendonly', streams: [stream] });
    sender = transceiver.sender;
    const caps = RTCRtpSender.getCapabilities('video');
    if (caps) transceiver.setCodecPreferences(orderCodecs(caps.codecs));
    const params = sender.getParameters();
    params.degradationPreference = DEGRADATION_PREFERENCE;
    for (const encoding of params.encodings)
      Object.assign(encoding, encodingFor({ preset: 'auto' }, height));
    await sender.setParameters(params);
    await peer.setLocalDescription(await peer.createOffer());
    return peer.localDescription!.sdp;
  },
  async answer(sdp: string) {
    await peer.setRemoteDescription({ type: 'offer', sdp });
    await peer.setLocalDescription(await peer.createAnswer());
    return peer.localDescription!.sdp;
  },
  apply(sdp: string) {
    return peer.setRemoteDescription({ type: 'answer', sdp });
  },
  loopback(address = '127.0.0.1') {
    sameMachineAddress = address;
    return candidates.find((c) => c.address === address)?.toJSON();
  },
  add(c: RTCIceCandidateInit) {
    return peer.addIceCandidate(c);
  },
  first() {
    return first;
  },
  reads() {
    return reads;
  },
  async senderStats() {
    const stats = await sender!.getStats();
    const out = [...stats.values()].find((r) => r.type === 'outbound-rtp' && r.kind === 'video');
    const source = stats.get(out?.mediaSourceId);
    return {
      codec: stats.get(out?.codecId)?.mimeType,
      width: out?.frameWidth,
      height: out?.frameHeight,
      qualityLimitation: out?.qualityLimitationReason,
      encoded: out?.framesEncoded,
      sent: out?.framesSent,
      captured: source?.frames,
      fps: out?.framesPerSecond,
    };
  },
  async measure(duration: number) {
    times = [];
    previousId = undefined;
    invalidFrames = validFrames = repeats = 0;
    const before = [...(await peer.getStats()).values()].find(
      (r) => r.type === 'inbound-rtp' && r.kind === 'video',
    );
    const start = performance.now();
    const viewerFps: number[] = [];
    const stopCounter = measureVideoRate(video, (fps) => viewerFps.push(fps));
    sampling = true;
    await new Promise((resolve) => setTimeout(resolve, duration));
    sampling = false;
    stopCounter();
    const elapsedMs = performance.now() - start;
    const gaps = times
      .slice(1)
      .map((t, i) => t - times[i]!)
      .sort((a, b) => a - b);
    const stats = await peer.getStats();
    const after = [...stats.values()].find((r) => r.type === 'inbound-rtp' && r.kind === 'video');
    const transport = [...stats.values()].find((r) => r.type === 'transport');
    const pair = stats.get(transport?.selectedCandidatePairId);
    const remote = stats.get(pair?.remoteCandidateId);
    const local = stats.get(pair?.localCandidateId);
    const selectedSameMachine =
      pair?.state === 'succeeded' &&
      local?.address === sameMachineAddress &&
      remote?.address === sameMachineAddress;
    return {
      width: video.videoWidth,
      height: video.videoHeight,
      elapsedMs: Math.round(elapsedMs),
      distinctFrames: times.length,
      fps: Math.round((times.length * 10000) / elapsedMs) / 10,
      callbacks: validFrames + invalidFrames,
      repeats,
      invalidFrames,
      viewerFps,
      received: (after?.framesReceived ?? 0) - (before?.framesReceived ?? 0),
      decoded: (after?.framesDecoded ?? 0) - (before?.framesDecoded ?? 0),
      medianGapMs: Math.round(gaps[Math.floor(gaps.length / 2)] ?? 0),
      p95GapMs: Math.round(gaps[Math.ceil(gaps.length * 0.95) - 1] ?? 0),
      maxGapMs: Math.round(Math.max(0, ...gaps)),
      selectedSameMachine,
    };
  },
  stop() {
    authorized = false;
    capture?.stop();
    peer.close();
  },
};
