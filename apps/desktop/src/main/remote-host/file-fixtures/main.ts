import { app, BrowserWindow, session } from 'electron';
import { join } from 'node:path';
import { createReadStream, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { RemoteFileEndpoint } from '../remote-file-endpoint.js';
import { bindViewerFileWindow } from '../viewer-file-window.js';
import { CAPTURE_CHANNEL } from '../../../shared/channels.js';
import { parseFromCapture } from '../../../shared/capture-ipc.js';
import { FILE_LIMIT, type FileFrame } from '../../../shared/remote-file-wire.js';

const root = process.env['LUXY_FILE_FIXTURE'];
if (!root) throw new Error('Directorio aislado requerido.');
const temp = root;
app.setPath('userData', join(temp, 'profile'));
app.disableHardwareAcceleration();

async function verify() {
  const profile = session.fromPartition('luxy-file-smoke');
  profile.protocol.handle('http', (req) => {
    const script = new URL(req.url).pathname === '/page.js';
    return new Response(
      script
        ? readFileSync(join(temp, 'page.js'), 'utf8')
        : '<!doctype html><script src="/page.js" defer></script>',
      {
        headers: {
          'content-type': script ? 'application/javascript' : 'text/html',
          'content-security-policy': "default-src 'self'",
        },
      },
    );
  });
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      session: profile,
      preload: join(temp, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  const dir = (role: string) => join(temp, role + '-received');
  const source = (role: string) => join(temp, role + '.bin');
  for (const [role, length] of [
    ['host', 525_001],
    ['viewer', 498_017],
  ] as const)
    writeFileSync(source(role), Buffer.alloc(length, role.charCodeAt(0)));
  const boundary = process.env['LUXY_FILE_BOUNDARY'] === '1';
  if (boundary) truncateSync(source('host'), FILE_LIMIT);
  const make = (
    role: string,
    send: (frame: FileFrame) => void,
    allowed: () => boolean = () => true,
  ) =>
    new RemoteFileEndpoint({
      directory: dir(role),
      allowed,
      send,
      pick: async () => source(role),
      accept: async () => true,
      status: () => {},
    });
  const host = make('host', (raw) =>
    win.webContents.send(CAPTURE_CHANNEL.toCapture, { type: 'file.frame', raw }),
  );
  bindViewerFileWindow(
    win,
    (allowed, send, status) =>
      new RemoteFileEndpoint({
        directory: dir('viewer'),
        allowed,
        send,
        status,
        pick: async () => source('viewer'),
        accept: async () => true,
      }),
  );
  win.webContents.ipc.on(CAPTURE_CHANNEL.fromCapture, (_event, frame: unknown) => {
    const parsed = parseFromCapture(frame);
    if (!parsed.ok || parsed.message.type !== 'file.frame')
      throw new Error('IPC de captura inválido');
    host.frame(parsed.message.raw);
  });
  await win.loadURL('http://localhost:47831/');
  await win.webContents.executeJavaScript(
    boundary ? 'window.testFiles(120000)' : 'window.testFiles()',
  );
  for (const [from, to] of [
    ['host', 'viewer'],
    ['viewer', 'host'],
  ]) {
    const hash = async (path: string) => {
      const digest = createHash('sha256');
      for await (const chunk of createReadStream(path)) digest.update(chunk);
      return digest.digest('hex');
    };
    assert.equal(await hash(join(dir(to!), from + '.bin')), await hash(source(from!)));
  }
  console.log('archivos verificados por ambos extremos' + (boundary ? ' · 256 MiB' : ''));
  host.close();
  win.destroy();
}
void app
  .whenReady()
  .then(verify)
  .then(
    () => app.exit(0),
    (error) => {
      console.error(String(error));
      app.exit(1);
    },
  );
