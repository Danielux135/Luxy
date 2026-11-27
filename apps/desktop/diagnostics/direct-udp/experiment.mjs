// Dos ventanas de prueba sin cámara ni captura de escritorio. La única dirección
// entregada a ICE pertenece al propio portátil. Los candidatos y las claves sólo viven en memoria.
import { app, BrowserWindow, session } from 'electron';
import { generateIdentity, signSdp, verifySdp } from '@luxy/remote-crypto';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL, URL } from 'node:url';
import { runDiscovery } from './stun-local.mjs';
import { runBilateral } from './bilateral-local.mjs';

const profile = process.argv[2];
const { DIRECT_UDP_PORT: port } = await import(pathToFileURL(join(profile, 'remote-udp.mjs')).href);
const { mappedDirectCandidate, DirectCandidateHints } = await import(
  pathToFileURL(join(profile, 'direct-candidate.mjs')).href
);
app.setPath('userData', profile);
app.commandLine.appendSwitch('disable-background-networking');
if (process.argv.includes('--bilateral-local') || process.argv.includes('--motion-local'))
  app.commandLine.appendSwitch('allow-loopback-in-peer-connection');
if (process.argv.includes('--motion-local'))
  app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.on('window-all-closed', () => {});

const report = {
  electron: process.versions.electron,
  chromium: process.versions.chrome,
  port,
  webRequests: 0,
  permissionRequests: 0,
  ok: false,
};
let phase = 'inicio';

async function waitFor(check, milliseconds) {
  const end = Date.now() + milliseconds;
  do {
    const result = await check();
    if (result) return result;
    await delay(90);
  } while (Date.now() < end);
  throw Error('plazo');
}

async function makePeer(name, fixedPort, iceServers = [], motion) {
  const partition = session.fromPartition('luxy-direct-' + name);
  partition.setPermissionRequestHandler((_contents, _permission, callback) => {
    report.permissionRequests++;
    callback(false);
  });
  partition.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_details, callback) => {
      report.webRequests++;
      callback({ cancel: true });
    },
  );
  const window = new BrowserWindow({
    show: false,
    ...(motion?.visible ? { width: 680, height: 420, skipTaskbar: true, focusable: false, autoHideMenuBar: true,
      title: 'Luxy · Prueba temporal de vídeo' } : {}),
    webPreferences: {
      session: partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      ...(motion?.composite && !motion.visible ? { offscreen: { useSharedTexture: true } } : {}),
    },
  });
  if (motion?.composite && !motion.visible) {
    window.webContents.setFrameRate(60);
    window.webContents.on('paint', (event) => event.texture?.release());
  }
  if (fixedPort) window.webContents.setWebRTCUDPPortRange({ min: fixedPort, max: fixedPort });
  await window.loadURL('data:text/html;charset=utf-8,<title>Luxy UDP</title><body></body>');
  if (motion?.visible) {
    await window.webContents.insertCSS('body{background:#15191e;margin:0}video{display:block;width:100%;max-height:95vh}');
    window.showInactive();
  }
  await window.webContents.executeJavaScript(
    'window.fixtureIceServers = ' + JSON.stringify(iceServers),
  );
  await window.webContents.executeJavaScript(
    await readFile(motion?.script ?? new URL('./peer.js', import.meta.url), 'utf8'),
  );
  return (method, arg) =>
    window.webContents.executeJavaScript(
      'window.fixture.' + method + '(' + (arg === undefined ? '' : JSON.stringify(arg)) + ')',
    );
}

function withoutCandidates(sdp) {
  return sdp
    .split(/\r?\n/)
    .filter((line) => !/^a=(candidate:|remote-candidates:|end-of-candidates)/i.test(line))
    .map((line) =>
      line.startsWith('c=IN IP4 ')
        ? 'c=IN IP4 0.0.0.0'
        : line.startsWith('c=IN IP6 ')
          ? 'c=IN IP6 ::'
          : line.replace(/^(m=\S+) \d+ /, '$1 9 '),
    )
    .join('\r\n');
}
function authenticated(sdp, identity, role, sessionId) {
  const signed = signSdp(identity.privateKey, role, sessionId, withoutCandidates(sdp));
  const verdict = verifySdp(signed, {
    pinnedPublicKey: identity.publicKey,
    expectedRole: role,
    expectedSession: sessionId,
  });
  if (!verdict.ok || /a=(candidate:|remote-candidates:|end-of-candidates)/i.test(verdict.sdp))
    throw Error('señal');
  return verdict.sdp;
}
function localRoute(udp) {
  const interfaces = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    (entries ?? [])
      .filter(
        (nic) =>
          nic.family === 'IPv4' &&
          !nic.internal &&
          /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(nic.address),
      )
      .map((nic) => ({ name, address: nic.address })),
  );
  const candidate = udp.find((c) => interfaces.some((i) => i.address === c.address)) ?? udp[0];
  // Chromium puede ocultar la dirección con mDNS. Sólo admitimos una IPv4 local asignada al proceso de prueba.
  const nic =
    interfaces.find((i) => i.address === candidate.address) ??
    interfaces.find(
      (i) => /wi-fi|ethernet/i.test(i.name) && !/vethernet|virtual|vpn/i.test(i.name),
    ) ??
    interfaces[0];
  if (!nic) throw Error('Sin interfaz privada para la prueba.');
  return { candidate, address: nic.address };
}

