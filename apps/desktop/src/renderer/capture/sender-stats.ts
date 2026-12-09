import { encoderImplementationSchema, qualityLimitationSchema, type FromCapture } from '../../shared/capture-ipc.js';

type Stat = Record<string, unknown>;
type Report = {
  get(id: string): Stat | undefined;
  forEach(fn: (entry: Stat) => void): void;
};
type Message = Extract<FromCapture, { type: 'stats' }>;
type Feedback = { streamId: string; timestamp: number; rttMs: number; packetsLost: number };

function linked(report: Report, id: unknown, type: string): Stat | undefined {
  const stat = typeof id === 'string' ? report.get(id) : undefined;
  return stat?.['type'] === type ? stat : undefined;
}

function nonnegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function delta(previous: Stat | undefined, current: Stat, name: string): number | undefined {
  const start = nonnegative(previous?.[name]);
  const end = nonnegative(current[name]);
  return start !== undefined && end !== undefined && end >= start ? end - start : undefined;
}

function frameDelta(previous: Stat | undefined, current: Stat, name: 'frames' | 'framesEncoded'): number | undefined {
  if (!Number.isSafeInteger(previous?.[name]) || !Number.isSafeInteger(current[name])) return;
  return delta(previous, current, name);
}

function kilo(value: unknown): number | undefined {
  const bits = nonnegative(value);
  return bits === undefined ? undefined : bits / 1000;
}

/** un emisor de Luxy tiene una sola codificación de vídeo, sin simulcast. */
export class SenderStats {
  private previous: { outbound: Stat; source: Stat | undefined } | undefined;

