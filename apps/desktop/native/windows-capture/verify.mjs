// Windows-only, explicit smoke test. WGC is bound to our own coloured HWND.
// Production never accepts test window handles or diagnostic command-line modes.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import ts from 'typescript';

if (process.platform !== 'win32') throw new Error('Prueba disponible en Windows x64.');
const directory = await mkdtemp(join(tmpdir(), 'luxy-wgc-smoke-'));
const build = fileURLToPath(new URL('./build.ps1', import.meta.url));
const readerPath = fileURLToPath(new URL('../../src/main/remote-host/native-frame-reader.ts', import.meta.url));
const compile = (name, selfTest) => {
  const binary = join(directory, name + '.exe');
  const args = ['-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', build, '-OutputPath', binary];
  if (selfTest) args.push('-SelfTest');
  const job = spawnSync('powershell.exe', args, { windowsHide: true, stdio: 'inherit', timeout: 30000 });
  assert.equal(job.status, 0, 'compilacion');
  return binary;
};
const launch = (binary, args) => spawn(binary, args, {
  shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
});
const exited = child => new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('close', (code, signal) => resolve({ code, signal }));
});

try {
  const prod = compile('producer', false);
  const test = compile('synthetic', true);
  const border = spawnSync(test, ['--test-border-consent'], { windowsHide: true, timeout: 5000 });
  assert.equal(border.status, 0, 'solo inicia una captura sin borde con el permiso concedido por Windows');
  // All ordinary CLI cases below end before a frame request can reach WGC.
  for (const [args, input, expected] of [
    [['--monitor', '0', '0', '1', '1'], Buffer.alloc(0), 0],
    [['--monitor-standard', '0', '0', '1', '1'], Buffer.alloc(0), 0],
    [['--monitor-standard', '0', '0', '1', '1'], Buffer.from([127]), 2],
    [['--monitor', '0', '0', '1', '1'], Buffer.from([127]), 2],
    [['--wire-self-test'], Buffer.alloc(0), 2],
    [['--wire-motion-test'], Buffer.alloc(0), 2],
    [['--test-stalled-copy'], Buffer.alloc(0), 2],
  ]) {
    const p = spawnSync(prod, args, { input, windowsHide: true, timeout: 5000 });
    assert.equal(p.status, expected);
    assert.equal(p.stdout.length, 0);
    assert.equal(p.stderr.length, 0);
  }
  const stalled = spawnSync(test, ['--test-stalled-copy'], { windowsHide: true, timeout: 6000 });
  assert.equal(stalled.status, 0, 'una copia GPU pendiente debe volver a comprobar la autorización');
  const ownWindow = spawnSync(test, ['--self-test'], { windowsHide: true, timeout: 10000, stdio: 'inherit' });
  assert.equal(ownWindow.status, 0);
  const js = ts.transpileModule(await readFile(readerPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const { NativeFrameReader } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  const child = launch(test, ['--wire-self-test']);
  const result = exited(child);
  const reader = new NativeFrameReader(child);
  let timedOut = false;
  const watchdog = setTimeout(() => { timedOut = true; child.kill(); }, 15000);
  try {
    let unchanged = false;
    for (let i = 0; i < 30; i++) {
      const frame = await reader.read();
      assert.ok(frame, 'falta fotograma del HWND sintetico');
      if (frame === 'unchanged') {
        assert.ok(i > 0, 'sin imagen inicial');
        unchanged = true;
        break;
      }
      const { width, height, rgba } = frame;
      assert.ok(width >= 160 && width <= 180 && height >= 96 && height <= 116);
      assert.equal(rgba.length, width * height * 4);
      const check = (x, expected) => {
        const start = (48 * width + x) * 4;
        for (let k = 0; k < 4; k++) assert.ok(Math.abs(rgba[start + k] - expected[k]) <= 5, 'color');
      };
      check(40, [203, 41, 70, 255]); check(120, [29, 77, 191, 255]);
      for (let p = 0; p < rgba.length; p += 4) {
        assert.ok(!(rgba[p] < 15 && rgba[p + 1] > 245 && rgba[p + 2] < 15), 'ventana verde ajena al destino');
      }
    }
    assert.ok(unchanged, 'la ventana estática no reenvía píxeles');
    child.stdin.end();
    // NativeFrameReader closes stdio when it sees EOF; on Windows its kill may
    // win the race with delivery of the process exit notification.
    await result;
    assert.equal(timedOut, false, 'el hijo debe cerrar al recibir EOF');
    console.log('RGBA propio, sin el senuelo; ventana inmovil sin pixeles repetidos; EOF.');
  } finally { clearTimeout(watchdog); reader.close(); }
  const idleChild = launch(test, ['--wire-self-test']);
  const idleResult = exited(idleChild);
  const idleReader = new NativeFrameReader(idleChild);
  const deadline = setTimeout(() => idleChild.kill(), 8500);
  try {
    const frame = await idleReader.read();
    assert.ok(frame && frame !== 'unchanged', 'primer fotograma antes de quedar inactivo');
    const { code } = await idleResult;
    assert.equal(code, 5, 'el productor libera la captura si el lector se queda inactivo');
    console.log('Fuente liberada sin nueva peticion y con stdin todavia abierto.');
  } finally { clearTimeout(deadline); idleReader.close(); }
} finally {
  await rm(join(directory, 'synthetic.exe'), { force: true });
  await rm(join(directory, 'producer.exe'), { force: true });
  await rmdir(directory);
}
