// Ventana normal de CaptureHost con el preload y el renderer de producción.
// El único proveedor de píxeles posible es el HWND animado del propio helper de prueba.
import { CaptureHost } from '../../src/main/remote-host/capture-window';
import { NativeFrameReader } from '../../src/main/remote-host/native-frame-reader';
import { ipcMain, screen } from 'electron';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { networkInterfaces } from 'node:os';
import type { CapturableDisplay } from '../../src/main/remote-host/display-sources';
import type { FromCapture, ToCapture } from '../../src/shared/capture-ipc';

export async function openNativeHost(
  profile: string,
  waitFor: <T>(fn: () => T, ms: number) => Promise<T>,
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
  let sampling = false;
  class WindowSourceHost extends CaptureHost {
    override resolveSource(id: string | null): CapturableDisplay | null {
      return id === monitorId ? selected : null;
    }
  }
  const host = new WindowSourceHost({
    onLog() {},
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
      const child = spawn(join(profile, 'synthetic.exe'), ['--wire-motion-test'], {
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      const reader = new NativeFrameReader(child);
      return {
        async read() {
          reads++;
          const start = performance.now();
          const frame = await reader.read();
          if (sampling && durations.length < 512) durations.push(performance.now() - start);
          return frame;
        },
        close() {
          reader.close();
        },
      };
    },
  });
  host.attachListener(ipcMain);
  host.bindCaptureSession(
    () => monitorId,
    () => authorized,
  );
  await host.ensureWindow();
  const commands = {
    offer: async () => {
      host.send({
        type: 'start',
        sessionId: randomUUID(),
        audio: false,
        monitorId,
        sourceId: 'synthetic-test-window',
        sourceHeight: 720,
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
    begin: () => {
      sampleStart = outbound.length;
      sampling = true;
    },
    senderStats: () => {
      sampling = false;
      durations.sort((a, b) => a - b);
      return {
        outbound: outbound.slice(sampleStart),
        readMedianMs: Math.round(durations[Math.floor(durations.length / 2)] ?? 0),
        readP95Ms: Math.round(durations[Math.ceil(durations.length * 0.95) - 1] ?? 0),
      };
    },
    stop: async () => {
      authorized = false;
      await host.dispose('fin del ensayo');
    },
  };
  return commands;
}
