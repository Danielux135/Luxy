// un trabajo con herramientas que se para antes de terminar: por una vuelta
// cortada por longitud, o por un limite de Luxy.
//
// POR QUE EXISTE ESTE ARCHIVO: LUX-BA54 (2026-10-22) pidio una web a
// `minimax-m3.1-flash`; en la cuarta vuelta gasto los 8192 tokens razonando,
// escribio «Let me start with the HTML structure.» y se corto antes de pedir
// `write_file`. El bucle lo tomo por la respuesta final y el trabajo salio
// «completado» con cero archivos. LUX-U7UG, ese mismo dia, escribio doce
// archivos y se paro a mitad de los arreglos al llegar a 40 herramientas, y lo
// unico que decia era «[se alcanzo el limite de 40 pasos de herramienta]». Las
// dos revisiones del arreglo vieron el resto: fallar dejaba varados los
// archivos hechos, y en un worktree reanudado el diff de antes pasaba por
// trabajo de este.
//
// El proveedor es falso; git y el worktree son de verdad, porque lo que decide
// el desenlace es si ESTE trabajo cambio algo.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentConfigSchema } from '@luxy/shared';
import type {
  AgentConfig,
  ClaimedJob,
  JobOrigin,
  LoopLimitKind,
  ProviderExecution,
  ProviderId,
  ProviderRunRequest,
  ProviderRunResult,
} from '@luxy/shared';
import { runProcess } from './process.js';
import { worktreeFingerprint } from './git.js';
import { limitStopText, outputCapText, runJob, type JobOutcome } from './job-runner.js';

let base: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'luxy-corte-'));
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

async function repositorio(): Promise<string> {
  const proyecto = join(base, 'proyecto');
  mkdirSync(proyecto);
  writeFileSync(join(proyecto, 'README.md'), '# prueba\n');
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

type Parada =
  | { tipo: 'corte'; outputTokens?: number | null }
  | { tipo: 'limite'; kind: LoopLimitKind; message: string; limit: number | null }
  | { tipo: 'ninguna' };

/**
 * proveedor que se para como LUX-BA54 o LUX-U7UG. Con `escribe`, antes deja un
 * archivo en el worktree, como haria un `write_file` de una vuelta anterior.
 * `owner` es la entrada de Conexiones que declara; sin el, como la familia de
 * una conexion.
 */
function proveedor(opciones: {
  parada: Parada;
  escribe?: string;
  owner?: string;
}): ProviderExecution {
  return {
    id: 'ollama' as ProviderId,
    displayName: 'Ollama Cloud',
    toolsFromLuxy: true,
    ...(opciones.owner === undefined ? {} : { modelSettingsOwner: opciones.owner }),
    toolProtocolFor: () => 'native',
    detect: vi.fn(async () => ({ available: true, version: 'test', path: 'ollama' })),
    run: vi.fn(async (request: ProviderRunRequest): Promise<ProviderRunResult> => {
      if (opciones.escribe !== undefined) {
        writeFileSync(join(request.workingDirectory, opciones.escribe), '<!doctype html>\n');
      }
      const resultado: ProviderRunResult = {
        ok: true,
        finalText: opciones.parada.tipo === 'ninguna' ? 'Hecho.' : '',
        sessionId: null,
        exitCode: 0,
        timedOut: false,
        cancelled: false,
        errorMessage: null,
      };
      if (opciones.parada.tipo === 'corte') {
        resultado.outputCapped = {
          outputTokens:
            opciones.parada.outputTokens === undefined ? 8192 : opciones.parada.outputTokens,
          maxOutputTokens: 8192,
        };
      } else if (opciones.parada.tipo === 'limite') {
        resultado.stoppedByLimit = {
          kind: opciones.parada.kind,
          message: opciones.parada.message,
          limit: opciones.parada.limit,
        };
      }
      return resultado;
    }),
  };
}

function tarea(origin: JobOrigin, metadata: Record<string, unknown> = {}): ClaimedJob {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    shortId: 'LUX-BA54',
    origin,
    provider: 'ollama' as ProviderId,
    model: 'minimax-m3.1-flash',
    attachment: null,
    projectAlias: 'demo',
    prompt: 'Haz un ejemplo de una pagina web moderna',
    telegramChatId: null,
    telegramUserId: null,
    leaseExpiresAt: new Date(Date.now() + 120_000).toISOString(),
    metadata,
  };
}

