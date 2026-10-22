// un trabajo con una API cuyo modelo no tiene herramientas en Luxy.
//
// POR QUE EXISTE ESTE ARCHIVO: LUX-M9ER (2026-10-21) pidio desde Studio una
// pagina web a `minimax-m3.1-flash` por Ollama Cloud. Ese modelo no esta en el
// catalogo con contrato agentic, asi que `HttpApiProvider` hizo una consulta de
// texto sin `tools`, el modelo contesto con el plan de lo que iba a hacer y el
// trabajo salio «completado» con cero archivos. El registro lo confirma: una
// llamada, dos mensajes, `finishReason: stop` y 1224 caracteres de prompt, que
// es exactamente lo que mide el camino de consulta.
//
// El proveedor es falso; git y el worktree son de verdad, porque lo que se fija
// es que Studio corte ANTES de preparar nada.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentConfigSchema } from '@luxy/shared';
import type {
  ClaimedJob,
  JobOrigin,
  ProviderExecution,
  ProviderId,
  ProviderRunRequest,
  ToolProtocol,
} from '@luxy/shared';
import { runProcess } from './process.js';
import { buildProviderPrompt, runJob, type JobOutcome } from './job-runner.js';

const CIERRE_CON_HERRAMIENTAS = 'Continua usando las herramientas';

let base: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'luxy-sin-herramientas-'));
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

/** carpeta con un commit en main, como la de un proyecto ya preparado */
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

/** proveedor que contesta texto y apunta lo que le llego */
function proveedor(
  id: string,
  vistos: ProviderRunRequest[],
  opciones: {
    toolsFromLuxy?: boolean;
    finalText?: string;
    /** lo que el transporte tiene marcado en `modelTools`, por modelo (`D-113`) */
    marcados?: Readonly<Record<string, ToolProtocol>>;
    /**
     * una entrada de `providers.http`: lo no marcado contesta `null` y no
     * hereda la ficha de fabrica. Sin esto, como una familia de una conexion
     */
    entradaHttp?: boolean;
    /**
     * la entrada de Conexiones que declara como suya (`modelSettingsOwner`):
     * los avisos solo nombran «Ajustes por modelo» si el transporte la declara
     */
    owner?: string;
  } = {},
): ProviderExecution {
  const marcados = opciones.marcados;
  const sinMarca = opciones.entradaHttp === true ? null : undefined;
  return {
    id: id as ProviderId,
    displayName: `${id} simulado`,
    ...(opciones.toolsFromLuxy === undefined ? {} : { toolsFromLuxy: opciones.toolsFromLuxy }),
    ...(opciones.owner === undefined ? {} : { modelSettingsOwner: opciones.owner }),
    ...(marcados === undefined && opciones.entradaHttp !== true
      ? {}
      : {
          toolProtocolFor: (model: string | undefined) =>
            (model === undefined ? undefined : marcados?.[model]) ?? sinMarca,
        }),
    detect: vi.fn(async () => ({ available: true, version: 'test', path: id })),
    run: vi.fn(async (request: ProviderRunRequest) => {
      vistos.push(request);
      return {
        ok: true,
        finalText: opciones.finalText ?? 'Voy a revisar el worktree y construir la pagina.',
        sessionId: null,
        exitCode: 0,
        timedOut: false,
        cancelled: false,
        errorMessage: null,
      };
    }),
  };
}

function tarea(origin: JobOrigin, providerId: string, model: string | null): ClaimedJob {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    shortId: 'LUX-M9ER',
    origin,
    provider: providerId as ProviderId,
    model,
    attachment: null,
    projectAlias: 'demo',
    prompt: 'Haz un ejemplo de una pagina web moderna en un solo archivo .html',
    telegramChatId: null,
    telegramUserId: null,
    leaseExpiresAt: new Date(Date.now() + 120_000).toISOString(),
    metadata: {},
  };
}

