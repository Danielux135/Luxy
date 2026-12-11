// Windows: node apps/desktop/diagnostics/own-input/verify.mjs [--preflight | --expect-elevated-pause | --attended-elevated]
// --preflight compiles and creates the private HWND without switching desktops.
// In normal mode a standard Windows account must deliver the input; in negative
// mode an elevated host must report protection and the form must receive no keys or clicks.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import process from 'node:process';
import console from 'node:console';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '../../../..');
const output = join(root, 'apps/desktop/.tsbuild');
await mkdir(output, { recursive: true });
const directory = await mkdtemp(join(output, 'own-input-'));
const executable = join(directory, 'OwnInputWindow.exe');
const driver = join(directory, 'driver.cjs');
const csc = join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const attended = process.argv.includes('--attended-elevated');
const runtime = attended ? process.env.LUXY_DIAGNOSTIC_ELECTRON || (await import('electron')).default : process.execPath;
const prepared = spawnSync(
  csc,
  [
    '/nologo',
    attended ? '/target:winexe' : '/target:exe',
    '/platform:x64',
    '/r:System.Windows.Forms.dll',
    '/r:System.Drawing.dll',
    '/out:' + executable,
    join(import.meta.dirname, 'OwnInputWindow.cs'),
  ],
  { windowsHide: true, stdio: 'inherit' },
);
assert.equal(prepared.status, 0);
await build({
  entryPoints: [join(import.meta.dirname, 'driver.ts')],
  outfile: driver,
  platform: 'node',
  format: 'cjs',
  bundle: true,
  external: ['electron', 'koffi'],
  alias: { '@luxy/remote-protocol': join(root, 'packages/remote-protocol/src/index.ts') },
});
const preflight = process.argv.includes('--preflight');
const negative = process.argv.includes('--expect-elevated-pause');
const guardian = spawn(
  executable,
  preflight ? [] : [attended ? '--attended-elevated' : negative ? '--expect-elevated-pause' : '--run'],
  { windowsHide: !attended, stdio: ['pipe', 'pipe', 'inherit'] },
);
const finished = new Promise((res, rej) => {
  guardian.once('error', rej);
  guardian.once('exit', res);
});
guardian.stdin.on('error', (error) => {
  if (error.code !== 'EPIPE') console.error(error.message);
});
const lines = createInterface({ input: guardian.stdout });
let driverPassed = false,
  restored = false;
for await (const line of lines) {
  if (preflight && line.startsWith('PREFLIGHT ')) {
    try {
      driverPassed =
        spawnSync(process.execPath, [driver, line.slice(10), '--preflight'], {
          windowsHide: true,
          stdio: 'inherit',
          timeout: 6000,
        }).status === 0;
    } finally {
      guardian.stdin.end('done\n');
    }
    continue;
  }
  if (!line.startsWith('READY ')) {
    console.log(line);
    if (line === 'RESTORED True') restored = true;
    continue;
  }
  const [name, window, ...geometry] = line.slice(6).split(' ');
  try {
    const mode = attended ? ['--attended-elevated'] : [];
    const child = spawnSync(
      runtime,
      [...(attended ? ['--user-data-dir=' + join(directory, 'profile')] : []),
        driver, ...mode, name, window, String(guardian.pid), ...geometry],
      {
        windowsHide: true,
        stdio: 'inherit',
        timeout: attended ? 30_000 : 6000,
        env: { ...process.env, LUXY_TEST_EXPECT_ELEVATED: negative ? '1' : '0' },
      },
    );
    driverPassed = child.status === 0;
    if (!driverPassed) {
      console.error(JSON.stringify({
        driverStatus: child.status, driverSignal: child.signal, driverError: child.error?.code,
      }));
    }
  } finally {
    guardian.stdin.end('done\n');
  }
}
assert.equal(
  await finished,
  0,
  'La ventana no recibió todas las entradas o no pudo restaurar el escritorio.',
);
assert.ok(
  driverPassed && (preflight || restored),
  'Comprueba la entrega y retorno al escritorio original.',
);
