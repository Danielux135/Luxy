import { validFileFrame, type FileFrame } from '../shared/remote-file-wire.js';

// Un canal fiable preserva el orden de las ofertas, ventanas de crédito y datos.
export function attachFileChannel(
  channel: RTCDataChannel,
  receive: (raw: FileFrame) => void,
  closed: () => void,
): void {
  channel.binaryType = 'arraybuffer';
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    const raw = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    if (!validFileFrame(raw)) {
      channel.close();
      return;
    }
    receive(raw);
  };
  channel.onerror = () => channel.close();
  channel.onclose = closed;
}