async function run() {
  const host = await makePeer('host', port);
  const viewer = await makePeer('visor');
  phase = 'signatures';
  const sid = randomUUID();
  const offer = authenticated(await host('offer'), generateIdentity(), 'offer', sid);
  const answer = authenticated(await viewer('answer', offer), generateIdentity(), 'answer', sid);
  await host('apply', answer);

  phase = 'fixedPort';
  const candidates = await waitFor(
    async () => (await viewer('candidates')) && (await host('candidates')),
    8000,
  );
  const udp = candidates.filter((c) => c.protocol === 'udp' && c.type === 'host');
  report.udpCandidates = udp.length;
  report.fixedPort = udp.length > 0 && udp.every((c) => c.port === port);
  if (!report.fixedPort) throw Error('puerto');

  phase = 'noRoute';
  await delay(1900);
  const before = await viewer('snapshot');
  report.noRoute = !before.selected && !before.message && !before.pixels && !before.connected;
  if (!report.noRoute) throw Error('ruta inesperada');

  phase = 'selectedManualRoute';
  const { candidate, address } = localRoute(udp);
  // El constructor real exige una IPv4 pública. Este marcador jamás se entrega al navegador.
  const placeholder = '192.31.196.1';
  const fields = mappedDirectCandidate(candidate.candidate, placeholder)?.split(' ');
  if (!fields || fields[4] !== placeholder) throw Error('candidata');
  fields[4] = address;
  await viewer('add', {
    candidate: fields.join(' '),
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex,
  });
  const after = await waitFor(async () => {
    const state = await viewer('snapshot');
    return state.connected && state.message && state.pixels && state.selected && state;
  }, 12500);
  const source = await host('snapshot');
  report.matchedEndpoint =
    after.selected.remoteAddress === address &&
    after.selected.remotePort === port &&
    after.selected.protocol === 'udp' &&
    source.selected?.localPort === port;
  report.viewerCandidate = after.selected.remoteType;
  report.hostLearnedCandidate = source.selected?.remoteType;
  report.frame = { width: after.width, height: after.height, pixels: after.pixels };
  report.message = after.message;
  phase = 'cut';
  report.remoteCutObserved =
    (await host('cut')) && (await waitFor(() => viewer('channelClosed'), 8000));
  report.cut = report.remoteCutObserved && (await viewer('cut'));
  report.ok =
    report.matchedEndpoint && report.cut && !report.webRequests && !report.permissionRequests;
}

app
  .whenReady()
  .then(async () => {
    if (process.argv.includes('--motion-local')) {
      delete report.port;
      const { runMotion } = await import('./motion-local.mjs');
      return runMotion({
        report,
        makePeer,
        authenticated,
        waitFor,
        profile,
        native: process.argv.includes('--wgc'),
        visible: process.argv.includes('--visible'),
        preferH264: process.argv.includes('--prefer-h264'),
        baseline: process.argv.includes('--r4'),
        stage: (name) => {
          phase = name;
        },
      });
    }
    if (!process.argv.includes('--bilateral-local') && !process.argv.includes('--stun-local'))
      return run();
    const experiment = process.argv.includes('--bilateral-local') ? runBilateral : runDiscovery;
    delete report.port;
    return experiment({
      report,
      makePeer,
      authenticated,
      waitFor,
      DirectCandidateHints,
      stage: (name) => {
        phase = name;
      },
    });
  })
  .catch(() => {
    report.failedAt = phase;
  })
  .then(() => writeFile(join(profile, 'result.json'), JSON.stringify(report)))
  .finally(() => app.exit(report.ok ? 0 : 1));
