import type { VideoCodec } from './video-settings.js';

const primary = ['h264', 'vp8', 'vp9', 'av1'] as const;

function capabilities() {
  if (typeof globalThis.RTCRtpTransceiver?.prototype.setCodecPreferences !== 'function') return [];
  return globalThis.RTCRtpReceiver?.getCapabilities?.('video')?.codecs ?? [];
}

export function availableVideoCodecs(): VideoCodec[] {
  const names = new Set(capabilities().map(codec => codec.mimeType.toLowerCase()));
  return ['auto', ...primary.filter(name => names.has('video/' + name))];
}

export async function receivedVideoCodec(receiver: RTCRtpReceiver): Promise<string | undefined> {
  try {
    const stats = await receiver.getStats();
    for (const entry of stats.values()) {
      if (entry.type !== 'inbound-rtp' || entry.kind !== 'video' || !entry.framesDecoded) continue;
      const mime: unknown = stats.get(entry.codecId)?.mimeType;
      if (typeof mime === 'string' && /^video\/[a-z\d.-]+$/i.test(mime)) return mime.slice('video/'.length).toUpperCase();
    }
  } catch { /* Stats can disappear while switching monitors or closing a session. */ }
  return undefined;
}

/** Reorder the receiver's actual capabilities. Keep all fallback and repair codecs. */
export function preferReceiveCodec(peer: RTCPeerConnection, preference: VideoCodec): void {
  if (preference === 'auto') return;
  const codecs = capabilities();
  const matches = (codec: { mimeType: string }) => codec.mimeType.toLowerCase() === 'video/' + preference;
  const preferred = codecs.filter(matches);
  if (!preferred.length) return;
  const ordered = [...preferred, ...codecs.filter(codec => !matches(codec))];
  for (const transceiver of peer.getTransceivers()) {
    if (transceiver.receiver.track.kind !== 'video') continue;
    try { transceiver.setCodecPreferences(ordered); }
    catch { /* Older receivers can reject an advertised profile. Use the host's offer. */ }
  }
}
