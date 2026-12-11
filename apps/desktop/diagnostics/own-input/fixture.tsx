import { bindInput } from '../../src/renderer/remote-web/input.js';
import {
  guardControlMessage,
  newReplayWindow,
  PROTOCOL_VERSION,
  type ControlMessage,
} from '@luxy/remote-protocol';

const video = document.createElement('video');
video.tabIndex = 0;
video.muted = true;
video.autoplay = true;
video.style.cssText =
  'position:fixed;left:40px;top:40px;width:400px;height:200px;object-fit:contain';
const local = document.createElement('button');
local.textContent = 'Control local';
document.body.append(video, local);
const sid = crypto.randomUUID(),
  replay = newReplayWindow();
let seq = 0,
  permitted = false;
const accepted: ControlMessage[] = [],
  rejected: string[] = [];
const controller = bindInput(
  video,
  (message) => {
    const checked = guardControlMessage(
      JSON.stringify({ v: PROTOCOL_VERSION, sid, ts: Date.now(), seq: ++seq, msg: message }),
      {
        sessionId: sid,
        granted: permitted ? ['view', 'control'] : ['view'],
        active: true,
        window: replay,
      },
    );
    if (!checked.ok) {
      rejected.push(checked.code);
      return false;
    }
    accepted.push(checked.message);
    return true;
  },
  () => local.focus(),
);
Object.assign(window, {
  async startInputFixture() {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 200;
    const context = canvas.getContext('2d')!;
    const stream = canvas.captureStream(1);
    video.srcObject = stream;
    context.fillRect(0, 0, 400, 200);
    await video.play();
    if (video.videoWidth !== 400 || video.videoHeight !== 200)
      throw Error('No llegó el fotograma local.');
    return { width: video.videoWidth, height: video.videoHeight };
  },
  grantInputFixture() {
    permitted = true;
    controller.setEnabled(true);
  },
  pauseInputFixture() {
    controller.setEnabled(false);
  },
  readInputFixture() {
    return { accepted, rejected, localFocus: document.activeElement === local };
  },
});
