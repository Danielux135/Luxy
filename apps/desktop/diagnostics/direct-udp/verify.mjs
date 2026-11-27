// Ejecutar en Windows desde el repositorio: node apps/desktop/diagnostics/direct-udp/verify.mjs
// --stun-local descubre el puerto traducido. --bilateral-local prueba los dos NAT sin STUN de descubrimiento.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import console from 'node:console';
import electron from 'electron';
import { build } from 'vite';

if (process.platform !== 'win32')
  throw new Error('Esta comprobación corresponde al anfitrión Windows.');
const root = await realpath(tmpdir());
const profile = await mkdtemp(join(root, 'luxy-owned-direct-'));
const entry = fileURLToPath(new URL('./experiment.mjs', import.meta.url));
async function removeOwnProfile() {
  const actual = await realpath(profile);
  if (actual !== profile || dirname(actual) !== root)
    throw new Error('El perfil temporal cambió de ubicación.');
  await rm(actual, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
try {
  const args = process.argv.slice(2);
  const motion = args[0] === '--motion-local';
  if (
    args.length &&
    (motion
      ? args.slice(1).some((flag) => !['--r4', '--wgc', '--require-1080p60', '--visible', '--prefer-h264'].includes(flag)) ||
        ((args.includes('--visible') || args.includes('--prefer-h264')) && (args.includes('--r4') || !args.includes('--wgc'))) ||
        new Set(args).size !== args.length
      : args.length !== 1 || !['--stun-local', '--bilateral-local'].includes(args[0]))
  ) {
    throw Error('Opciones: --stun-local, --bilateral-local o --motion-local [--r4] [--wgc] [--visible] [--prefer-h264] [--require-1080p60].');
  }
  if (motion) {
    const { buildMotion } = await import('./motion-local.mjs');
    await buildMotion(profile, args);
  }
  // Compila la misma fuente que Luxy, incluidas sus importaciones TypeScript.
  await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    build: {
      ssr: true,
      outDir: profile,
      emptyOutDir: false,
      rollupOptions: {
        input: {
          'direct-candidate': fileURLToPath(
            new URL('../../src/shared/direct-candidate.ts', import.meta.url),
          ),
          'remote-udp': fileURLToPath(new URL('../../src/shared/remote-udp.ts', import.meta.url)),
        },
        output: { format: 'es', entryFileNames: '[name].mjs' },
      },
    },
  });
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const launch = motion && args.includes('--wgc') ? join(profile, 'app') : entry;
  const result = spawnSync(electron, [launch, profile, ...args], {
    env,
    windowsHide: true,
    timeout: motion ? 65_000 : 40_000,
  });
  const report = JSON.parse(await readFile(join(profile, 'result.json'), 'utf8'));
  console.log(JSON.stringify(report, null, 2));
  assert.equal(
    result.status,
    0,
    'Falló el ensayo de conexión directa. Consulta la etapa del informe.',
  );
  assert.equal(report.ok, true);
  if (args.includes('--require-1080p60'))
    assert.equal(report.meets1080p60, true, 'Se exigen 60 imágenes distintas presentadas por segundo a 1920×1080.');
} finally {
  await removeOwnProfile();
}
