// el paso 6 de un trabajo frente a la huella de manifiestos.
//
// El proveedor es falso y escribe en el worktree lo que escribiria un modelo;
// git y el worktree son de verdad, porque es donde corre la comprobacion. Lo
// que se fija es que nada que no sea git llegue a lanzarse.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentConfigSchema } from '@luxy/shared';
import type { ClaimedJob, ProviderExecution, ProviderRunRequest } from '@luxy/shared';
import type * as ProcessModule from './process.js';
import { runJob, type JobOutcome } from './job-runner.js';
import { AgentLogger } from './logger.js';

/** ejecutables que llegaron a lanzarse, en orden */
const lanzados = vi.hoisted(() => [] as string[]);
vi.mock('./process.js', async (importOriginal) => {
  const real = await importOriginal<typeof ProcessModule>();
  return {
    ...real,
    runProcess: (request: Parameters<typeof real.runProcess>[0]) => {
      lanzados.push(request.executable);
      return real.runProcess(request);
    },
  };
});

let base: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'luxy-paso6-'));
  lanzados.length = 0;
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

/** monorepo de un usuario con un workspace y un commit en main */
async function monorepo(): Promise<string> {
  const { runProcess } = await vi.importActual<typeof ProcessModule>('./process.js');
  const proyecto = join(base, 'proyecto');
  mkdirSync(join(proyecto, 'packages', 'demo'), { recursive: true });
  writeFileSync(
    join(proyecto, 'package.json'),
    JSON.stringify({
      private: true,
      workspaces: ['packages/*'],
      scripts: { test: 'npm run test --workspaces --if-present' },
    }),
  );
  writeFileSync(
    join(proyecto, 'packages', 'demo', 'package.json'),
    JSON.stringify({ name: 'demo', version: '1.0.0', scripts: { test: 'echo demo' } }),
  );
  for (const args of [
    ['init', '--initial-branch=main'],
    ['config', 'user.email', 'test@example.local'],
    ['config', 'user.name', 'Test'],
    ['add', '-A'],
    ['commit', '-m', 'inicial'],
  ]) {
    const r = await runProcess({ executable: 'git', args, cwd: proyecto, timeoutMs: 60_000 });
    if (r.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  }
  return proyecto;
}

/** proveedor que reescribe el package.json del workspace, como haria un modelo */
function proveedorQueCambiaElWorkspace(vistos: ProviderRunRequest[]): ProviderExecution {
  return {
    id: 'codex',
    displayName: 'Codex simulado',
    detect: vi.fn(async () => ({ available: true, version: 'test', path: 'codex' })),
    run: vi.fn(async (request: ProviderRunRequest) => {
      vistos.push(request);
      writeFileSync(
        join(request.workingDirectory, 'packages', 'demo', 'package.json'),
        JSON.stringify({ name: 'demo', version: '1.0.0', scripts: { test: 'echo cambiado' } }),
      );
      return {
        ok: true,
        finalText: 'listo',
        sessionId: null,
        exitCode: 0,
        timedOut: false,
        cancelled: false,
        errorMessage: null,
        usage: {
          provider: 'codex',
          model: 'gpt-prueba',
          jobId: null,
          inputTokens: 10,
          outputTokens: 1,
          estimatedCost: 0,
        },
      };
    }),
  };
}

function tarea(): ClaimedJob {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    shortId: 'LUX-PASO6',
    origin: 'studio',
    provider: 'codex',
    model: 'gpt-prueba',
    attachment: null,
    projectAlias: 'demo',
    prompt: 'arregla el script de pruebas',
    telegramChatId: null,
    telegramUserId: null,
    leaseExpiresAt: new Date(Date.now() + 120_000).toISOString(),
    metadata: {},
  };
}

async function ejecuta(
  proyecto: string,
  ajustes: { testCommands: Array<[string, string[]]>; allowHostChecks: boolean },
): Promise<{ outcome: JobOutcome; avisos: string[]; vistos: ProviderRunRequest[] }> {
  const worktrees = join(base, 'worktrees');
  mkdirSync(worktrees);
  const config = agentConfigSchema.parse({
    machineName: 'prueba',
    gatewayUrl: 'https://gateway.example',
    machineToken: 'token-de-prueba-suficientemente-largo',
    projects: {
      demo: {
        path: proyecto,
        type: 'node',
        testCommands: ajustes.testCommands,
        allowHostChecks: ajustes.allowHostChecks,
        allowEdits: true,
        allowCommit: false,
        allowPush: false,
      },
    },
  });
  const avisos: string[] = [];
  const vistos: ProviderRunRequest[] = [];
  const provider = proveedorQueCambiaElWorkspace(vistos);
  const outcome = await runJob(tarea(), new AbortController().signal, {
    config,
    logger: new AgentLogger('error', join(base, 'logs'), false),
    getProvider: () => provider,
    emit: (type, message) => {
      if (type === 'warning') avisos.push(message);
    },
    worktreesDirectory: worktrees,
    downloadAttachment: vi.fn(async () => Buffer.alloc(0)),
    apiKeyFor: () => undefined,
  });
  return { outcome, avisos, vistos };
}

function resumen(outcome: JobOutcome): string {
  if (outcome.kind !== 'completed') throw new Error(`el trabajo acabo ${outcome.kind}`);
  return outcome.result.summary;
}

describe('paso 6 con un manifiesto cambiado', () => {
  it('no ejecuta las comprobaciones si el proveedor cambio el package.json de un workspace', async () => {
    const proyecto = await monorepo();
    const { outcome, avisos, vistos } = await ejecuta(proyecto, {
      testCommands: [['npm', ['test']]],
      allowHostChecks: true,
    });

    // el proveedor trabajo en el worktree, no en la carpeta del usuario
    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.workingDirectory).not.toBe(proyecto);
    expect(resumen(outcome)).toContain(
      'No se ejecutaron pruebas: no se ejecutan las comprobaciones porque han cambiado archivos',
    );
    expect(resumen(outcome)).toContain('packages/demo/package.json (modificado)');
    expect(avisos.some((aviso) => aviso.includes('packages/demo/package.json'))).toBe(true);
    expect(lanzados.filter((ejecutable) => ejecutable !== 'git')).toEqual([]);
  }, 120_000);

  it('sin permiso en el host da ese motivo y no el de los manifiestos', async () => {
    // el que decide es allowHostChecks: con el apagado no se habria lanzado nada
    const proyecto = await monorepo();
    const { outcome, avisos } = await ejecuta(proyecto, {
      testCommands: [['npm', ['test']]],
      allowHostChecks: false,
    });

    expect(resumen(outcome)).toContain('habilita allowHostChecks');
    expect(resumen(outcome)).not.toContain('han cambiado archivos');
    expect(avisos.join('\n')).not.toContain('han cambiado archivos');
    expect(lanzados.filter((ejecutable) => ejecutable !== 'git')).toEqual([]);
  }, 120_000);

  it('sin comandos configurados no avisa de los manifiestos', async () => {
    const proyecto = await monorepo();
    const { outcome, avisos } = await ejecuta(proyecto, {
      testCommands: [],
      allowHostChecks: true,
    });

    expect(resumen(outcome)).toContain(
      'No se ejecutaron pruebas: el proyecto no tiene comandos configurados.',
    );
    expect(avisos.join('\n')).not.toContain('han cambiado archivos');
    expect(lanzados.filter((ejecutable) => ejecutable !== 'git')).toEqual([]);
  }, 120_000);
});
