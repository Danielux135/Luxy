// Installed before the production constructors run. Keep a reference solely to
// query capabilities, sender parameters and the counters on the actual media track.
export function installProbe() {
  if (globalThis.profileStats) return;
  let current;
  let qualityAck;
  const Original = globalThis.RTCPeerConnection;
  globalThis.RTCPeerConnection = new Proxy(Original, {
    construct(target, args, newTarget) {
      current = Reflect.construct(target, args, newTarget);
      qualityAck = undefined;
      current.addEventListener('datachannel', ({ channel }) => {
        if (channel.label !== 'luxy-control') return;
        channel.addEventListener('message', ({ data }) => {
          if (typeof data !== 'string') return;
          try {
            const notice = JSON.parse(data);
            if (notice.type === 'quality.state' && Number.isSafeInteger(notice.requestSeq))
              qualityAck = {
                seq: notice.requestSeq,
                status: notice.status,
                effective: notice.effective,
              };
          } catch {
            /* The product parses the channel independently. */
          }
        });
      });
      return current;
    },
  });
  globalThis.profileStats = async (kind) => {
    if (!current) return null;
    const peer = current,
      report = await peer.getStats();
    const streams = [...report.values()].filter(
      (r) =>
        r.type === kind &&
        r.kind === 'video' &&
        !/^video\/(rtx|red|ulpfec|flexfec-03)$/i.test(report.get(r.codecId)?.mimeType ?? ''),
    );
    if (streams.length !== 1) return null;
    const stream = streams[0],
      transport = report.get(stream.transportId),
      pair = report.get(transport?.selectedCandidatePairId);
    const sender = peer.getSenders().find((s) => s.track?.kind === 'video'),
      params = sender?.getParameters();
    const track =
      sender?.track ?? peer.getReceivers().find((r) => r.track?.kind === 'video')?.track;
    const enc = params?.encodings?.[0];
    return {
      connected: peer.connectionState,
      track: track?.id,
      codec: report.get(stream.codecId)?.mimeType,
      qualityAck: kind === 'inbound-rtp' ? qualityAck : undefined,
      width: stream.frameWidth,
      height: stream.frameHeight,
      sourceFrames: stream.framesEncoded ?? stream.framesDecoded,
      maxFps: enc?.maxFramerate,
      maxBitrate: enc?.maxBitrate,
      scale: enc?.scaleResolutionDownBy ?? (sender ? 1 : undefined),
      contentHint: track?.contentHint,
      priority: params?.degradationPreference,
      local: report.get(pair?.localCandidateId)?.candidateType,
      remote: report.get(pair?.remoteCandidateId)?.candidateType,
      protocol: report.get(pair?.localCandidateId)?.protocol,
    };
  };
}