async function montar(): Promise<{ config: AgentConfig; worktrees: string }> {
  const worktrees = join(base, 'worktrees');
  mkdirSync(worktrees, { recursive: true });
  const config = agentConfigSchema.parse({
    machineName: 'prueba',
    gatewayUrl: 'https://gateway.example',
    machineToken: 'token-de-prueba-suficientemente-largo',
    projects: {
      demo: {
        path: await repositorio(),
        type: 'other',
        testCommands: [],
        allowEdits: true,
        allowCommit: false,
        allowPush: false,
      },
    },
  });
  return { config, worktrees };
}

function ejecutaEn(
  entorno: { config: AgentConfig; worktrees: string },
  job: ClaimedJob,
  provider: ProviderExecution,
): Promise<JobOutcome> {
  return runJob(job, new AbortController().signal, {
    config: entorno.config,
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } as never,
    getProvider: () => provider,
    emit: () => undefined,
    worktreesDirectory: entorno.worktrees,
    downloadAttachment: vi.fn(async () => Buffer.alloc(0)),
    apiKeyFor: () => undefined,
  });
}

async function ejecuta(origin: JobOrigin, provider: ProviderExecution): Promise<JobOutcome> {
  return ejecutaEn(await montar(), tarea(origin), provider);
}

describe('un trabajo con herramientas cortado por longitud', () => {
  it('sin ningun archivo cambiado falla, y dice que hacer (LUX-BA54)', async () => {
    const outcome = await ejecuta(
      'studio',
      proveedor({ parada: { tipo: 'corte' }, owner: 'Ollama Cloud' }),
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain(
      'Ollama Cloud (minimax-m3.1-flash) se quedó sin sitio: gastó 8192 tokens de salida',
    );
    expect(outcome.errorMessage).toContain('No llegó a cambiar ningún archivo.');
    expect(outcome.errorMessage).toContain(
      'Sube «Máximo de tokens de este modelo» en Conexiones › Ollama Cloud › «Ajustes por modelo»',
    );
    expect(outcome.errorMessage).toContain('«Reintentar trabajo»');
    expect(outcome.hasLocalChanges).toBe(false);
    // la carpeta se conserva: «Reintentar trabajo» sigue en ella
    expect(outcome.worktreePath).not.toBeNull();
  }, 120_000);

  it('con archivos ya cambiados se conserva, con el aviso delante, y cuenta como cortado', async () => {
    const outcome = await ejecuta(
      'studio',
      proveedor({ parada: { tipo: 'corte' }, escribe: 'index.html', owner: 'Ollama Cloud' }),
    );

    expect(outcome.kind).toBe('completed');
    if (outcome.kind !== 'completed') return;
    expect(
      outcome.result.summary.startsWith('Ollama Cloud (minimax-m3.1-flash) se quedó sin sitio'),
    ).toBe(true);
    expect(outcome.result.summary).toContain('revísalo antes de aplicarlo');
    expect(outcome.result.summary).toContain('«Continuar en este worktree»');
    // lo hecho sigue ahi para aplicarlo, descartarlo o continuar
    expect(outcome.result.filesChanged).toBe(1);
    expect(outcome.result.branch).not.toBeNull();
    // la evidencia por modelo no puede contarlo como una respuesta entera
    expect(outcome.result.responseOutcome).toBe('truncated');
  }, 120_000);

  it('desde Telegram no nombra botones de Studio', async () => {
    const outcome = await ejecuta(
      'telegram',
      proveedor({ parada: { tipo: 'corte' }, owner: 'Ollama Cloud' }),
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).not.toContain('Reintentar trabajo');
    expect(outcome.errorMessage).toContain('en Studio');
    expect(outcome.errorMessage).toContain('vuelve a pedirlo');
  }, 120_000);

  it('en un worktree reanudado, el diff de antes no cuenta como trabajo de este', async () => {
    const entorno = await montar();
    // un trabajo anterior que dejo un archivo sin aplicar
    const primero = await ejecutaEn(
      entorno,
      tarea('studio'),
      proveedor({ parada: { tipo: 'ninguna' }, escribe: 'index.html', owner: 'Ollama Cloud' }),
    );
    expect(primero.kind).toBe('completed');
    if (primero.kind !== 'completed') return;

    // «Continuar en este worktree», y la primera vuelta se corta
    const segundo = await ejecutaEn(
      entorno,
      {
        ...tarea('studio', { resumeWorktreePath: primero.result.worktreePath }),
        id: '55555555-5555-4555-8555-555555555555',
        shortId: 'LUX-SIGUE',
      },
      proveedor({ parada: { tipo: 'corte' }, owner: 'Ollama Cloud' }),
    );

    expect(segundo.kind).toBe('failed');
    if (segundo.kind !== 'failed') return;
    expect(segundo.errorMessage).toContain('No llegó a cambiar ningún archivo.');
    // la carpeta trae cambios de antes: se conserva
    expect(segundo.hasLocalChanges).toBe(true);
    expect(segundo.worktreePath).toBe(primero.result.worktreePath);
  }, 120_000);

  it('en un worktree reanudado con cambios nuevos, no le atribuye los de antes', async () => {
    const entorno = await montar();
    const primero = await ejecutaEn(
      entorno,
      tarea('studio'),
      proveedor({ parada: { tipo: 'ninguna' }, escribe: 'index.html', owner: 'Ollama Cloud' }),
    );
    if (primero.kind !== 'completed') throw new Error('el primero tenia que completarse');

    const segundo = await ejecutaEn(
      entorno,
      {
        ...tarea('studio', { resumeWorktreePath: primero.result.worktreePath }),
        id: '66666666-6666-4666-8666-666666666666',
        shortId: 'LUX-SIGUE2',
      },
      proveedor({ parada: { tipo: 'corte' }, escribe: 'styles.css', owner: 'Ollama Cloud' }),
    );

    expect(segundo.kind).toBe('completed');
    if (segundo.kind !== 'completed') return;
    expect(segundo.result.summary).toContain(
      'El diff incluye lo que ya había en la carpeta antes de este trabajo',
    );
    expect(segundo.result.summary).not.toContain('es lo que llegó a hacer');
  }, 120_000);
});

// la huella con la que se decide si ESTE trabajo cambio algo
describe('worktreeFingerprint', () => {
  // la tercera revision del 22/10: la primera huella era el texto del diff, y
  // `runProcess` solo guarda sus ultimos 200.000 caracteres
  it('ve un cambio al principio de un diff de mas de 200.000 caracteres', async () => {
    const proyecto = await repositorio();
    writeFileSync(join(proyecto, 'a-estilos.css'), `.a {}\n${'x'.repeat(240_000)}\n`);
    writeFileSync(join(proyecto, 'z.txt'), 'z\n');
    const antes = await worktreeFingerprint(proyecto);

    writeFileSync(join(proyecto, 'a-estilos.css'), `.b {}\n${'x'.repeat(240_000)}\n`);
    const despues = await worktreeFingerprint(proyecto);

    expect(antes?.dirty).toBe(true);
    expect(despues?.fingerprint).not.toBe(antes?.fingerprint);
  }, 120_000);

  it('no cambia si nada cambia, aunque git marque los nuevos con intent-to-add', async () => {
    const proyecto = await repositorio();
    writeFileSync(join(proyecto, 'nuevo.txt'), 'hola\n');
    const antes = await worktreeFingerprint(proyecto);
    // lo que hace `collectDiff`, y con el una herramienta `git_diff` a mitad
    const r = await runProcess({
      executable: 'git',
      args: ['add', '-A', '--intent-to-add'],
      cwd: proyecto,
      timeoutMs: 60_000,
    });
    expect(r.exitCode).toBe(0);
    const despues = await worktreeFingerprint(proyecto);

    expect(despues?.fingerprint).toBe(antes?.fingerprint);
  }, 120_000);

  it('una carpeta limpia no tiene cambios', async () => {
    const proyecto = await repositorio();
    const huella = await worktreeFingerprint(proyecto);
    expect(huella?.dirty).toBe(false);
    expect(huella?.fingerprint).toMatch(/^[0-9a-f]{40}$/);
  }, 120_000);

  // la verificacion final del 22/10: la huella que leia las rutas de `git
  // status` las recibia pasadas por `redact()`, y esta salia tapada
  it('ve el cambio de un archivo cuyo nombre parece un secreto', async () => {
    const proyecto = await repositorio();
    mkdirSync(join(proyecto, 'docs', 'basic examples'), { recursive: true });
    const ruta = join(proyecto, 'docs', 'basic examples', 'getting-started.md');
    writeFileSync(ruta, 'uno\n');
    const antes = await worktreeFingerprint(proyecto);
    writeFileSync(ruta, 'dos\n');
    const despues = await worktreeFingerprint(proyecto);

    expect(despues?.fingerprint).not.toBe(antes?.fingerprint);
  }, 120_000);

  it('no toca el indice del worktree', async () => {
    const proyecto = await repositorio();
    writeFileSync(join(proyecto, 'nuevo.txt'), 'hola\n');
    writeFileSync(join(proyecto, 'README.md'), '# cambiado\n');
    const estado = async (): Promise<string> =>
      (
        await runProcess({
          executable: 'git',
          args: ['status', '--porcelain=v1'],
          cwd: proyecto,
          timeoutMs: 60_000,
        })
      ).stdout;
    const antes = await estado();
    await worktreeFingerprint(proyecto);

    expect(await estado()).toBe(antes);
  }, 120_000);
});

describe('un trabajo con herramientas parado por un limite de Luxy', () => {
  const pasos = {
    tipo: 'limite',
    kind: 'tool_steps',
    message: 'se alcanzo el limite de 40 pasos de herramienta',
    limit: 40,
  } as const;

  it('con cambios se conserva, y dice como seguir (LUX-U7UG)', async () => {
    const outcome = await ejecuta(
      'studio',
      proveedor({ parada: pasos, escribe: 'index.html', owner: 'Ollama Cloud' }),
    );

    expect(outcome.kind).toBe('completed');
    if (outcome.kind !== 'completed') return;
    // con palabras y su cifra, no el texto interno sin tildes
    expect(outcome.result.summary).toMatch(
      /^Ollama Cloud \(minimax-m3\.1-flash\) se paró: usó las 40 herramientas que tiene por trabajo\./,
    );
    expect(outcome.result.summary).toContain(
      'Sube «Límite de herramientas por trabajo» en Conexiones › Ollama Cloud › «Ajustes por modelo»',
    );
    expect(outcome.result.summary).toContain('«Continuar en este worktree»');
    // ya no es la linea suelta de antes
    expect(outcome.result.summary).not.toContain('[se alcanzo');
    // un limite no corta una respuesta: no se cuenta como cortada
    expect(outcome.result.responseOutcome).toBe('completed');
  }, 120_000);

  it('sin cambios falla, como el corte', async () => {
    const outcome = await ejecuta('studio', proveedor({ parada: pasos, owner: 'Ollama Cloud' }));

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain('No llegó a cambiar ningún archivo.');
  }, 120_000);

  it('a la familia de una conexion no la manda a «Ajustes por modelo»', async () => {
    const outcome = await ejecuta('studio', proveedor({ parada: pasos }));

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).not.toContain('Ajustes por modelo');
    expect(outcome.errorMessage).toContain('Divide la tarea');
  }, 120_000);
});

