import { describe, expect, it } from 'vitest';
import { parseFromCapture } from '../../shared/capture-ipc.js';
import { SenderStats } from './sender-stats.js';

type Stat = Record<string, unknown> & { id: string };

function report(outbound: Record<string, unknown> = {}, remote: Record<string, unknown> = {}) {
  const values: Stat[] = [
    {
      id: 'out', type: 'outbound-rtp', kind: 'video', ssrc: 2, timestamp: 1000, remoteId: 'in',
      codecId: 'codec', mediaSourceId: 'source', transportId: 'transport', bytesSent: 500_000,
      retransmittedBytesSent: 25_000, packetsSent: 400, totalPacketSendDelay: 1.5,
      nackCount: 6, pliCount: 1, keyFramesEncoded: 3, framesPerSecond: 50, targetBitrate: 4_000_000,
      encoderImplementation: 'SimulcastEncoderAdapter (libvpx)', framesEncoded: 200, totalEncodeTime: 1.5,
      frameWidth: 1920, frameHeight: 1080, qualityLimitationReason: 'none', ...outbound,
    },
    { id: 'in', type: 'remote-inbound-rtp', localId: 'out', ssrc: 2, timestamp: 970,
      packetsLost: 23, roundTripTime: 0.045, jitter: 0.012, ...remote },
    { id: 'codec', type: 'codec', mimeType: 'video/VP8' },
    { id: 'source', type: 'media-source', framesPerSecond: 54, frames: 230 },
    { id: 'transport', type: 'transport', selectedCandidatePairId: 'pair' },
    { id: 'pair', type: 'candidate-pair', state: 'succeeded', localCandidateId: 'local',
      remoteCandidateId: 'remote', availableOutgoingBitrate: 8_000_000 },
    { id: 'local', type: 'local-candidate', candidateType: 'host' },
    { id: 'remote', type: 'remote-candidate', candidateType: 'relay' },
    { id: 'another-pair', type: 'candidate-pair', state: 'succeeded', localCandidateId: 'local' },
    { id: 'audio', type: 'remote-inbound-rtp', localId: 'another', ssrc: 8,
      packetsLost: 3001, roundTripTime: 2.45, jitter: 1 },
  ];
  return new Map(values.map((value) => [value.id, value]));
}

