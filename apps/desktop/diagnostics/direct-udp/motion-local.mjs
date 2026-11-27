// Ensayo Windows: node apps/desktop/diagnostics/direct-udp/verify.mjs --motion-local [--r4] [--wgc]
// --r4 carga el circuito de captura de la revisión de la prueba física.
// --wgc captura sólo la ventana animada del propio ejecutable de pruebas.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { generateIdentity } from '@luxy/remote-crypto';

const fromHere = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const baseline = 'a183d02';
const capturePath = 'apps/desktop/src/renderer/capture/native-video.ts';

export async function buildMotion(directory, flags) {
  const { build } = await import('vite');
  const previous = flags.includes('--r4');
  const files = [
    capturePath,
    'apps/desktop/src/main/remote-host/capture-window.ts',
    'apps/desktop/src/main/remote-host/native-frame-reader.ts',
    'apps/desktop/src/renderer/capture/main.ts',
    'apps/desktop/src/shared/codec-preferences.ts',
  ];
  const plugins = previous
    ? [
        {
          name: 'luxy-motion-baseline',
          enforce: 'pre',
          load(id) {
            const path = files.find((file) => id.replaceAll('\\', '/').endsWith('/' + file));
            if (!path) return;
            const prior = spawnSync('git', ['show', baseline + ':' + path], {
              cwd: fromHere('../../../..'),
              encoding: 'utf8',
              windowsHide: true,
            });
            assert.equal(prior.status, 0, 'No se pudo leer la fuente de r4.');
            return prior.stdout;
          },
        },
      ]
    : [];
  await build({
    configFile: false,
    define: { __MOTION_R4__: JSON.stringify(previous) },
    publicDir: false,
    logLevel: 'silent',
    plugins,
    build: {
      outDir: directory,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: fromHere('./motion-peer.ts'),
        name: 'motionFixture',
        formats: ['iife'],
        fileName: () => 'motion-peer.js',
      },
    },
  });
  if (!flags.includes('--wgc')) return;
  let buildScript = fromHere('../../native/windows-capture/build.ps1');
  if (previous) {
    // Conserva también el generador de la medición histórica. Su temporizador y la
    // copia WGC originales permiten reproducir la referencia publicada a 720p.
    const source = join(directory, 'wgc-r4');
    await mkdir(source);
    for (const name of ['build.ps1', 'Program.cs', 'DesktopEvents.cs', 'MonitorBinding.cs']) {
      const prior = spawnSync('git', ['show', 'c85b578:apps/desktop/native/windows-capture/' + name],
        { cwd: fromHere('../../../..'), windowsHide: true });
      assert.equal(prior.status, 0);
      await writeFile(join(source, name), prior.stdout);
    }
    const fixture = spawnSync('git', ['show', 'c85b578:apps/desktop/native/windows-capture/SyntheticTest.cs'],
      { cwd: fromHere('../../../..'), windowsHide: true, encoding: 'utf8' });
    assert.equal(fixture.status, 0);
    await writeFile(join(source, 'SyntheticTest.cs'), '#define CAPTURE_R4_BENCH\n' + fixture.stdout);
    const capture = spawnSync(
      'git',
      ['show', baseline + ':apps/desktop/native/windows-capture/FrameSource.cs'],
      { cwd: fromHere('../../../..'), windowsHide: true },
    );
    assert.equal(capture.status, 0);
    await writeFile(join(source, 'FrameSource.cs'), capture.stdout);
    buildScript = join(source, 'build.ps1');
  }
  const compile = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'RemoteSigned',
      '-File',
      buildScript,
      '-OutputPath',
      join(directory, 'synthetic.exe'),
      '-SelfTest',
    ],
    { windowsHide: true, timeout: 30_000, stdio: 'inherit' },
  );
  assert.equal(compile.status, 0, 'No se pudo compilar el capturador de la ventana de prueba.');
  const temporaryApp = join(directory, 'app');
  const out = join(temporaryApp, 'out');
  await mkdir(temporaryApp, { recursive: true });
  await writeFile(
    join(temporaryApp, 'package.json'),
    JSON.stringify({ name: 'luxy-motion-bench', main: 'entry.mjs' }),
  );
  await writeFile(
    join(temporaryApp, 'entry.mjs'),
    'import ' + JSON.stringify(new URL('./experiment.mjs', import.meta.url).href) + ';\n',
  );
  const config = {
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    plugins,
    ssr: { noExternal: true },
  };
  await build({
    ...config,
    build: {
      outDir: directory,
      emptyOutDir: false,
      ssr: fromHere('./motion-native-host.ts'),
      rollupOptions: {
        external: ['electron', 'koffi'],
        output: { format: 'es', entryFileNames: 'motion-host.mjs', paths: { koffi: import.meta.resolve('koffi') } },
      },
    },
  });
  await build({
    ...config,
    build: {
      outDir: join(out, 'preload'),
      emptyOutDir: false,
      ssr: fromHere('../../src/preload/capture.ts'),
      rollupOptions: {
        external: ['electron'],
        output: { format: 'cjs', entryFileNames: 'capture.cjs' },
      },
    },
  });
  await build({
    ...config,
    build: {
      outDir: join(out, 'renderer'),
      emptyOutDir: false,
      lib: {
        entry: fromHere('../../src/renderer/capture/main.ts'),
        name: 'motionCapture',
        formats: ['iife'],
        fileName: () => 'capture.js',
      },
    },
  });
  await writeFile(
    join(out, 'renderer', 'capture.html'),
    '<!doctype html><meta charset="utf-8"><script defer src="capture.js"></script>',
  );
}

