import { app, BrowserWindow, screen, session, type MenuItemConstructorOptions } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

let current: BrowserWindow | null = null;

export function motionPatternMenu(report: (message: string) => void): MenuItemConstructorOptions {
  return {
    label: 'Mostrar patrón de prueba',
    submenu: screen.getAllDisplays().map((display, index) => ({
      label: display.label || `Pantalla ${index + 1}`,
      click: () => {
        const target = screen.getAllDisplays().find(d => d.id === display.id);
        if (!target) { report('El monitor elegido ya no está disponible.'); return; }
        if (current && !current.isDestroyed()) current.destroy();
        const profile = session.fromPartition('luxy-motion-pattern');
        const directory = join(app.getAppPath(), app.isPackaged ? 'out/renderer' : 'src/renderer/public', 'patron-luxy');
        const file = join(directory, 'index.html');
        const assets = new Set([file, join(directory, 'paint.js')].map(path => pathToFileURL(path).href));
        profile.webRequest.onBeforeRequest((request, callback) => callback({ cancel: !assets.has(request.url) }));
        profile.setPermissionCheckHandler(() => false);
        profile.setPermissionRequestHandler((_wc, _permission, respond) => respond(false));
        const win = new BrowserWindow({
          ...target.bounds, show: false, frame: false, backgroundColor: '#122941',
          title: 'Luxy Remote · Patrón de prueba',
          webPreferences: { session: profile, sandbox: true, contextIsolation: true,
            nodeIntegration: false, webSecurity: true, webviewTag: false, devTools: false, spellcheck: false },
        });
        current = win;
        win.setMenu(null);
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        win.webContents.on('will-navigate', event => event.preventDefault());
        win.webContents.on('will-attach-webview', event => event.preventDefault());
        win.webContents.on('before-input-event', (event, input) => {
          if (input.type === 'keyDown' && input.key === 'Escape') {
            event.preventDefault();
            win.close();
          }
        });
        win.once('closed', () => { if (current === win) current = null; });
        void win.loadFile(file).then(() => {
          if (win.isDestroyed()) return;
          win.setFullScreen(true);
          win.show();
        }).catch(() => {
          if (!win.isDestroyed()) { win.destroy(); report('No se pudo abrir el patrón local.'); }
        });
      },
    })),
  };
}
