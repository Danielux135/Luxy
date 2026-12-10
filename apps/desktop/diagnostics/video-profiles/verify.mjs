// Windows, from the repository root: node apps/desktop/diagnostics/video-profiles/verify.mjs
// --delayed-active exercises the one-second quality retry during session startup.
// The command prints its temporary result.json. The two peers exchange signed signals
// in this process; media, the ordered control channel, UI and WGC are real.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { build } from 'esbuild';
import electron from 'electron';

const local = dirname(fileURLToPath(import.meta.url));
const root = resolve(local, '../../../..');
const desktop = join(root, 'apps', 'desktop');
const viewer = join(desktop, 'src/renderer/remote-web');
const directory = await mkdtemp(join(tmpdir(), 'luxy-perfil-local-'));
const appDir = join(directory, 'app');
const out = join(appDir, 'out');
const gateway = 'https://profiles.invalid';
await mkdir(appDir);
await writeFile(
  join(appDir, 'package.json'),
  JSON.stringify({ name: 'luxy-video-profile-fixture', main: 'entry.mjs' }),
);
await writeFile(
  join(appDir, 'entry.mjs'),
  'import ' + JSON.stringify(new URL('./worker.mjs', import.meta.url).href) + ';',
);
await symlink(
  await realpath(join(root, 'node_modules')),
  join(directory, 'node_modules'),
  'junction',
);
const alias = Object.fromEntries(
  ['remote-crypto', 'remote-protocol'].map((name) => [
    '@luxy/' + name,
    join(root, 'packages', name, 'src/index.ts'),
  ]),
);
const common = { bundle: true, alias, logLevel: 'warning' };
const bootstrap = `
import {installProbe} from ${JSON.stringify(join(local, 'probe.mjs'))};
import {viewerIdentity, loadPairing, savePairing} from './store.ts';
installProbe();
const gateway=${JSON.stringify(gateway)};
const identity=await viewerIdentity(gateway);
await fetch('/fixture/key',{method:'POST',body:JSON.stringify({key:identity.publicKey})});
if(!await loadPairing(gateway)) await savePairing(gateway,await (await fetch('/fixture/pair')).json());
await import('./main.ts');`;
await Promise.all([
  build({
    ...common,
    entryPoints: [join(local, 'host.ts')],
    outfile: join(directory, 'host.cjs'),
    platform: 'node',
    format: 'cjs',
    external: ['electron', 'koffi'],
  }),
  build({
    ...common,
    entryPoints: [join(desktop, 'src/preload/capture.ts')],
    outfile: join(out, 'preload/capture.cjs'),
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
  }),
  build({
    ...common,
    entryPoints: [join(desktop, 'src/renderer/capture/main.ts')],
    outfile: join(out, 'renderer/capture.js'),
    platform: 'browser',
    format: 'iife',
  }),
  build({
    ...common,
    stdin: { contents: bootstrap, resolveDir: viewer },
    outfile: join(directory, 'viewer.js'),
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    plugins: [
      {
        name: 'in-process-signal',
        setup(b) {
          b.onResolve({ filter: /^\.\/gateway-signaling\.js$/ }, (args) =>
            args.importer.replaceAll('\\', '/').includes('/packages/remote-protocol/src/')
              ? { path: join(local, 'signal.mjs') }
              : undefined,
          );
        },
      },
    ],
  }),
]);
await writeFile(
  join(out, 'renderer/capture.html'),
  '<!doctype html><meta charset="utf-8"><script defer src="capture.js"></script>',
);
const html = (await readFile(join(viewer, 'index.html'), 'utf8'))
  .replace('<head>', '<head><meta name="luxy-viewer-gateway" content="' + gateway + '">')
  .replace('src="./main.ts"', 'src="./viewer.js"');
await writeFile(join(directory, 'index.html'), html);
await writeFile(join(directory, 'style.css'), await readFile(join(viewer, 'style.css')));
const compile = spawnSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-ExecutionPolicy',
    'RemoteSigned',
    '-File',
    join(desktop, 'native/windows-capture/build.ps1'),
    '-OutputPath',
    join(directory, 'pattern.exe'),
    '-SelfTest',
  ],
  { windowsHide: true, stdio: 'inherit', timeout: 45000 },
);
assert.equal(compile.status, 0, 'No se compiló el patrón propio.');
if (process.argv.includes('--build-only')) {
  console.log(directory);
  process.exit(0);
}
const env = {
  ...process.env,
  LUXY_PROFILE_DIRECTORY: directory,
  LUXY_PROFILE_BASELINE: process.argv.includes('--baseline') ? '1' : '0',
  LUXY_PROFILE_DELAY: process.argv.includes('--delayed-active') ? '1' : '0',
};
delete env.ELECTRON_RUN_AS_NODE;
const checked = spawnSync(electron, [appDir, '--user-data-dir=' + join(directory, 'chromium')], {
  cwd: root,
  env,
  windowsHide: true,
  stdio: 'inherit',
  timeout: 140000,
});
console.log(join(directory, 'result.json'));
assert.equal(checked.status, 0, checked.error?.message ?? 'El worker terminó con error.');
const evidence = JSON.parse(await readFile(join(directory, 'result.json'), 'utf8'));
assert.equal(evidence.ok, true, evidence.failure);
assert.ok(evidence.stages.length >= (env.LUXY_PROFILE_BASELINE === '1' ? 1 : 4));