describe('outputCapText', () => {
  const comun = {
    modelLabel: 'Ollama Cloud (minimax-m3.1-flash)',
    maxOutputTokens: 8192,
    entry: 'Ollama Cloud',
    studio: true,
    changed: false,
    hadEarlierChanges: false,
    hasFolder: true,
  };

  it('si el servidor corto por debajo del tope, no afirma de quien fue el limite', () => {
    const texto = outputCapText({ ...comun, outputTokens: 4096 });
    expect(texto).toContain(
      'paró la respuesta en 4096 tokens de salida, por debajo del máximo de 8192',
    );
    // su cifra puede no contar el razonamiento: no se sabe
    expect(texto).toContain('No se sabe si fue el máximo de Luxy (8192) o un límite del servidor');
    expect(texto).not.toContain('Sube «Máximo');
  });

  it('sin consumo medido no afirma cuantos tokens gasto ni manda a subir el maximo', () => {
    const texto = outputCapText({ ...comun, outputTokens: null });
    expect(texto).toContain('sin decir cuántos tokens gastó');
    expect(texto).not.toMatch(/gastó [0-9]/);
    expect(texto).toContain('No se sabe si fue el máximo de Luxy (8192) o un límite del servidor');
    expect(texto).not.toContain('Sube «Máximo');
  });

  it('a la familia de una conexion no la manda a «Ajustes por modelo»', () => {
    const texto = outputCapText({ ...comun, outputTokens: 8192, entry: null });
    expect(texto).toContain('Acota la tarea');
    expect(texto).not.toContain('Ajustes por modelo');
  });

  it('sin carpeta no promete seguir en ella', () => {
    const texto = outputCapText({ ...comun, outputTokens: 8192, hasFolder: false });
    expect(texto).toContain('«Reintentar trabajo»');
    expect(texto).not.toContain('misma carpeta');
  });
});

