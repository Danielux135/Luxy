import { afterEach, expect, it, vi } from 'vitest';
import { availableVideoCodecs, preferReceiveCodec, receivedVideoCodec } from './receive-codec.js';

afterEach(() => vi.unstubAllGlobals());

it('permite preferir un códec disponible sin eliminar perfiles alternativos ni retransmisión', () => {
  const codecs = ['video/VP8', 'video/rtx', 'video/H264', 'video/red', 'video/H264'].map(mimeType => ({ mimeType }));
  vi.stubGlobal('RTCRtpTransceiver', class { setCodecPreferences() {} });
  vi.stubGlobal('RTCRtpReceiver', { getCapabilities: () => ({ codecs }) });
  const setCodecPreferences = vi.fn();
  const peer = { getTransceivers: () => [{ receiver: { track: { kind: 'video' } }, setCodecPreferences }] } as unknown as RTCPeerConnection;
  expect(availableVideoCodecs()).toEqual(['auto', 'h264', 'vp8']);
  preferReceiveCodec(peer, 'auto');
  preferReceiveCodec(peer, 'av1');
  expect(setCodecPreferences).not.toHaveBeenCalled();
  preferReceiveCodec(peer, 'h264');
  expect(setCodecPreferences).toHaveBeenCalledWith([codecs[2], codecs[4], codecs[0], codecs[1], codecs[3]]);
});

it('identifica en recepción el códec de la pista que ya ha decodificado imágenes', async () => {
  const stats = new Map<string, object>([
    ['unused', { type: 'codec', mimeType: 'video/VP8' }],
    ['recv', { type: 'inbound-rtp', kind: 'video', framesDecoded: 3, codecId: 'negotiated' }],
    ['negotiated', { type: 'codec', mimeType: 'video/H264' }],
  ]);
  expect(await receivedVideoCodec({ getStats: async () => stats } as unknown as RTCRtpReceiver)).toBe('H264');
});
