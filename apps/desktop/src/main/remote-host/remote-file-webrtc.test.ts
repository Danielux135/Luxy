// Dos peers Chromium en un perfil temporal. Solo viajan los dos archivos sintéticos.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';

it.skipIf(process.platform !== 'win32')(
  'transfiere en ambos sentidos por un RTCDataChannel real a través de ambos preloads aislados',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'luxy-file-webrtc-'));
    const here = resolve('apps/desktop/src/main/remote-host/file-fixtures');
    try {
      const bundle = (entry: string, name: string, platform: 'node' | 'browser') =>
        build({
          entryPoints: [join(here, entry)],
          outfile: join(root, name),
          bundle: true,
          platform,
          format: platform === 'node' ? 'cjs' : 'iife',
          external: ['electron'],
          logLevel: 'silent',
        });
      await Promise.all([
        bundle('main.ts', 'main.cjs', 'node'),
        bundle('../../../renderer/remote-web/file-webrtc-fixture.ts', 'page.js', 'browser'),
        build({
          stdin: {
            contents: "import './viewer.ts'; import './capture.ts';",
            resolveDir: resolve('apps/desktop/src/preload'),
          },
          outfile: join(root, 'preload.cjs'),
          external: ['electron'],
          platform: 'node',
          format: 'cjs',
          bundle: true,
        }),
      ]);
      const exe = createRequire(import.meta.url)('electron') as string;
      const env: NodeJS.ProcessEnv = { ...process.env, LUXY_FILE_FIXTURE: root };
      delete env['ELECTRON_RUN_AS_NODE'];
      const boundary = env['LUXY_FILE_BOUNDARY'] === '1';
      const result = await new Promise<{ code: number | null; output: string }>((done, reject) => {
        const child = spawn(exe, [join(root, 'main.cjs')], {
          env,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let output = '';
        child.stdout.on('data', (bytes) => {
          output = (output + String(bytes)).slice(-4000);
        });
        child.stderr.on('data', (bytes) => {
          output = (output + String(bytes)).slice(-4000);
        });
        const timeout = setTimeout(() => child.kill(), boundary ? 150_000 : 35_000);
        child.on('error', reject);
        child.on('close', (code) => {
          clearTimeout(timeout);
          done({ code, output });
        });
      });
      expect(result.code, result.output).toBe(0);
      expect(result.output).toContain('archivos verificados por ambos extremos');
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
    }
  },
  process.env['LUXY_FILE_BOUNDARY'] === '1' ? 180_000 : 50_000,
);
