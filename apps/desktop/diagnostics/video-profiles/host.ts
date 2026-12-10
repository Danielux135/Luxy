import {
  InMemorySignaling,
  type SignalingChannel,
  type SignalingMessage,
} from '@luxy/remote-protocol';
import { fromBase64Url, generateIdentity, toBase64Url } from '@luxy/remote-crypto';
import { BrowserWindow, ipcMain, screen } from 'electron';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { CaptureHost } from '../../src/main/remote-host/capture-window';
import { NativeFrameReader } from '../../src/main/remote-host/native-frame-reader';
import { SessionHost } from '../../src/main/remote-host/session-host';
import { InputDispatcher } from '../../src/main/remote-host/input-dispatcher';
import type { CapturableDisplay } from '../../src/main/remote-host/display-sources';
import type { FromCapture, ToCapture } from '../../src/shared/capture-ipc';

export function makeHost(directory: string, probe: string, delayedActive: boolean) {
  const identity = generateIdentity();
  const pairing = {
    hostId: randomUUID(),
    deviceId: randomUUID(),
    hostKey: toBase64Url(identity.publicKey),
    name: 'Patrón local de prueba',
  };
  const transport = new InMemorySignaling();
  const primary = screen.getPrimaryDisplay();
  const display: CapturableDisplay = {
    id: String(primary.id),
    label: pairing.name,
    primary: true,
    bounds: primary.bounds,
    scaleFactor: primary.scaleFactor,
    rotation: primary.rotation,
    sourceId: 'own-test-pattern',
  };
  const trace: Array<Record<string, unknown>> = [];
  const failInput = (): never => {
    throw Error('Este ensayo sólo permite vídeo.');
  };
  const dispatcher = new InputDispatcher(
    {
      moveTo: failInput,
      mouseButton: failInput,
      scroll: failInput,
      keyDown: failInput,
      keyUp: failInput,
      typeText: failInput,
    },
    [display],
  );
  const sessions = new Map<string, { socket: SignalingChannel; pending: SignalingMessage[] }>();
  let host: SessionHost | undefined, controllerKey: string | undefined, ongoing: string | undefined;
  let captureWindow: BrowserWindow | undefined;
  class OwnCapture extends CaptureHost {
    override async refreshDisplays() {
      return [display];
    }
    override resolveSource(id: string | null) {
      return id === null || id === display.id ? display : null;
    }
    override async ensureWindow() {
      const port = await super.ensureWindow();
      captureWindow = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().endsWith('/capture.html'),
      );
      if (!captureWindow) throw Error('Falta el renderer propio.');
      await captureWindow.webContents.executeJavaScript(probe);
      return port;
    }
    override send(message: ToCapture) {
      if (message.type === 'quality')
        trace.push({ type: 'quality-ipc', seq: message.requestSeq, quality: message.quality });
      super.send(message);
    }
  }
  const capture = new OwnCapture({
    onLog() {},
    onMessage(message: FromCapture) {
      if (message.type === 'control') {
        const envelope = JSON.parse(message.raw);
        if (envelope.msg?.type === 'quality.set')
          trace.push({ type: 'quality-channel', seq: envelope.seq, channel: message.channel });
      }
      if (message.type === 'state') trace.push({ type: 'rtc-state', state: message.state });
      if (message.type === 'error') trace.push({ type: 'capture-error', code: message.code });
      const current = host;
      const activateLater =
        delayedActive && message.type === 'state' && message.state === 'connected';
      const ready = activateLater ? wait(550) : Promise.resolve();
      void ready
        .then(() => current?.handleCaptureMessage(message))
        .catch((error) => trace.push({ type: 'host-error', message: String(error) }));
    },
    openFrameSource() {
      const helper = spawn(join(directory, 'pattern.exe'), ['--wire-motion-visible-test'], {
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      return new NativeFrameReader(helper);
    },
  });
  capture.attachListener(ipcMain);
  return {
    pairing,
    trace,
    setPublicKey(key: string) {
      if (controllerKey && controllerKey !== key) throw Error('Cambió la identidad de prueba.');
      controllerKey = key;
    },
    async open(sid: string) {
      if (sessions.has(sid)) throw Error('Sesión repetida.');
      const socket = await transport.open(sid, pairing.deviceId);
      const pending: SignalingMessage[] = [];
      socket.subscribe((message) => pending.push(message));
      sessions.set(sid, { socket, pending });
    },
    async start(message: SignalingMessage) {
      if (
        !controllerKey ||
        message.from !== pairing.deviceId ||
        !sessions.has(message.sessionId) ||
        message.kind !== 'session.request'
      )
        throw Error('Solicitud ajena al banco.');
      if (host) await host.end('user_ended_local');
      const session = new SessionHost({
        hostDeviceId: pairing.hostId,
        deviceName: pairing.name,
        privateKey: identity.privateKey,
        pinnedPublicKey: fromBase64Url(controllerKey),
        policy: { devicePermissions: ['view'], unattended: false, deviceActive: true },
        isDeviceActive: () => true,
        signaling: transport,
        captureHost: capture,
        dispatcher,
        onLog(message, fields) {
          if (message === 'mensaje de control rechazado')
            trace.push({ type: 'denied', code: fields?.code });
        },
        indicator: { show() {}, update() {}, hide() {} },
        askUser: async (req) => ({
          accepted: req.deviceId === pairing.deviceId && req.requested.join(',') === 'view',
          granted: ['view'],
        }),
      });
      host = session;
      ongoing = message.sessionId;
      if (typeof message.payload !== 'object' || !message.payload)
        throw Error('Solicitud sin contenido.');
      const started = await session.start({ ...message.payload, sessionId: message.sessionId });
      if (!started.ok) throw Error(started.reason);
    },
    async send(message: SignalingMessage) {
      const room = sessions.get(message.sessionId);
      if (!room || message.from !== pairing.deviceId) throw Error('Señal ajena al ensayo.');
      await room.socket.send(message);
    },
    poll(sid: string) {
      return sessions.get(sid)?.pending.splice(0) ?? [];
    },
    async close(sid: string) {
      const room = sessions.get(sid);
      if (room) await room.socket.close();
      sessions.delete(sid);
      if (ongoing === sid) {
        await host?.end('user_ended_local');
        ongoing = undefined;
      }
    },
    async senderStats() {
      return captureWindow && !captureWindow.isDestroyed()
        ? captureWindow.webContents.executeJavaScript('globalThis.profileStats("outbound-rtp")')
        : undefined;
    },
    async stop() {
      await host?.end('user_ended_local');
      for (const { socket } of sessions.values()) await socket.close();
    },
  };
}