describe('limitStopText', () => {
  const comun = {
    modelLabel: 'Ollama Cloud (minimax-m3.1-flash)',
    entry: 'Ollama Cloud',
    studio: true,
    changed: true,
    hadEarlierChanges: false,
    hasFolder: true,
    message: 'texto interno',
  };

  it('solo manda a «Límite de herramientas por trabajo» si es ese el limite', () => {
    for (const kind of ['tool_steps', 'api_calls'] as const) {
      expect(limitStopText({ ...comun, kind, limit: 40 }), kind).toContain(
        '«Límite de herramientas por trabajo»',
      );
    }
    for (const kind of ['files_read', 'bytes_read', 'files_changed', 'duration'] as const) {
      const texto = limitStopText({ ...comun, kind, limit: 60 });
      expect(texto, kind).not.toContain('Límite de herramientas');
      expect(texto, kind).toContain('Divide la tarea');
    }
  });

  it('dice cada limite con palabras y su cifra', () => {
    const de = (kind: Parameters<typeof limitStopText>[0]['kind'], limit: number) =>
      limitStopText({ ...comun, kind, limit });
    expect(de('api_calls', 50)).toContain('hizo las 50 llamadas al modelo que tiene por trabajo');
    expect(de('files_read', 200)).toContain('leyó los 200 archivos que puede leer por trabajo');
    expect(de('bytes_read', 20_000_000)).toContain('(20 MB)');
    expect(de('files_changed', 60)).toContain('cambió los 60 archivos que puede cambiar');
    expect(de('duration', 3_600_000)).toContain('duración máxima del trabajo (60 minutos)');
    // sin cifra, el texto del bucle
    expect(limitStopText({ ...comun, kind: 'tool_steps', limit: null })).toContain(
      'se paró: texto interno.',
    );
  });

  it('con el cupo diario agotado no manda a dividir la tarea', () => {
    const texto = limitStopText({ ...comun, kind: 'daily_calls', limit: null });
    expect(texto).toContain('se acabó el tope diario de llamadas de este proveedor');
    expect(texto).toContain('Cuando vuelva a haber cupo, sigue con «Continuar en este worktree».');
  });

  it('desde Telegram no nombra botones de Studio', () => {
    const texto = limitStopText({
      ...comun,
      studio: false,
      kind: 'tool_steps',
      limit: 40,
    });
    expect(texto).not.toContain('Continuar en este worktree');
    expect(texto).toContain(', en Studio, y vuelve a pedirlo.');
  });
});