export async function runMotion({
  report,
  makePeer,
  authenticated,
  waitFor,
  profile,
  native,
  visible,
  preferH264,
  baseline: old,
  stage,
}) {
  const script = join(profile, 'motion-peer.js');
  let host;
  let viewer;
  try {
    stage('start-motion-peers');
    if (native) {
      const { openNativeHost } = await import(pathToFileURL(join(profile, 'motion-host.mjs')).href);
      const commands = await openNativeHost(profile, waitFor, !old, visible, preferH264);
      host = (method, arg) => commands[method](arg);
    } else host = await makePeer('motion-host', undefined, [], { script });
    viewer = await makePeer('motion-viewer', undefined, [], { script, composite: true, visible });
    report.viewport = visible ? 'non-activating-window' : 'offscreen-compositor';
    report.revision = old ? baseline : 'working-tree';
    report.source = native ? 'own-animated-wgc-window' : 'synthetic-rgba-10ms';
    const sid = randomUUID();
    const start = performance.now();
    stage('motion-offer');
    const offer = authenticated(await host('offer'), generateIdentity(), 'offer', sid);
    const answer = authenticated(await viewer('answer', offer), generateIdentity(), 'answer', sid);
    await host('apply', answer);
    stage('motion-loopback');
    const h = await waitFor(() => host('loopback'), 6000);
    // Con permisos de medios denegados, el host puede ofrecer sólo su interfaz
    // principal. La dirección la ha comprobado el propio equipo antes de ofrecerla.
    // Se intercambia sólo una candidata por peer y ambas son del mismo Windows.
    const ownAddress = h.candidate.split(' ')[4];
    const v = await waitFor(() => viewer('loopback', ownAddress), 6000);
    await Promise.all([host('add', v), viewer('add', h)]);
    stage('first-decoded-motion');
    await waitFor(() => viewer('first'), 8000);
    report.firstFrameMs = Math.round(performance.now() - start);
    await delay(2200);
    stage('measuring-motion');
    if (native) await host('begin');
    const [sample, readCount] = await Promise.all([viewer('measure', 8000), host('reads')]);
    Object.assign(report, sample);
    report.meets1080p60 = report.width === 1920 && report.height === 1080 &&
      report.distinctFrames * 1000 >= 60 * report.elapsedMs && report.invalidFrames === 0;
    report.readsDuringSample = (await host('reads')) - readCount;
    report.host = await host('senderStats');
    report.callbacksPerSecondWithoutReadback = await viewer('callbackRateOnly', 2000);
    report.ok =
      report.width === (old ? 1280 : 1920) &&
      report.height === (old ? 720 : 1080) &&
      report.distinctFrames >= 2 &&
      report.invalidFrames === 0 &&
      report.viewerFps.length >= 3 &&
      report.viewerFps.some((fps) => fps > 0) &&
      report.selectedSameMachine &&
      !report.permissionRequests &&
      !report.webRequests;
  } catch (error) {
    if (viewer) report.frameStatus = await viewer('frameStatus');
    throw error;
  } finally {
    if (host) await host('stop');
    if (viewer) await viewer('stop');
  }
}
