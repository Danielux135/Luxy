/* global document, Event, Response */
import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, protocol, session } from 'electron';
import { installProbe } from './probe.mjs';

const directory = process.env.LUXY_PROFILE_DIRECTORY;
app.on('window-all-closed', () => {});
const baseline = process.env.LUXY_PROFILE_BASELINE === '1';
const delayedActive = process.env.LUXY_PROFILE_DELAY === '1';
const scheme = 'luxy-profile';
const origin = scheme + '://fixture';
protocol.registerSchemesAsPrivileged([
  {
    scheme,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);
app.commandLine.appendSwitch('allow-loopback-in-peer-connection');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const output = {
  ok: false,
  startedUtc: new Date().toISOString(),
  source: 'SelfTest WGC own 1080p HWND',
  delayedHostActivationMs: delayedActive ? 550 : 0,
  stages: [],
  codecChecks: [],
  errors: [],
};
async function run() {
  await app.whenReady();
  const { makeHost } = createRequire(import.meta.url)(join(directory, 'host.cjs'));
  const host = makeHost(directory, '(' + installProbe.toString() + ')()', delayedActive);
  const partition = session.fromPartition('luxy-profile-fixture');
  partition.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  partition.setPermissionCheckHandler(() => false);
  partition.setDisplayMediaRequestHandler((_request, done) => done({}), { useSystemPicker: false });
  partition.webRequest.onBeforeRequest((request, done) =>
    done({ cancel: !request.url.startsWith(origin + '/') }),
  );
  const assets = new Map([
    ['/index.html', 'text/html'],
    ['/style.css', 'text/css'],
    ['/viewer.js', 'text/javascript'],
  ]);
  partition.protocol.handle(scheme, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'fixture') return new Response(null, { status: 404 });
    const path = url.pathname;
    try {
      if (assets.has(path))
        return new Response(await readFile(join(directory, path.slice(1))), {
          headers: { 'Content-Type': assets.get(path) + '; charset=utf-8' },
        });
      if (path === '/config.json') return Response.json({ gateway: 'https://profiles.invalid' });
      if (path === '/direct-ipv4.json') return Response.json({ address: null });
      if (path === '/fixture/pair') return Response.json(host.pairing);
      if (!path.startsWith('/fixture/') || request.method !== 'POST')
        return new Response(null, { status: 404 });
      const { sid, message, key } = await request.json();
      switch (path) {
        case '/fixture/key':
          host.setPublicKey(key);
          break;
        case '/fixture/open':
          await host.open(sid);
          break;
        case '/fixture/poll':
          return Response.json(host.poll(sid));
        case '/fixture/request':
          await host.start(message);
          break;
        case '/fixture/send':
          await host.send(message);
          break;
        case '/fixture/close':
          await host.close(sid);
          break;
        default:
          return new Response(null, { status: 404 });
      }
      return Response.json({});
    } catch (error) {
      output.errors.push({ phase: path, error: String(error) });
      return new Response(null, { status: 500 });
    }
  });
  const window = new BrowserWindow({
    width: 840,
    height: 640,
    show: false,
    webPreferences: {
      session: partition,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e, url) => {
    if (!url.startsWith(origin + '/')) e.preventDefault();
  });
  const evaluate = (fn, arg) =>
    contents.executeJavaScript('(' + fn.toString() + ')(' + JSON.stringify(arg) + ')');
  async function until(label, read, accept) {
    const end = Date.now() + 15000;
    let last;
    do {
      last = await read();
      if (accept(last)) return last;
      await delay(150);
    } while (Date.now() < end);
    throw Error(label + ' ' + JSON.stringify(last));
  }
  const status = () =>
    evaluate(() => ({
      page: document.querySelector('#status')?.textContent,
      quality: document.querySelector('#quality-status')?.textContent,
      videoRate: document.querySelector('#video-rate')?.hidden
        ? ''
        : document.querySelector('#video-rate')?.textContent,
      paired: document.querySelector('#paired')?.hidden === false,
      ready: document.querySelector('#connect')?.hidden === false,
    }));
  const click = (id) => evaluate((id) => document.getElementById(id).click(), id);
  const connect = () => click('connect');
  async function disconnect() {
    await click('disconnect');
    await until('desconectar', status, (s) => s.ready);
  }
  const apply = (fields) =>
    evaluate((fields) => {
      const panel = document.querySelector('#quality-panel');
      if (!panel || panel.hidden) throw Error('Panel de vídeo no disponible.');
      for (const [id, value] of fields) {
        const control = document.querySelector('#quality-' + id);
        if (control.type === 'checkbox') control.checked = value;
        else control.value = String(value);
        control.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const button = document.querySelector('#quality-apply');
      if (button.disabled) throw Error('El panel no acepta el cambio de la prueba.');
      button.click();
    }, fields);
  const samples = async () => {
    const [sender, receiver, panel] = await Promise.all([
      host.senderStats(),
      evaluate(() => globalThis.profileStats?.('inbound-rtp')),
      status(),
    ]);
    return { sender, receiver, panel: panel.quality, videoRate: panel.videoRate };
  };
  async function observe(name, expected, previousTrack) {
    let before;
    const checkCodecLabel = !baseline && (name === 'default' || name.endsWith('-reconnected'));
    const result = await until(name, samples, ({ sender, receiver, panel, videoRate }) => {
      if (
        !sender ||
        !receiver ||
        sender.connected !== 'connected' ||
        receiver.connected !== 'connected'
      )
        return false;
      if (
        checkCodecLabel &&
        (!receiver.codec ||
          videoRate?.split(' · ').at(-1) !== receiver.codec.split('/').at(-1).toUpperCase())
      )
        return false;
      if (
        sender.maxFps !== expected.fps ||
        sender.maxBitrate !== expected.bitrate ||
        sender.scale !== expected.scale ||
        (expected.content && sender.contentHint !== expected.content) ||
        (expected.priority && sender.priority !== expected.priority) ||
        sender.width !== expected.width ||
        sender.height !== expected.height ||
        receiver.height !== expected.height ||
        receiver.width !== expected.width ||
        sender.codec !== receiver.codec ||
        (expected.codec && sender.codec?.toLowerCase() !== 'video/' + expected.codec)
      )
        return false;
      if (
        !baseline &&
        (!panel?.includes('Aplicado por el anfitrión') ||
          receiver.qualityAck?.status !== 'applied' ||
          receiver.qualityAck.effective?.maxFps !== expected.fps)
      )
        return false;
      const progressing =
        before && before.receiver < receiver.sourceFrames && before.sender < sender.sourceFrames;
      if (!before) before = { receiver: receiver.sourceFrames, sender: sender.sourceFrames };
      return progressing;
    });
    const { sender, receiver, panel } = result;
    if (previousTrack) assert.equal(sender.track, previousTrack);
    for (const peer of [sender, receiver]) {
      assert.equal(peer.local, 'host');
      assert.equal(peer.remote, 'host');
      assert.equal(peer.protocol, 'udp');
    }
    output.stages.push({
      name,
      utc: new Date().toISOString(),
      sender,
      receiver,
      panel,
      ...(checkCodecLabel ? { videoRate: result.videoRate } : {}),
      advance: {
        encoded: sender.sourceFrames - before.sender,
        decoded: receiver.sourceFrames - before.receiver,
      },
    });
    return sender.track;
  }
  const native = { fps: 96, bitrate: 5000000, scale: 1, width: 1920, height: 1080 };
  try {
    await window.loadURL(origin + '/index.html');
    window.showInactive();
    await until('cargar visor', status, (s) => s.paired);
    await evaluate(() => {
      document.querySelector('#control').checked = false;
      document.querySelector('#ask-files').checked = false;
    });
    await connect();
    let track = await observe('default', native);
    if (!baseline) {
      await apply([['profile', 'saver']]);
      await observe('saver', { ...native, fps: 12, bitrate: 1500000 }, track);
      const custom = [
        ['profile', 'custom'],
        ['fps', 30],
        ['mbps', 3.2],
        ['height', 720],
        ['adaptive', false],
      ];
      const customLimits = { fps: 30, bitrate: 3200000, scale: 1.5, width: 1280, height: 720 };
      await apply(custom);
      await observe('custom', customLimits, track);
      await apply([
        ['fps', 144],
        ['content', 'detail'],
        ['priority', 'maintain-framerate'],
      ]);
      await observe(
        'custom-144',
        { ...customLimits, fps: 144, content: 'detail', priority: 'maintain-framerate' },
        track,
      );
      await apply([['profile', 'auto']]);
      await observe('auto-restored', native, track);
      const offered = await evaluate(() =>
        Array.from(document.querySelector('#quality-codec').options, (o) => o.value),
      );
      for (const codec of ['h264', 'vp8']) {
        if (!offered.includes(codec)) {
          output.codecChecks.push({ codec, supported: false });
          continue;
        }
        const activeCodec = (await samples()).sender.codec;
        await apply([
          ...custom,
          ['content', 'motion'],
          ['priority', 'maintain-resolution'],
          ['codec', codec],
        ]);
        await observe(
          codec + '-pending',
          { ...customLimits, codec: activeCodec.replace('video/', '').toLowerCase() },
          track,
        );
        await disconnect();
        await window.loadURL(origin + '/index.html');
        await until('recuperar los ajustes locales', status, (s) => s.paired);
        await connect();
        const newTrack = await observe(codec + '-reconnected', { ...customLimits, codec });
        assert.notEqual(track, newTrack);
        track = newTrack;
        output.codecChecks.push({ codec, supported: true, reconnected: true });
      }
    }
    await disconnect();
    if (delayedActive)
      assert.ok(
        host.trace.some((item) => item.type === 'denied' && item.code === 'session_closed'),
        'El ensayo no cruzó el guard antes de activar la sesión.',
      );
    assert.deepEqual(output.errors, []);
    output.ok = true;
  } catch (error) {
    output.failure = String(error);
    output.lastStatus = await status().catch(() => ({}));
    output.lastSample = await samples().catch(() => null);
  } finally {
    await host.stop();
    output.hostTrace = host.trace;
    if (!window.isDestroyed()) window.destroy();
  }
}
run()
  .catch((error) => {
    output.failure = String(error);
  })
  .finally(async () => {
    output.endedUtc = new Date().toISOString();
    await writeFile(join(directory, 'result.json'), JSON.stringify(output, null, 2));
    if (!output.ok) console.error(output.failure, output.lastStatus, output.errors);
    app.exit(output.ok ? 0 : 1);
  });