  read(report: Report, configuredBitrate?: number): { message: Message; feedback?: Feedback } | undefined {
    const streams: Stat[] = [];
    report.forEach((entry) => {
      if (entry['type'] === 'outbound-rtp' && entry['kind'] === 'video' && entry['active'] !== false) {
        streams.push(entry);
      }
    });
    const outbound = streams[0];
    if (streams.length !== 1 || !outbound) {
      this.previous = undefined;
      return;
    }
    const id = outbound['id'];
    const ssrc = nonnegative(outbound['ssrc']);
    const timestamp = nonnegative(outbound['timestamp']);
    if (typeof id !== 'string' || ssrc === undefined || timestamp === undefined) {
      this.previous = undefined;
      return;
    }
    const snapshot = this.previous;
    const previous = snapshot?.outbound['id'] === id && snapshot.outbound['ssrc'] === ssrc ? snapshot.outbound : undefined;
    const intervalMs = delta(previous, outbound, 'timestamp');
    if (previous && !intervalMs) return;
    const mediaSource = linked(report, outbound['mediaSourceId'], 'media-source');
    const previousSource = previous && previous['mediaSourceId'] === outbound['mediaSourceId'] ? snapshot?.source : undefined;
    this.previous = { outbound, source: mediaSource };

    const bytes = delta(previous, outbound, 'bytesSent');
    const retryBytes = delta(previous, outbound, 'retransmittedBytesSent');
    const retransmitted = bytes !== undefined && retryBytes !== undefined && retryBytes > bytes ? undefined : retryBytes;
    // RTX ya cuenta en bytesSent; la diferencia excluye los reenvíos sin sumar dos veces su SSRC.
    const original = bytes !== undefined && retransmitted !== undefined
      ? bytes - retransmitted : undefined;
    const rate = (count?: number): number | undefined =>
      count !== undefined && intervalMs ? count * 8 / intervalMs : undefined;
    const packets = delta(previous, outbound, 'packetsSent');
    const sendDelay = delta(previous, outbound, 'totalPacketSendDelay');

    const codec = linked(report, outbound['codecId'], 'codec')?.['mimeType'];
    const sourceFrames = mediaSource && frameDelta(previousSource, mediaSource, 'frames');
    // Un cambio de códec o backend dentro del mismo SSRC interrumpe la comparación.
    const sameEncoder = previous && previous['codecId'] === outbound['codecId'] &&
      previous['encoderImplementation'] === outbound['encoderImplementation'] ? previous : undefined;
    const encodedFrames = frameDelta(sameEncoder, outbound, 'framesEncoded');
    const encodeSeconds = delta(sameEncoder, outbound, 'totalEncodeTime');
    const transport = linked(report, outbound['transportId'], 'transport');
    const pair = linked(report, transport?.['selectedCandidatePairId'], 'candidate-pair');
    const localCandidate = linked(report, pair?.['localCandidateId'], 'local-candidate');
    const remoteCandidate = linked(report, pair?.['remoteCandidateId'], 'remote-candidate');
    const inbound = linked(report, outbound['remoteId'], 'remote-inbound-rtp');
    const remote = inbound?.['localId'] === id && inbound['ssrc'] === ssrc ? inbound : undefined;
    const seconds = nonnegative(remote?.['roundTripTime']);
    const rttMs = seconds === undefined ? undefined : seconds * 1000;
    const packetsLost = nonnegative(remote?.['packetsLost']);
    const receivedAt = nonnegative(remote?.['timestamp']);
    const feedback = rttMs !== undefined && packetsLost !== undefined && receivedAt !== undefined
      ? { streamId: id + '/' + ssrc, timestamp: receivedAt, rttMs, packetsLost } : undefined;
    const sourceFps = nonnegative(mediaSource?.['framesPerSecond']);
    const efficient = outbound['powerEfficientEncoder'];
    const message: Message = {
      type: 'stats',
      video: {
        sampleIntervalMs: intervalMs,
        payloadBitrateKbps: rate(bytes),
        remoteReportAgeMs: feedback ? Math.max(0, timestamp - feedback.timestamp) : undefined,
        retransmittedBitrateKbps: rate(retransmitted),
        nonRetransmittedBitrateKbps: rate(original),
        packetsSentDelta: packets,
        nackCountDelta: delta(previous, outbound, 'nackCount'),
        pliCountDelta: delta(previous, outbound, 'pliCount'),
        keyFramesEncodedDelta: delta(previous, outbound, 'keyFramesEncoded'),
        meanPacketSendDelayMs: packets && sendDelay !== undefined ? sendDelay * 1000 / packets : undefined,
        sourceFps: sourceFps === undefined ? undefined : Math.min(sourceFps, 240),
        sourceFramesDelta: sourceFrames,
        framesEncodedDelta: encodedFrames,
        meanEncodeTimeMs: encodedFrames && encodeSeconds !== undefined ? encodeSeconds * 1000 / encodedFrames : undefined,
        encoderImplementation: encoderImplementationSchema.safeParse(outbound['encoderImplementation']).data,
        targetBitrateKbps: kilo(outbound['targetBitrate']),
        availableOutgoingBitrateKbps: kilo(pair?.['availableOutgoingBitrate']),
        configuredBitrateKbps: kilo(configuredBitrate),
        qualityLimitation: qualityLimitationSchema.safeParse(outbound['qualityLimitationReason']).data,
        powerEfficientEncoder: typeof efficient === 'boolean' ? efficient : undefined,
      },
      stats: {
        type: 'stats',
        rttMs: Math.min(rttMs ?? 0, 60_000),
        packetsLost: Math.round(packetsLost ?? 0),
        bitrateKbps: rate(bytes) ?? 0,
        framesDropped: Math.round(nonnegative(outbound['framesDropped']) ?? 0),
        fps: Math.min(nonnegative(outbound['framesPerSecond']) ?? 0, 240),
        jitterMs: (nonnegative(remote?.['jitter']) ?? 0) * 1000,
        codec: typeof codec === 'string' ? codec.slice(0, 32) : '',
        width: Math.round(nonnegative(outbound['frameWidth']) ?? 0),
        height: Math.round(nonnegative(outbound['frameHeight']) ?? 0),
        relayed: localCandidate?.['candidateType'] === 'relay' || remoteCandidate?.['candidateType'] === 'relay',
      },
    };
    return { message, feedback };
  }
}
