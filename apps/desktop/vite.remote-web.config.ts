import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/renderer/remote-web'),
  publicDir: resolve(import.meta.dirname, 'remote-web'),
  build: {
    target: 'es2022',
    outDir: resolve(import.meta.dirname, 'out/remote-web'),
    emptyOutDir: true,
  },
});
