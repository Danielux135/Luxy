// Ventana normal de CaptureHost con el preload y el renderer de producción.
// El único proveedor de píxeles posible es el HWND animado del propio helper de prueba.
import { CaptureHost } from '../../src/main/remote-host/capture-window';
import { NativeFrameReader } from '../../src/main/remote-host/native-frame-reader';
import { BrowserWindow, ipcMain, screen, sharedTexture } from 'electron';
import { CAPTURE_CHANNEL } from '../../src/shared/channels.js';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { networkInterfaces } from 'node:os';
import type { CapturableDisplay } from '../../src/main/remote-host/display-sources';
import type { FromCapture, ToCapture } from '../../src/shared/capture-ipc';

export async function openNativeHost(
  profile: string,
  waitFor: <T>(fn: () => T, ms: number) => Promise<T>,
  measurePaints = true,
  visible = false,
  preferH264 = false,
) {
  // Se utiliza sólo la identidad y geometría públicas de Electron para que readFrame
  // revalide el monitor antes y después de cada lectura. Nunca se enumera ni captura su contenido.
  const primary = screen.getPrimaryDisplay();
  const monitorId = String(primary.id);
  const selected: CapturableDisplay = {
    id: monitorId,
    label: 'Ventana de prueba',
    bounds: primary.bounds,
    primary: true,
    scaleFactor: primary.scaleFactor,
    rotation: primary.rotation,
    sourceId: 'synthetic-test-window',
  };
  let authorized = true;
  let reads = 0;
  let textures = 0;
  let pixelFrames = 0;
  let unchanged = 0;
  let getPaints: () => Promise<number> = async () => 0;
  let initialPaints = 0;
  let initialTextures = 0;
  let initialPixels = 0;
  let initialUnchanged = 0;
  let initialCounters = { encoded: 0, sent: 0, captured: 0 };
  let fallbackStage: unknown;
  let offer = '';
  let candidate: RTCIceCandidateInit | null = null;
  const ownAddresses = new Set(
    Object.values(networkInterfaces()).flatMap((entries) =>
      (entries ?? []).filter((entry) => entry.family === 'IPv4').map((entry) => entry.address),
    ),
  );
  const outbound: Array<{ fps: number; codec: string; bitrateKbps: number }> = [];
  let sampleStart = 0;
  const durations: number[] = [];
  const mainDurations: number[] = [], gapsAfterResponse: number[] = [];
  let responseAt: number | undefined;
  let sampling = false;
  const geometryMs: number[] = [], textureSendMs: number[] = [], textureImportMs: number[] = [];
  const liveDisplays = screen.getAllDisplays.bind(screen);
  const physical = screen.dipToScreenRect.bind(screen);
  const sendTexture = sharedTexture.sendSharedTexture.bind(sharedTexture);
  const importTexture = sharedTexture.importSharedTexture.bind(sharedTexture);
  screen.getAllDisplays = () => {
    const at = performance.now(); const result = liveDisplays();
    if (sampling) geometryMs.push(performance.now() - at);
    return result;
  };
  screen.dipToScreenRect = (...args) => {
    const at = performance.now(); const result = physical(...args);
    if (sampling) geometryMs.push(performance.now() - at);
    return result;
  };
  sharedTexture.importSharedTexture = (...args) => {
    const at = performance.now(); const result = importTexture(...args);
    if (sampling) textureImportMs.push(performance.now() - at);
    return result;
  };
  sharedTexture.sendSharedTexture = async (...args) => {
    const at = performance.now(); await sendTexture(...args);
    if (sampling) textureSendMs.push(performance.now() - at);
  };
  class WindowSourceHost extends CaptureHost {
    override resolveSource(id: string | null): CapturableDisplay | null {
      return id === monitorId ? selected : null;
    }
  }
  const host = new WindowSourceHost({
    onLog(_message, fields) { if (fields?.['stage']) fallbackStage = fields['stage']; },
    onMessage(message: FromCapture) {
      if (message.type === 'offer') offer = message.sdp;
      if (message.type === 'ice') {
        const fields = message.candidate.split(' ');
        if (
          fields[2]?.toLowerCase() === 'udp' &&
          ownAddresses.has(fields[4]!) &&
          fields[7] === 'host'
        )
          candidate = {
            candidate: message.candidate,
            sdpMid: message.sdpMid,
            sdpMLineIndex: message.sdpMLineIndex,
          };
      }
      if (message.type === 'stats') {
        const { fps, codec, bitrateKbps } = message.stats;
        outbound.push({ fps, codec, bitrateKbps });
      }
    },
    openFrameSource() {
      const child = spawn(join(profile, 'synthetic.exe'), [visible ? '--wire-motion-visible-test' : '--wire-motion-test'], {
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const lines = createInterface({ input: child.stderr });
      getPaints = () => new Promise((resolve, reject) => {
        if (!measurePaints) { resolve(0); return; }
        const timeout = setTimeout(() => { lines.off('line', onLine); reject(Error('Sin contador del patrón')); }, 3000);
        function onLine(line: string) {
          const match = /^paints=(\d+)$/.exec(line);
          if (!match) return;
          clearTimeout(timeout); lines.off('line', onLine); resolve(Number(match[1]));
        }
        lines.on('line', onLine);
        child.stdin.write(Buffer.from([3]));
      });
      const reader = new NativeFrameReader(child);
      return {
        async read(shared?: boolean) {
          reads++;
          const start = performance.now();
          const frame = await reader.read(shared);
          if (frame && typeof frame === 'object' && 'kind' in frame) textures++;
          else if (frame === 'unchanged') unchanged++;
          else if (frame) pixelFrames++;
          if (sampling && durations.length < 512) durations.push(performance.now() - start);
          return frame;
        },
        close() {
          reader.close();
        },
      };
    },
  });
  const observedIpc = {
    on: ipcMain.on.bind(ipcMain),
    handle(channel: string, listener: (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>) {
      ipcMain.handle(channel, async (event, ...args: unknown[]) => {
        const start = performance.now();
        if (channel === CAPTURE_CHANNEL.readNativeTexture && sampling && responseAt !== undefined)
          gapsAfterResponse.push(start - responseAt);
        const result = await listener(event, ...args);
        if (channel === CAPTURE_CHANNEL.readNativeTexture && sampling) {
          responseAt = performance.now();
          mainDurations.push(responseAt - start);
        }
        return result;
      });
    },
  } as Electron.IpcMain;
  host.attachListener(observedIpc);
  host.bindCaptureSession(
    () => monitorId,
    () => authorized,
  );
  await host.ensureWindow();
  const captureWindow = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/capture.html'));
  if (!captureWindow) throw Error('Sin ventana de captura de prueba');
  await captureWindow.webContents.executeJavaScript(`{
    const Original = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Original {
      constructor(...args) { super(...args); window.motionTestPeer = this; }
    };
    void 0;
  }`);
  if (preferH264) await captureWindow.webContents.executeJavaScript(`{
    const set = RTCRtpTransceiver.prototype.setCodecPreferences;
    RTCRtpTransceiver.prototype.setCodecPreferences = function (codecs) {
      return set.call(this, [...codecs].sort((a,b) => Number(b.mimeType === 'video/H264') - Number(a.mimeType === 'video/H264')));
    };
    void 0;
  }`);
  const counts = () => captureWindow.webContents.executeJavaScript(`(async () => {
    const stats = await window.motionTestPeer.getStats();
    const out = [...stats.values()].find(r => r.type === 'outbound-rtp' && r.kind === 'video');
    return { encoded: out?.framesEncoded ?? 0, sent: out?.framesSent ?? 0,
      captured: stats.get(out?.mediaSourceId)?.frames ?? 0,
      qualityLimitation: out?.qualityLimitationReason, powerEfficientEncoder: out?.powerEfficientEncoder };
  })()`);
  const commands = {
    offer: async () => {
      host.send({
        type: 'start',
        sessionId: randomUUID(),
        audio: false,
        monitorId,
        sourceId: 'synthetic-test-window',
        sourceHeight: 1080,
        quality: { preset: 'auto' },
        iceServers: [],
        deadline: {
          wall: Date.now() + 45_000,
          monotonic: Math.floor(performance.timeOrigin + performance.now()) + 45_000,
        },
      });
      return await waitFor(() => offer, 9000);
    },
    apply: (sdp: string) => host.send({ type: 'answer', sdp }),
    loopback: () => candidate,
    add: (ice: RTCIceCandidateInit) =>
      host.send({ type: 'ice', ...ice } as Extract<ToCapture, { type: 'ice' }>),
    reads: () => reads,
    begin: async () => {
      initialPaints = await getPaints();
      initialCounters = await counts();
      initialTextures = textures; initialPixels = pixelFrames; initialUnchanged = unchanged;
      sampleStart = outbound.length;
      sampling = true;
    },
    senderStats: async () => {
      sampling = false;
      const paints = await getPaints();
      const final = await counts();
      durations.sort((a, b) => a - b);
      const percentiles = (values: number[]) => {
        values.sort((a, b) => a - b);
        return [0.5, 0.95].map(f => Math.round((values[Math.floor(values.length * f)] ?? 0) * 10) / 10);
      };
      return {
        outbound: outbound.slice(sampleStart),
        textures,
        fallbackStage,
        refreshHz: primary.displayFrequency,
        duringSample: {
          painted: measurePaints ? paints - initialPaints : undefined,
          textures: textures - initialTextures, pixelFrames: pixelFrames - initialPixels,
          unchanged: unchanged - initialUnchanged,
          trackSource: final.captured - initialCounters.captured,
          encoded: final.encoded - initialCounters.encoded, sent: final.sent - initialCounters.sent,
          qualityLimitation: final.qualityLimitation, powerEfficientEncoder: final.powerEfficientEncoder,
        },
        readMedianMs: Math.round(durations[Math.floor(durations.length / 2)] ?? 0),
        readP95Ms: Math.round(durations[Math.ceil(durations.length * 0.95) - 1] ?? 0),
        mainRequestMedianP95Ms: percentiles(mainDurations),
        nextRequestAfterMainReplyMedianP95Ms: percentiles(gapsAfterResponse),
        displayGeometryTotalMs: Math.round(geometryMs.reduce((a, b) => a+b, 0)),
        gpuImportMedianP95Ms: percentiles(textureImportMs),
        gpuSendMedianP95Ms: percentiles(textureSendMs),
      };
    },
    stop: async () => {
      authorized = false;
      await host.dispose('fin del ensayo');
      screen.getAllDisplays = liveDisplays; screen.dipToScreenRect = physical;
      sharedTexture.importSharedTexture = importTexture; sharedTexture.sendSharedTexture = sendTexture;
    },
  };
  return commands;
}
