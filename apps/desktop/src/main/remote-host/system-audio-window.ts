import { BrowserWindow, MessageChannelMain, session, type WebFrameMain } from 'electron';
import { pathToFileURL } from 'node:url';
import { SYSTEM_AUDIO } from '../../shared/system-audio.js';

/**
 * Sólo este documento vacío y local pide loopback. Electron clasifica la petición
 * como «media» antes de llamar al selector. Mantener el permiso fuera de la
 * ventana que habla con el peer evita abrir allí otras APIs de captura.
 */
export class SystemAudioWindow {
  private readonly window: BrowserWindow;
  private readonly watchdog: ReturnType<typeof setInterval>;
  private requested = false;
  private picked = false;

  constructor(private readonly page: string, preload: string, private readonly authorized: () => boolean, muteHost: boolean) {
    const profile = session.fromPartition('luxy-system-audio');
    const url = pathToFileURL(page).href;
    const window = new BrowserWindow({ show: false, focusable: false, skipTaskbar: true, width: 1, height: 1,
      webPreferences: { session: profile, sandbox: true, contextIsolation: true, nodeIntegration: false,
        webSecurity: true, backgroundThrottling: false, offscreen: true, preload, additionalArguments: [SYSTEM_AUDIO.sourceArgument] } });
    this.window = window;
    const valid = () => !window.isDestroyed() && window.webContents.getURL() === url && this.authorized();
    profile.setPermissionCheckHandler(() => false);
    profile.setPermissionRequestHandler((contents, permission, reply, details) => {
      const allow = contents === window.webContents && valid() && !this.requested && permission === 'media' &&
        details.isMainFrame && details.requestingUrl === url && 'mediaTypes' in details && details.mediaTypes?.length === 0;
      if (allow) this.requested = true;
      reply(allow);
    });
    profile.setDisplayMediaRequestHandler((request, reply) => {
      if (valid() && this.requested && !this.picked && request.frame === window.webContents.mainFrame &&
          request.audioRequested && request.videoRequested) {
        this.picked = true;
        // Chromium exige una pista de vídeo. Limitarla a nuestra página vacía.
        reply({ video: request.frame, audio: muteHost ? 'loopbackWithMute' : 'loopback' });
      } else {
        try { reply({}); } catch { /* Electron 43 señala la denegación como petición sin fuente. */ }
      }
    }, { useSystemPicker: false });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    this.watchdog = setInterval(() => { if (!this.authorized()) this.close(); }, 250);
    window.once('closed', () => clearInterval(this.watchdog));
  }

  async connect(receiver: WebFrameMain, sessionId: string): Promise<boolean> {
    try {
      await this.window.loadFile(this.page);
      if (!this.authorized() || this.window.isDestroyed()) return false;
      const { port1, port2 } = new MessageChannelMain();
      try {
        receiver.postMessage(SYSTEM_AUDIO.port, sessionId, [port1]);
        this.window.webContents.mainFrame.postMessage(SYSTEM_AUDIO.port, null, [port2]);
      } catch {
        port1.close();
        port2.close();
        return false;
      }
      return true;
    } finally {
      if (!this.authorized()) this.close();
    }
  }

  close(): void {
    clearInterval(this.watchdog);
    if (!this.window.isDestroyed()) this.window.destroy();
  }
}