const OLLAMA = {
  id: 'ollama',
  displayName: 'Ollama Cloud',
  baseUrl: 'https://ollama.com/v1',
  model: 'minimax-m3.1-flash',
  apiKeyEnv: 'OLLAMA_API_KEY',
  enabled: true,
};

async function ejecuta(
  proyecto: string,
  job: ClaimedJob,
  provider: ProviderExecution,
  http: Record<string, unknown>[] = [OLLAMA],
): Promise<{ outcome: JobOutcome; avisos: string[]; worktrees: string }> {
  const worktrees = join(base, 'worktrees');
  mkdirSync(worktrees);
  // la configuracion de Daniel: la conexion de fabrica y Ollama Cloud como
  // proveedor HTTP aparte, que es justo el que no esta en el catalogo
  const config = agentConfigSchema.parse({
    machineName: 'prueba',
    gatewayUrl: 'https://gateway.example',
    machineToken: 'token-de-prueba-suficientemente-largo',
    projects: {
      demo: {
        path: proyecto,
        type: 'other',
        testCommands: [],
        allowEdits: true,
        allowCommit: true,
        allowPush: false,
      },
    },
    connections: [
      {
        id: 'hcnsec',
        displayName: 'API China',
        baseUrl: 'https://api.hcnsec.cn/v1',
        protocol: 'openai',
      },
    ],
    providers: { http },
  });
  const avisos: string[] = [];
  const outcome = await runJob(job, new AbortController().signal, {
    config,
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } as never,
    getProvider: () => provider,
    emit: (type, message) => {
      if (type === 'warning') avisos.push(message);
    },
    worktreesDirectory: worktrees,
    downloadAttachment: vi.fn(async () => Buffer.alloc(0)),
    apiKeyFor: () => undefined,
  });
  return { outcome, avisos, worktrees };
}

describe('trabajo con una API sin herramientas', () => {
  it('desde Studio falla antes de llamar, sin inicializar git ni crear el worktree', async () => {
    // carpeta SIN git: si el corte llegara tarde, el paso 3 la inicializaria
    const proyecto = join(base, 'sin-git');
    mkdirSync(proyecto);
    const vistos: ProviderRunRequest[] = [];
    const { outcome, worktrees } = await ejecuta(
      proyecto,
      tarea('studio', 'ollama', 'minimax-m3.1-flash'),
      proveedor('ollama', vistos, { toolsFromLuxy: true }),
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain('minimax-m3.1-flash no tiene herramientas en Luxy');
    expect(outcome.errorMessage).toContain('No se ha llamado al modelo');
    expect(outcome.worktreePath).toBeNull();
    expect(vistos).toHaveLength(0);
    expect(existsSync(join(proyecto, '.git'))).toBe(false);
    expect(readdirSync(worktrees)).toEqual([]);
  }, 120_000);

  it('desde Telegram consulta, avisa y no le pide herramientas que no tiene', async () => {
    const proyecto = await repositorio();
    const vistos: ProviderRunRequest[] = [];
    const { outcome, avisos } = await ejecuta(
      proyecto,
      tarea('telegram', 'ollama', 'minimax-m3.1-flash'),
      proveedor('ollama', vistos, { toolsFromLuxy: true }),
    );

    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.agentic).toBeUndefined();
    expect(vistos[0]?.prompt).toContain('En este trabajo no tienes herramientas');
    expect(vistos[0]?.prompt).not.toContain(CIERRE_CON_HERRAMIENTAS);
    expect(avisos.join('\n')).toContain('minimax-m3.1-flash no tiene herramientas en Luxy');
    expect(outcome.kind).toBe('completed');
    if (outcome.kind !== 'completed') return;
    expect(outcome.result.summary).toContain(
      'Sin herramientas: este modelo no ha leido ni cambiado ningun archivo.',
    );
  }, 120_000);

  it('un modelo con contrato agentic sigue recibiendo sus herramientas desde Studio', async () => {
    const proyecto = await repositorio();
    const vistos: ProviderRunRequest[] = [];
    const { outcome, avisos } = await ejecuta(
      proyecto,
      tarea('studio', 'deepseek', 'DeepSeek-V4-Pro'),
      proveedor('deepseek', vistos, { toolsFromLuxy: true }),
    );

    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.agentic?.allowedTools.length).toBeGreaterThan(0);
    expect(vistos[0]?.prompt).toContain(CIERRE_CON_HERRAMIENTAS);
    expect(avisos.join('\n')).not.toContain('no tiene herramientas');
    expect(outcome.kind).toBe('completed');
  }, 120_000);

  it('un CLI con herramientas propias no pasa por el corte aunque su modelo no este en el catalogo', async () => {
    const proyecto = await repositorio();
    const vistos: ProviderRunRequest[] = [];
    const { outcome } = await ejecuta(
      proyecto,
      tarea('studio', 'codex', 'gpt-prueba'),
      proveedor('codex', vistos),
    );

    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.prompt).toContain(CIERRE_CON_HERRAMIENTAS);
    expect(outcome.kind).toBe('completed');
  }, 120_000);

  it('con el choque de nombres no culpa al modelo: pide escribirlo en «Modelo exacto»', async () => {
    // una entrada HTTP llamada como una familia que tambien sirve la conexion:
    // `resolveJobModel` no puede saber cual de los dos se ejecutara
    const proyecto = join(base, 'sin-git');
    mkdirSync(proyecto);
    const vistos: ProviderRunRequest[] = [];
    const deepseek = {
      id: 'deepseek',
      displayName: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      enabled: true,
    };
    const { outcome } = await ejecuta(
      proyecto,
      tarea('studio', 'deepseek', null),
      proveedor('deepseek', vistos, { toolsFromLuxy: true }),
      [deepseek],
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain('Luxy no sabe que modelo usara deepseek simulado');
    expect(outcome.errorMessage).toContain('«Modelo exacto»');
    expect(outcome.errorMessage).not.toContain('no tiene herramientas en Luxy');
    expect(vistos).toHaveLength(0);
  }, 120_000);

  it('desde Telegram la nota va delante, para que no la corte el tope del resumen', async () => {
    // sin herramientas el modelo escribe la pagina entera en la respuesta
    const proyecto = await repositorio();
    const vistos: ProviderRunRequest[] = [];
    const { outcome } = await ejecuta(
      proyecto,
      tarea('telegram', 'ollama', 'minimax-m3.1-flash'),
      proveedor('ollama', vistos, { toolsFromLuxy: true, finalText: 'x'.repeat(6000) }),
    );

    expect(outcome.kind).toBe('completed');
    if (outcome.kind !== 'completed') return;
    expect(outcome.result.summary.startsWith('Sin herramientas:')).toBe(true);
  }, 120_000);

  // `D-113`: el corte pregunta al MISMO proveedor que `buildAgenticContext`
  it('un modelo marcado en «Ajustes por modelo» no se corta y recibe sus herramientas', async () => {
    const proyecto = await repositorio();
    const vistos: ProviderRunRequest[] = [];
    const { outcome, avisos } = await ejecuta(
      proyecto,
      tarea('studio', 'ollama', 'minimax-m3.1-flash'),
      proveedor('ollama', vistos, {
        toolsFromLuxy: true,
        marcados: { 'minimax-m3.1-flash': 'native' },
      }),
    );

    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.agentic?.useNativeTools).toBe(true);
    expect(vistos[0]?.prompt).toContain(CIERRE_CON_HERRAMIENTAS);
    expect(avisos.join('\n')).not.toContain('no tiene herramientas');
    expect(outcome.kind).toBe('completed');
  }, 120_000);

  it('sin marca, el error de Studio dice donde activarlas en una entrada de Conexiones', async () => {
    const proyecto = join(base, 'sin-git');
    mkdirSync(proyecto);
    const vistos: ProviderRunRequest[] = [];
    // la marca es de OTRO modelo del mismo proveedor: este sigue sin ellas
    const { outcome } = await ejecuta(
      proyecto,
      tarea('studio', 'ollama', 'minimax-m3.1-flash'),
      proveedor('ollama', vistos, {
        toolsFromLuxy: true,
        marcados: { 'gpt-oss:120b': 'json' },
        owner: 'Ollama Cloud',
      }),
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain(
      'activale «Herramientas» a este en Conexiones › Ollama Cloud › «Ajustes por modelo»',
    );
    expect(vistos).toHaveLength(0);
  }, 120_000);

  it('a la familia de una conexion no la manda a activar nada: no se puede', async () => {
    const proyecto = join(base, 'sin-git');
    mkdirSync(proyecto);
    const vistos: ProviderRunRequest[] = [];
    const { outcome } = await ejecuta(
      proyecto,
      tarea('studio', 'kimi', 'modelo-sin-ficha'),
      proveedor('kimi', vistos, { toolsFromLuxy: true }),
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain('modelo-sin-ficha no tiene herramientas en Luxy');
    expect(outcome.errorMessage).not.toContain('Ajustes por modelo');
  }, 120_000);

  // `D-113`, 22/10: un nombre del catalogo de fabrica escrito en una entrada de
  // Conexiones ya no hereda la ficha; sin marca, se corta como cualquier otro
  it('un modelo de fabrica en una entrada de Conexiones sin marca tambien se corta', async () => {
    const proyecto = join(base, 'sin-git');
    mkdirSync(proyecto);
    const vistos: ProviderRunRequest[] = [];
    const { outcome } = await ejecuta(
      proyecto,
      tarea('studio', 'ollama', 'MiniMax-M3'),
      proveedor('ollama', vistos, {
        toolsFromLuxy: true,
        entradaHttp: true,
        owner: 'Ollama Cloud',
      }),
    );

    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.errorMessage).toContain('MiniMax-M3 no tiene herramientas en Luxy');
    expect(outcome.errorMessage).toContain('«Ajustes por modelo»');
    expect(vistos).toHaveLength(0);
  }, 120_000);

  it('Conversaciones y las evaluaciones de Studio no pasan por el corte', async () => {
    // las dos van sin herramientas por diseño: cortarlas dejaria sin respuesta
    // casi cualquier modelo HTTP de Conversaciones, de Privado y del Laboratorio
    const proyecto = await repositorio();
    for (const studioMode of ['conversation', 'evaluation']) {
      const vistos: ProviderRunRequest[] = [];
      const job = { ...tarea('studio', 'ollama', 'minimax-m3.1-flash'), metadata: { studioMode } };
      rmSync(join(base, 'worktrees'), { recursive: true, force: true });
      const { outcome, avisos } = await ejecuta(
        proyecto,
        job,
        proveedor('ollama', vistos, { toolsFromLuxy: true, finalText: 'hola' }),
      );

      expect(vistos, studioMode).toHaveLength(1);
      expect(outcome.kind, studioMode).toBe('completed');
      expect(avisos.join('\n'), studioMode).not.toContain('no tiene herramientas');
    }
  }, 120_000);
});

describe('buildProviderPrompt sin herramientas', () => {
  it('quita el bloque de reanudacion y el cierre que piden herramientas', () => {
    const job = {
      ...tarea('telegram', 'ollama', 'minimax-m3.1-flash'),
      metadata: { resumeWorktreePath: 'C:/Luxy/worktrees/lux-m9er' },
    };

    const con = buildProviderPrompt(job);
    const sin = buildProviderPrompt(job, undefined, { tools: false });

    expect(con).toContain('git_status');
    expect(con).toContain(CIERRE_CON_HERRAMIENTAS);
    expect(sin).toContain(job.prompt);
    expect(sin).not.toContain('git_status');
    expect(sin).not.toContain(CIERRE_CON_HERRAMIENTAS);
    expect(sin).toContain('Responde solo con texto');
  });
});