describe('estadísticas del emisor de vídeo', () => {
  it('mide sólo el intervalo del informe y separa RTX y tiempo de envío antes del socket', () => {
    const stats = new SenderStats();
    const first = stats.read(report());
    expect(first?.message.video?.payloadBitrateKbps).toBeUndefined();
    const sample = stats.read(report({
      timestamp: 1250, bytesSent: 625_000, retransmittedBytesSent: 56_250,
      packetsSent: 500, totalPacketSendDelay: 2, nackCount: 9, pliCount: 2, keyFramesEncoded: 4,
    }), 5_000_000);
    expect(sample?.message.video).toMatchObject({
      sampleIntervalMs: 250, payloadBitrateKbps: 4000, nonRetransmittedBitrateKbps: 3000,
      retransmittedBitrateKbps: 1000, meanPacketSendDelayMs: 5, packetsSentDelta: 100,
      nackCountDelta: 3, pliCountDelta: 1, keyFramesEncodedDelta: 1, configuredBitrateKbps: 5000,
      sourceFps: 54, targetBitrateKbps: 4000, availableOutgoingBitrateKbps: 8000, remoteReportAgeMs: 280,
    });
    expect(sample?.message.stats).toMatchObject({
      rttMs: 45, packetsLost: 23, jitterMs: 12, codec: 'video/VP8', bitrateKbps: 4000, relayed: true,
    });
    expect(sample?.feedback).toEqual({ streamId: 'out/2', timestamp: 970, rttMs: 45, packetsLost: 23 });
    expect(parseFromCapture(sample?.message).ok).toBe(true);
    expect(JSON.stringify(sample?.message)).not.toContain('out/2');
  });

  it('conserva los ceros medidos y omite los contadores ausentes o incompatibles', () => {
    const stats = new SenderStats();
    stats.read(report());
    const idle = stats.read(report({ timestamp: 1250, pliCount: undefined, totalPacketSendDelay: undefined }));
    expect(idle?.message.video?.payloadBitrateKbps).toBe(0);
    expect(idle?.message.video?.nackCountDelta).toBe(0);
    expect(idle?.message.video?.retransmittedBitrateKbps).toBe(0);
    expect(idle?.message.video?.meanPacketSendDelayMs).toBeUndefined();
    expect(idle?.message.video?.pliCountDelta).toBeUndefined();
    const reset = stats.read(report({ timestamp: 1500, bytesSent: 12, retransmittedBytesSent: 2, nackCount: 1 }));
    expect(reset?.message.video?.payloadBitrateKbps).toBeUndefined();
    expect(reset?.message.video?.retransmittedBitrateKbps).toBeUndefined();
    expect(reset?.message.video?.nonRetransmittedBitrateKbps).toBeUndefined();
    expect(reset?.message.video?.nackCountDelta).toBeUndefined();
    const inconsistent = stats.read(report({ timestamp: 1750, bytesSent: 112, retransmittedBytesSent: 202 }));
    expect(inconsistent?.message.video?.nonRetransmittedBitrateKbps).toBeUndefined();
    expect(inconsistent?.message.video?.retransmittedBitrateKbps).toBeUndefined();
  });

  it('mide cuadros de la fuente y coste medio de codificación entre dos muestras válidas', () => {
    const stats = new SenderStats();
    const first = stats.read(report());
    expect(first?.message.video?.framesEncodedDelta).toBeUndefined();
    expect(first?.message.video?.meanEncodeTimeMs).toBeUndefined();
    const next = report({ timestamp: 2000, framesEncoded: 240, totalEncodeTime: 1.75 });
    next.get('source')!['frames'] = 281;
    const sample = stats.read(next);
    expect(sample?.message.video).toMatchObject({
      sourceFramesDelta: 51, framesEncodedDelta: 40, meanEncodeTimeMs: 6.25,
      encoderImplementation: 'SimulcastEncoderAdapter (libvpx)',
    });
    expect(parseFromCapture(sample?.message).ok).toBe(true);
    const idle = stats.read(report({ timestamp: 3000, framesEncoded: 240, totalEncodeTime: 1.75 }));
    expect(idle?.message.video?.framesEncodedDelta).toBe(0);
    expect(idle?.message.video?.meanEncodeTimeMs).toBeUndefined();
    expect(idle?.message.video?.sourceFramesDelta).toBeUndefined(); // Reinicio del contador de entrada.
    const reset = stats.read(report({ timestamp: 4000, framesEncoded: 250, totalEncodeTime: 0.2 }));
    expect(reset?.message.video?.framesEncodedDelta).toBe(10);
    expect(reset?.message.video?.meanEncodeTimeMs).toBeUndefined();
    const changedCodec = stats.read(report({ timestamp: 5000, codecId: 'other-codec', framesEncoded: 260, totalEncodeTime: 0.3 }));
    expect(changedCodec?.message.video?.meanEncodeTimeMs).toBeUndefined();
  });

  it('no atribuye medidas de otros encoders o fuentes y admite estadísticas parciales', () => {
    const stats = new SenderStats();
    stats.read(report());
    const changed = report({ timestamp: 2000, encoderImplementation: 'ExternalEncoder', framesEncoded: 250,
      totalEncodeTime: 2, mediaSourceId: 'other' });
    changed.set('other', { id: 'other', type: 'media-source', frames: 1050 });
    const restarted = stats.read(changed)?.message.video;
    expect(restarted?.encoderImplementation).toBe('ExternalEncoder');
    expect(restarted?.sourceFramesDelta).toBeUndefined();
    expect(restarted?.framesEncodedDelta).toBeUndefined();
    expect(restarted?.meanEncodeTimeMs).toBeUndefined();
    const partial = { encoderImplementation: 'Unexpected\nlabel', totalEncodeTime: undefined };
    stats.read(report({ timestamp: 3000, ...partial }));
    const missing = stats.read(report({ timestamp: 4000, framesEncoded: 210, ...partial }))?.message.video;
    expect(missing?.framesEncodedDelta).toBe(10);
    expect(missing?.encoderImplementation).toBeUndefined();
    expect(missing?.meanEncodeTimeMs).toBeUndefined();
    const invalid = stats.read(report({ timestamp: 5000, framesEncoded: 220.5, ...partial }));
    expect(invalid?.message.video?.framesEncodedDelta).toBeUndefined();
    expect(parseFromCapture(invalid?.message).ok).toBe(true);
  });

  it('exige la asociación al informe remoto del vídeo y deja el tiempo de llegada original', () => {
    const stats = new SenderStats();
    expect(stats.read(report())?.feedback?.timestamp).toBe(970);
    expect(stats.read(report({ timestamp: 1300 }))?.feedback?.timestamp).toBe(970);
    expect(stats.read(report({ timestamp: 1600 }, { localId: 'other' }))?.feedback).toBeUndefined();
    expect(stats.read(report({ timestamp: 1900 }, { ssrc: 8 }))?.feedback).toBeUndefined();
    expect(stats.read(report({ timestamp: 2200 }, { roundTripTime: undefined }))?.message.video?.remoteReportAgeMs)
      .toBeUndefined();
  });

  it('reinicia la base al cambiar la codificación y descarta lecturas antiguas', () => {
    const stats = new SenderStats();
    stats.read(report());
    expect(stats.read(report({ timestamp: 900 }))).toBeUndefined();
    expect(stats.read(report({ timestamp: 1000 }))).toBeUndefined();
    expect(stats.read(report({ timestamp: 1250 }))?.message.video?.sampleIntervalMs).toBe(250);
    expect(stats.read(report({ timestamp: 1500, ssrc: 30 }))?.message.video?.sampleIntervalMs).toBeUndefined();
    const ambiguous = report();
    ambiguous.set('another-out', { id: 'another-out', type: 'outbound-rtp', kind: 'video', ssrc: 30 });
    expect(stats.read(ambiguous)).toBeUndefined();
    expect(stats.read(report({ timestamp: 1900 }))?.message.video?.sampleIntervalMs).toBeUndefined();
  });
});
