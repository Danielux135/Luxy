import { app, BrowserWindow, session } from 'electron';
import { build } from 'esbuild';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout, clearTimeout } from 'node:timers';
import console from 'node:console';

/** sólo fixtures locales y de confianza; nunca carga Studio ni el perfil del usuario. */
export function verifyRenderer(directory, prefix, entry, { exercise, timeoutMs = 30000, offscreen = false } = {}) {
  const parent = resolve(import.meta.dirname, '../.tsbuild');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, prefix));
  app.setPath('userData', join(root, 'profile'));
  app.commandLine.appendSwitch('disable-background-networking');
  const timeout = setTimeout(() => { console.error('Tiempo agotado en el ensayo de ' + prefix); app.exit(1); }, timeoutMs);
  app.whenReady().then(async () => {
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_event, reply) => reply({ cancel: true }));
    await build({ entryPoints: [join(directory, 'fixture.tsx')], bundle: true, platform: 'browser', format: 'iife',
      jsx: 'automatic', loader: { '.webp': 'file', '.woff2': 'file' }, define: { 'process.env.NODE_ENV': '"production"' }, outfile: join(root, 'fixture.js') });
    writeFileSync(join(root, 'fixture.html'), '<!doctype html><html lang="es"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; style-src \'self\' \'unsafe-inline\'"><link rel="stylesheet" href="fixture.css"><main id="root"></main><script src="fixture.js"></script></html>');
    const win = new BrowserWindow({ show: false, width: 805, height: 725,
      webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen } });
    await win.loadFile(join(root, 'fixture.html'));
    const run = async name => {
      const result = await win.webContents.executeJavaScript(`(async () => {
        try { return { value: await window[${JSON.stringify(name)}]() }; }
        catch (error) { return { failure: String(error.stack ?? error) }; }
      })()`);
      if (result.failure) throw new Error(result.failure);
      return result.value;
    };
    const result = exercise ? await exercise({ win, run, root }) : await run(entry);
    console.log(result); clearTimeout(timeout); app.exit(0);
  }).catch((error) => { console.error(error); app.exit(1); });
}
