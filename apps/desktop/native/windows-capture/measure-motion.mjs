// Windows x64. Captures only a self-owned animated HWND in a test-only binary.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import console from 'node:console';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';
import ts from 'typescript';

function sequence(frame) {
  const { width, height, rgba } = frame;
  assert.equal(width, 1920);
  assert.equal(height, 1080);
  let value = 0;
  for (let bit = 0; bit < 8; bit++) {
    const x = Math.floor(((bit + 0.5) * width) / 8);
    const sample = (y) => rgba[(y * width + x) * 4];
    const normal = sample(Math.floor(height / 8)) > 128;
    const inverse = sample(Math.floor((3 * height) / 8)) > 128;
    if (normal === inverse) return null;
    if (normal) value += 1 << bit;
  }
  return value;
}

async function measure(reader) {
  const warmup = performance.now() + 1000;
  let last = -1;
  let frames = 0;
  let start;
  const durations = [];
  const gaps = [];
  let previous;
  do {
    const before = performance.now();
    const frame = await reader.read();
    const after = performance.now();
    assert.ok(frame, 'el capturador terminó sin devolver un fotograma');
    if (frame !== 'unchanged') {
      const value = sequence(frame);
      if (value === null && after < warmup) continue; // DWM can initially deliver a blank surface.
      assert.notEqual(value, null, 'el contador y su complemento deben pertenecer al patrón');
      if (after >= warmup) {
        start ??= before;
        durations.push(after - before);
        if (value !== last) {
          frames++;
          if (previous !== undefined) gaps.push(after - previous);
          previous = after;
        }
      }
      last = value;
    } else {
      await delay(2);
    }
    if (after - warmup > 10000) break;
  } while (start === undefined || performance.now() - start < 5000);
  assert.ok(frames > 1, 'la ventana sintética debe entregar secuencias distintas');
  const quantile = (samples, fraction) =>
    samples.sort((a, b) => a - b)[Math.floor((samples.length - 1) * fraction)];
  const elapsed = performance.now() - start;
  return {
    width: 1920,
    height: 1080,
    distinctFrames: frames,
    measuredMs: Math.round(elapsed),
    distinctFps: Number(((frames * 1000) / elapsed).toFixed(2)),
    readMedianMs: Number(quantile(durations, 0.5).toFixed(1)),
    readP95Ms: Number(quantile(durations, 0.95).toFixed(1)),
    arrivalGapP95Ms: Number(quantile(gaps, 0.95).toFixed(1)),
  };
}

assert.equal(process.platform, 'win32');
const directory = await mkdtemp(join(tmpdir(), 'luxy-wgc-motion-'));
const binary = join(directory, 'own-window.exe');
try {
  const build = fileURLToPath(new URL('./build.ps1', import.meta.url));
  const compile = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'RemoteSigned',
      '-File',
      build,
      '-OutputPath',
      binary,
      '-SelfTest',
    ],
    { windowsHide: true, stdio: 'inherit', timeout: 30000 },
  );
  assert.equal(compile.status, 0, 'compilación');
  const tsPath = new URL('../../src/main/remote-host/native-frame-reader.ts', import.meta.url);
  const javascript = ts.transpileModule(await readFile(tsPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const { NativeFrameReader } = await import(
    'data:text/javascript;base64,' + Buffer.from(javascript).toString('base64')
  );
  const child = spawn(binary, ['--wire-motion-test'], {
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const closed = new Promise((resolve, reject) => {
    child.once('close', resolve);
    child.once('error', reject);
  });
  const reader = new NativeFrameReader(child);
  try {
    console.log(JSON.stringify(await measure(reader)));
  } finally {
    reader.close();
    await closed;
  }
} finally {
  await rm(binary, { force: true });
  await rmdir(directory);
}
