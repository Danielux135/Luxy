import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runProcess } from './process.js';

let temporal: string;

beforeEach(() => {
  temporal = mkdtempSync(join(tmpdir(), 'luxy-process-'));
});

afterEach(() => {
  try {
    rmSync(temporal, { recursive: true, force: true });
  } catch {
    /* en windows a veces queda un handle abierto */
  }
});

/** un CLI de mentira que pide un codigo, como `claude auth login` sin consola */
function writeCodeAsker(): string {
  const script = join(temporal, 'pide-codigo.mjs');
  writeFileSync(
    script,
    [
      "process.stdout.write('Paste code here if prompted > ');",
      "process.stdin.setEncoding('utf8');",
      "let leido = '';",
      "process.stdin.on('data', (trozo) => {",
      '  leido += trozo;',
      "  if (leido.includes('\\n')) {",
      "    process.stdout.write('recibido:' + leido.trim());",
      '    process.exit(0);',
      '  }',
      '});',
    ].join('\n'),
  );
  return script;
}

describe('runProcess con la entrada abierta', () => {
  it('deja escribir mientras el proceso vive y el proceso lo lee', async () => {
    const script = writeCodeAsker();
    let write: ((text: string) => boolean) | null = null;
    let output = '';
    const result = await runProcess({
      executable: process.execPath,
      args: [script],
      cwd: temporal,
      timeoutMs: 30_000,
      onStdinReady: (writer) => {
        write = writer;
      },
      onStdout: (chunk) => {
        output += chunk;
        // se contesta al ver la pregunta, como hara Studio con el codigo
        if (output.includes('Paste code') && write !== null) {
          const writer: (text: string) => boolean = write;
          writer('abcd#1234\n');
          write = null;
        }
      },
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('recibido:abcd#1234');
  }, 60_000);

  it('escribir cuando el proceso ya acabo devuelve false y no lanza', async () => {
    let write: ((text: string) => boolean) | null = null;
    const result = await runProcess({
      executable: process.execPath,
      args: ['--version'],
      cwd: temporal,
      timeoutMs: 30_000,
      onStdinReady: (writer) => {
        write = writer;
      },
    });
    expect(result.exitCode).toBe(0);
    const writer = write as ((text: string) => boolean) | null;
    expect(writer).not.toBeNull();
    expect(writer?.('tarde\n')).toBe(false);
  }, 60_000);

  it('sin onStdinReady la entrada se cierra y el proceso no se queda esperando', async () => {
    const script = writeCodeAsker();
    const result = await runProcess({
      executable: process.execPath,
      args: [script],
      cwd: temporal,
      timeoutMs: 10_000,
    });
    // con la entrada cerrada no llega nada: sale solo, sin agotar el tiempo
    expect(result.timedOut).toBe(false);
    expect(result.stdout).not.toContain('recibido:');
  }, 60_000);
});
