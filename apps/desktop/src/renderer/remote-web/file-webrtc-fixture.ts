import { ViewerFiles } from './viewer-files.js';
import { attachFileChannel } from '../file-channel.js';
import { FILE_LABEL, type ViewerFileBridge } from '../../shared/remote-file-wire.js';
import type { FromCapture, ToCapture } from '../../shared/capture-ipc.js';

const surface = window as unknown as Window & {
  testFiles?: (timeout?: number) => Promise<void>;
  luxyFiles: ViewerFileBridge;
  luxyCapture: { send(m: FromCapture): void; onCommand(f: (m: ToCapture) => void): void };
};
surface.testFiles = async (timeout = 20_000) => {
  const tx = new RTCPeerConnection({ iceServers: [] }),
    rx = new RTCPeerConnection({ iceServers: [] });
  const sid = crypto.randomUUID();
  let phase = 0;
  let last = '';
  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Plazo de archivos. Etapa ' + phase + ': ' + last)),
      timeout,
    );
    const files = new ViewerFiles(surface.luxyFiles, (state, canSend, canReceive) => {
      last = state.message;
      if (!canSend || !canReceive || state.busy) return;
      if (phase === 0) {
        phase = 1;
        files.action('send');
      } else if (phase === 1 && state.message.startsWith('El otro equipo ha verificado')) {
        phase = 2;
        files.action('request');
      } else if (phase === 2 && state.message.startsWith('Guardado en Descargas')) {
        phase = 3;
        clearTimeout(timer);
        resolve();
      }
    });
    rx.ondatachannel = ({ channel }) => files.attach(sid, channel, ['file_receive', 'file_send']);
  });
  const outgoing = tx.createDataChannel(FILE_LABEL, { ordered: true });
  attachFileChannel(
    outgoing,
    (raw) => surface.luxyCapture.send({ type: 'file.frame', raw }),
    () => {},
  );
  surface.luxyCapture.onCommand((m) => {
    if (m.type !== 'file.frame') return;
    if (typeof m.raw === 'string') outgoing.send(m.raw);
    else outgoing.send(new Uint8Array(m.raw));
  });
  async function gathered(peer: RTCPeerConnection) {
    if (peer.iceGatheringState === 'complete') return;
    await new Promise<void>((resolve) => {
      peer.onicegatheringstatechange = () => {
        if (peer.iceGatheringState === 'complete') resolve();
      };
    });
  }
  try {
    await tx.setLocalDescription(await tx.createOffer());
    await gathered(tx);
    await rx.setRemoteDescription(tx.localDescription!);
    await rx.setLocalDescription(await rx.createAnswer());
    await gathered(rx);
    await tx.setRemoteDescription(rx.localDescription!);
    await done;
  } finally {
    tx.close();
    rx.close();
  }
};
