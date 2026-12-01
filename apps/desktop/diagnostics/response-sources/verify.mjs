// ventana oculta con recibos ficticios; no abre Studio, su agente ni el perfil habitual.
import { app, BrowserWindow, session } from 'electron';
import { build } from 'esbuild';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout, clearTimeout } from 'node:timers';
import console from 'node:console';
const parent = resolve(import.meta.dirname, '../../.tsbuild');
mkdirSync(parent, { recursive: true });
const root = mkdtempSync(join(parent, 'phrase-'));
app.setPath('userData', join(root, 'profile'));
app.commandLine.appendSwitch('disable-background-networking');
const timeout = setTimeout(() => { console.error('Tiempo agotado en el ensayo de fuentes'); app.exit(1); }, 30000);
app.whenReady().then(async () => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_event, reply) => reply({ cancel: true }));
  await build({ entryPoints: [join(import.meta.dirname, 'fixture.tsx')], bundle: true, platform: 'browser', format: 'iife',
    jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, outfile: join(root, 'fixture.js') });
  writeFileSync(join(root, 'fixture.html'), '<!doctype html><html lang="es"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; style-src \'self\' \'unsafe-inline\'"><link rel="stylesheet" href="fixture.css"><main id="root"></main><script src="fixture.js"></script></html>');
  const win = new BrowserWindow({ show: false, width: 805, height: 725, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  await win.loadFile(join(root, 'fixture.html'));
  const result = await win.webContents.executeJavaScript('window.verifySources()');
  console.log(result);
  clearTimeout(timeout); app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });