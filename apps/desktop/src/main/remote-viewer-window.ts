import { app, BrowserWindow, session, type Event, type Session, type WebContents } from 'electron';
import { join } from 'node:path';
import { bindViewerFileWindow } from './remote-host/viewer-file-window.js';
import { revealWindow } from './windows.js';

const viewerAddress = 'http://localhost:47831';
const viewerPage = viewerAddress + '/';
const partition = 'persist:luxy-remote-viewer';

export class RemoteViewerWindow {
  private current: BrowserWindow | null = null;
  private profile: Session | null = null;

  private allowsFullscreen(contents: WebContents | null, permission: string, details?: {
    isMainFrame: boolean;
    requestingUrl?: string;
  }): boolean {
    return permission === 'fullscreen' && details?.isMainFrame === true && details.requestingUrl === viewerPage &&
      !!contents && this.current?.webContents === contents && contents.getURL() === viewerPage;
  }

  async open(address: string): Promise<void> {
    if (address !== viewerAddress) throw new Error('Dirección del visor desconocida.');
    if (this.current && !this.current.isDestroyed()) {
      revealWindow(this.current);
      return;
    }
    if (!this.profile) {
      const profile = session.fromPartition(partition);
      profile.setPermissionCheckHandler((contents, permission, origin, details) =>
        origin === viewerAddress && this.allowsFullscreen(contents, permission, details));
      profile.setPermissionRequestHandler((contents, permission, respond, details) =>
        respond(this.allowsFullscreen(contents, permission, details)));
      profile.setDisplayMediaRequestHandler((_request, respond) => respond({}));
      profile.on('will-download', event => event.preventDefault());
      this.profile = profile;
    }
    const win = new BrowserWindow({
      width: 1280,
      height: 800,
      minWidth: 600,
      minHeight: 400,
      show: false,
      backgroundColor: '#10171d',
      title: 'Luxy Remote',
      autoHideMenuBar: true,
      webPreferences: {
        session: this.profile,
        preload: join(app.getAppPath(), 'out', 'viewer-preload', 'viewer.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false,
        devTools: false,
      },
    });
    this.current = win;
    win.once('closed', () => {
      if (this.current === win) this.current = null;
    });
    try {
      win.setMenu(null);
      const contents = win.webContents;
      contents.setIgnoreMenuShortcuts(true);
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
      const allowPageOnly = (event: Event, url: string) => {
        if (url !== viewerPage) event.preventDefault();
      };
      contents.on('will-navigate', allowPageOnly);
      contents.on('will-redirect', allowPageOnly);
      contents.on('will-frame-navigate', (event) => {
        if (!event.isMainFrame || event.url !== viewerPage) event.preventDefault();
      });
      contents.on('will-attach-webview', event => event.preventDefault());
      bindViewerFileWindow(win);
      await win.loadURL(viewerPage);
      if (win.isDestroyed()) throw new Error('Se ha cerrado la ventana del visor.');
      revealWindow(win);
    } catch (error) {
      if (!win.isDestroyed()) win.destroy();
      throw error;
    }
  }

  close(): void {
    // El renderer no puede conservar una sesión al cambiar el gateway o salir de Luxy.
    if (this.current && !this.current.isDestroyed()) this.current.destroy();
  }
}
