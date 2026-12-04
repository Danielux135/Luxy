import { patternSeconds } from './pattern-code.js';

type InboundCounters = {
  id: string;
  framesReceived?: number;
  framesDecoded?: number;
  framesRendered?: number;
};

interface Boundary {
  inbound?: InboundCounters;
  displayed?: number | undefined;
}

function delta(before: number | undefined, after: number | undefined): number | undefined {
  if (before === undefined || after === undefined || !Number.isSafeInteger(before) ||
      !Number.isSafeInteger(after) || before < 0 || after < before) return;
  return after - before;
}

// Las lecturas se toman en el reloj del visor, incluso cuando deja de presentar imágenes.
export function sampleViewerFrames(start: number, video: HTMLVideoElement, receiver?: RTCRtpReceiver) {
  const boundaries: Boundary[] = Array.from({ length: patternSeconds + 1 }, () => ({}));
  const timers: ReturnType<typeof setTimeout>[] = [];
  let stopped = false;
  async function capture(index: number) {
    const boundary = boundaries[index]!;
    const deadline = start + index * 1000;
    // Un temporizador suspendido o un informe tardío no deben adjudicar varios segundos a uno.
    if (performance.now() - deadline > 250) return;
    try {
      const quality = video.getVideoPlaybackQuality?.();
      if (quality) boundary.displayed = delta(quality.droppedVideoFrames, quality.totalVideoFrames);
    } catch { /* La pista RTP todavía puede ofrecer su contador de presentación. */ }
    if (!receiver?.getStats) return;
    try {
      const report = await receiver.getStats();
      if (stopped || performance.now() - deadline > 250) return;
      const inbound = [...report.values()].filter(row => row.type === 'inbound-rtp' && row.kind === 'video' &&
        (!row.trackIdentifier || row.trackIdentifier === receiver.track.id) &&
        !/^video\/(rtx|red|ulpfec|flexfec-03)$/i.test(report.get(row.codecId)?.mimeType ?? ''));
      if (inbound.length === 1) boundary.inbound = inbound[0];
    } catch { /* Algunos visores carecen de estadísticas de recepción. */ }
  }
  void capture(0);
  for (let second = 1; second <= patternSeconds; second++)
    timers.push(setTimeout(() => { void capture(second); }, Math.max(0, start + second * 1000 - performance.now())));

  function series(key: 'framesReceived' | 'framesDecoded' | 'framesRendered') {
    return boundaries.slice(1).map((current, i) => {
      const previous = boundaries[i]!;
      if (previous.inbound && current.inbound && previous.inbound.id !== current.inbound.id) return '–';
      const count = delta(previous.inbound?.[key], current.inbound?.[key]);
      if (count !== undefined || key !== 'framesRendered') return count ?? '–';
      return delta(previous.displayed, current.displayed) ?? '–';
    }).join(' ');
  }
  return {
    report: () => [
      `Recibidos completos   ${series('framesReceived')}`,
      `Decodificados   ${series('framesDecoded')}`,
      `Presentados   ${series('framesRendered')}`,
    ].join('\n'),
    stop: () => { stopped = true; timers.forEach(clearTimeout); },
  };
}
