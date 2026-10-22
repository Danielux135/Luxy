// el contexto de herramientas de un trabajo, con MAS DE UNA conexion.
//
// POR QUE EXISTE ESTE ARCHIVO: `buildAgenticContext` metia en un solo registro
// el catalogo de fabrica repetido por conexion. Ese catalogo trae las mismas 19
// ids para cualquier `connectionId` —la id es literal en `RAW_CATALOG` y lo
// unico que cambia es el campo `connectionId`—, asi que con dos conexiones
// `new ModelRegistry` lanzaba el MISMO `ModelRegistryError` del 2026-09-15,
// «hay dos modelos con la id "deepseek-v4-pro"». Y lo lanzaba al construir el
// argumento de `provider.run`, antes incluso de mirar si el modelo es agentic:
// TODO trabajo con modelo resoluble acababa en `failed` con ese mensaje.
//
// No se veia porque el `config.json` de Daniel tiene una sola conexion, pero
// `agentConfigSchema` admite dieciseis. Ninguna prueba pasaba de una: esto es
// lo que lo dejo pasar.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENT_TOOL_NAMES, agentConfigSchema, httpProviderConfigSchema } from '@luxy/shared';
import type {
  AgentConfig,
  ClaimedJob,
  HttpProviderConfig,
  ProjectConfig,
  ProviderExecution,
  ProviderRunRequest,
  ToolProtocol,
} from '@luxy/shared';
import { buildAgenticContext, runJob, type JobRunnerDeps } from './job-runner.js';
import { HttpApiProvider } from './providers/http-provider.js';
import { runProcess } from './process.js';

function connection(id: string, enabled = true) {
  return {
    id,
    displayName: id,
    baseUrl: 'https://api.ejemplo.test',
    protocol: 'openai' as const,
    headers: {},
    apiKeyEnv: `connection:${id}`,
    enabled,
    timeoutMs: 120_000,
  };
}

function configConConexiones(...ids: string[]): AgentConfig {
  return { connections: ids.map((id) => connection(id)) } as unknown as AgentConfig;
}

function job(model: string): ClaimedJob {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    shortId: 'abc123',
    prompt: 'arregla el bug',
    provider: 'deepseek',
    model,
    metadata: {},
    attachment: null,
  } as unknown as ClaimedJob;
}

const project = { alias: 'luxy', allowEdits: true } as unknown as ProjectConfig;

function deps(config: AgentConfig): JobRunnerDeps {
  return { config, emit: () => undefined } as unknown as JobRunnerDeps;
}

describe('buildAgenticContext con varias conexiones', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'luxy-agentic-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function contexto(config: AgentConfig) {
    return buildAgenticContext(
      job('DeepSeek-V4-Pro'),
      deps(config),
      root,
      project,
      new AbortController().signal,
    );
  }

  it('con una sola conexion devuelve el contexto de siempre', () => {
    const uno = contexto(configConConexiones('hcnsec'));
    expect(uno?.allowedTools.length).toBeGreaterThan(0);
  });

  it('con dos conexiones NO lanza, y da exactamente lo mismo', () => {
    const uno = contexto(configConConexiones('hcnsec'));
    const dos = contexto(configConConexiones('hcnsec', 'otra'));
    expect(dos?.allowedTools).toEqual(uno?.allowedTools);
    expect(dos?.limits).toEqual(uno?.limits);
    expect(dos?.useNativeTools).toBe(uno?.useNativeTools);
  });

  it('con las dieciseis que admite el esquema tampoco lanza', () => {
    const muchas = configConConexiones(
      ...Array.from({ length: 16 }, (_, indice) => `conexion-${indice}`),
    );
    expect(() => contexto(muchas)).not.toThrow();
    expect(contexto(muchas)?.allowedTools.length).toBeGreaterThan(0);
  });

  it('un modelo que no es agentic sigue sin contexto de herramientas', () => {
    const sinHerramientas = buildAgenticContext(
      job('step-image-edit-2'),
      deps(configConConexiones('hcnsec', 'otra')),
      root,
      project,
      new AbortController().signal,
    );
    expect(sinHerramientas).toBeUndefined();
  });

  it('sin conexiones no hay contexto, y tampoco lanza', () => {
    expect(contexto(configConConexiones())).toBeUndefined();
  });
});

// un modelo de `providers.http` con herramientas (F42-HERRAMIENTAS-HTTP-001).
//
// LUX-M9ER (2026-10-21): `minimax-m3.1-flash` en Ollama Cloud salio
// «completado» tras una sola consulta sin `tools`, porque las herramientas solo
// se daban a los modelos del catalogo de fabrica y no habia donde marcar uno de
// `providers.http`. Ahora se marca en `modelTools`, y lo dice el proveedor que
// lo va a mandar.
describe('buildAgenticContext con un modelo de providers.http', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'luxy-agentic-http-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function ollama(modelTools?: Record<string, ToolProtocol>): HttpProviderConfig {
    return httpProviderConfigSchema.parse({
      id: 'ollama',
      displayName: 'Ollama Cloud',
      baseUrl: 'https://ollama.com/v1',
      model: 'minimax-m3.1-flash',
      apiKeyEnv: 'OLLAMA_API_KEY',
      enabled: true,
      ...(modelTools === undefined ? {} : { modelTools }),
    });
  }

  function trabajoOllama(model: string | null): ClaimedJob {
    return { ...job('x'), provider: 'ollama', model } as unknown as ClaimedJob;
  }

  function contextoOllama(
    entry: ReturnType<typeof ollama>,
    model: string | null,
    config: AgentConfig = configConConexiones('hcnsec'),
  ) {
    return buildAgenticContext(
      trabajoOllama(model),
      deps(config),
      root,
      project,
      new AbortController().signal,
      new HttpApiProvider(entry, 'clave-de-prueba'),
    );
  }

  it('sin marcar sigue sin herramientas, como en LUX-M9ER', () => {
    expect(contextoOllama(ollama(), 'minimax-m3.1-flash')).toBeUndefined();
  });

  it('marcado con el protocolo de reserva recibe herramientas sin `tools` nativas', () => {
    const marcado = contextoOllama(ollama({ 'minimax-m3.1-flash': 'json' }), 'minimax-m3.1-flash');
    expect(marcado).toBeDefined();
    expect(marcado?.useNativeTools).toBe(false);
    expect(marcado?.allowedTools).toEqual([...AGENT_TOOL_NAMES]);
  });

  it('marcado como nativo usa el tool calling de OpenAI', () => {
    const marcado = contextoOllama(
      ollama({ 'minimax-m3.1-flash': 'native' }),
      'minimax-m3.1-flash',
    );
    expect(marcado?.useNativeTools).toBe(true);
  });

  it('recibe las mismas herramientas y los mismos limites que un agentic de fabrica', () => {
    const fabrica = buildAgenticContext(
      job('DeepSeek-V4-Pro'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
    );
    const marcado = contextoOllama(ollama({ 'minimax-m3.1-flash': 'json' }), 'minimax-m3.1-flash');
    expect(marcado?.allowedTools).toEqual(fabrica?.allowedTools);
    expect(marcado?.limits).toEqual(fabrica?.limits);
  });

  it('la marca es del modelo: otro modelo del mismo proveedor sigue sin herramientas', () => {
    expect(
      contextoOllama(ollama({ 'minimax-m3.1-flash': 'json' }), 'gpt-oss:120b'),
    ).toBeUndefined();
  });

  it('distingue mayusculas, como el nombre que viaja', () => {
    expect(
      contextoOllama(ollama({ 'minimax-m3.1-flash': 'json' }), 'MiniMax-M3.1-Flash'),
    ).toBeUndefined();
  });

  it('un trabajo sin modelo usa el del proveedor, y con el su marca', () => {
    const entry = ollama({ 'minimax-m3.1-flash': 'json' });
    const config = {
      connections: [],
      providers: { http: [entry] },
    } as unknown as AgentConfig;
    expect(contextoOllama(entry, null, config)?.useNativeTools).toBe(false);
  });

  it('la marca de la entrada gana a la ficha de fabrica para ese modelo', () => {
    // la ficha de fabrica de DeepSeek-V4-Pro dice nativo
    const entry = { ...ollama({ 'DeepSeek-V4-Pro': 'json' }), id: 'otra' };
    const marcado = buildAgenticContext(
      job('DeepSeek-V4-Pro'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
      new HttpApiProvider(entry, 'clave-de-prueba'),
    );
    expect(marcado?.useNativeTools).toBe(false);
  });

  it('la familia de una conexion, sin marca, sigue con la ficha de fabrica', () => {
    const familia = buildAgenticContext(
      job('DeepSeek-V4-Pro'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
      new HttpApiProvider({ ...ollama(), id: 'deepseek', catalogTools: true }, 'clave-de-prueba'),
    );
    expect(familia?.useNativeTools).toBe(true);
    expect(familia?.allowedTools.length).toBeGreaterThan(0);
  });

  // `D-113`, 22/10: el apunte de la sesion A. Un nombre del catalogo de fabrica
  // escrito en otra entrada recibia herramientas sin que nadie lo marcara, y
  // viajaba a un servidor que quiza no lo sirve
  it('una entrada de providers.http sin marca no hereda la ficha de fabrica', () => {
    for (const id of ['ollama', 'deepseek']) {
      const entrada = buildAgenticContext(
        job('DeepSeek-V4-Pro'),
        deps(configConConexiones('hcnsec')),
        root,
        project,
        new AbortController().signal,
        new HttpApiProvider({ ...ollama(), id }, 'clave-de-prueba'),
      );
      expect(entrada, id).toBeUndefined();
    }
  });

  // `D-113`, 22/10: LUX-U7UG se paro a 40 herramientas a mitad de los arreglos
  it('el tope de herramientas del modelo sube tambien el de llamadas', () => {
    const conTope = buildAgenticContext(
      trabajoOllama('minimax-m3.1-flash'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
      new HttpApiProvider(
        {
          ...ollama({ 'minimax-m3.1-flash': 'native' }),
          modelToolSteps: { 'minimax-m3.1-flash': 120 },
        },
        'clave-de-prueba',
      ),
    );
    expect(conTope?.limits.maxToolSteps).toBe(120);
    expect(conTope?.limits.maxApiCalls).toBe(120);
    // el resto de limites, los de siempre
    expect(conTope?.limits.maxTotalDurationMs).toBe(3_600_000);

    // por debajo de 50, las llamadas se quedan en las 50 de siempre
    const corto = buildAgenticContext(
      trabajoOllama('minimax-m3.1-flash'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
      new HttpApiProvider(
        {
          ...ollama({ 'minimax-m3.1-flash': 'native' }),
          modelToolSteps: { 'minimax-m3.1-flash': 10 },
        },
        'clave-de-prueba',
      ),
    );
    expect(corto?.limits.maxToolSteps).toBe(10);
    expect(corto?.limits.maxApiCalls).toBe(50);
  });

  it('«sin limite» quita los dos topes, y la hora sigue', () => {
    const sinTope = buildAgenticContext(
      trabajoOllama('minimax-m3.1-flash'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
      new HttpApiProvider(
        {
          ...ollama({ 'minimax-m3.1-flash': 'native' }),
          modelToolSteps: { 'minimax-m3.1-flash': 'unlimited' },
        },
        'clave-de-prueba',
      ),
    );
    expect(sinTope?.limits.maxToolSteps).toBe(Number.POSITIVE_INFINITY);
    expect(sinTope?.limits.maxApiCalls).toBe(Number.POSITIVE_INFINITY);
    expect(sinTope?.limits.maxTotalDurationMs).toBe(3_600_000);
  });

  it('sin tope propio, los 40 de siempre', () => {
    const deSiempre = contextoOllama(
      ollama({ 'minimax-m3.1-flash': 'native' }),
      'minimax-m3.1-flash',
    );
    expect(deSiempre?.limits.maxToolSteps).toBe(40);
    expect(deSiempre?.limits.maxApiCalls).toBe(50);
  });

  it('sin transporte que conteste, decide la ficha de fabrica, como antes', () => {
    const sinTransporte = buildAgenticContext(
      job('DeepSeek-V4-Pro'),
      deps(configConConexiones('hcnsec')),
      root,
      project,
      new AbortController().signal,
      {},
    );
    expect(sinTransporte?.useNativeTools).toBe(true);
  });
});

// el paso 5 de `runJob`: el contexto se le pide al proveedor que EJECUTA.
describe('runJob con un modelo de providers.http marcado', () => {
  let base: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'luxy-agentic-run-'));
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  async function repositorio(): Promise<string> {
    const proyecto = join(base, 'proyecto');
    mkdirSync(proyecto);
    writeFileSync(join(proyecto, 'README.md'), 'hola\n');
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

  function proveedor(
    vistos: ProviderRunRequest[],
    toolProtocolFor?: ProviderExecution['toolProtocolFor'],
  ): ProviderExecution {
    return {
      id: 'ollama' as ProviderExecution['id'],
      displayName: 'Ollama simulado',
      detect: vi.fn(async () => ({ available: true, version: 'test', path: 'ollama' })),
      run: vi.fn(async (request: ProviderRunRequest) => {
        vistos.push(request);
        return {
          ok: true,
          finalText: 'listo',
          sessionId: null,
          exitCode: 0,
          timedOut: false,
          cancelled: false,
          errorMessage: null,
        };
      }),
      ...(toolProtocolFor === undefined ? {} : { toolProtocolFor }),
    };
  }

  async function ejecuta(provider: ProviderExecution): Promise<void> {
    const worktrees = join(base, 'worktrees');
    mkdirSync(worktrees);
    const config = agentConfigSchema.parse({
      machineName: 'prueba',
      gatewayUrl: 'https://gateway.example',
      machineToken: 'token-de-prueba-suficientemente-largo',
      projects: {
        demo: {
          path: await repositorio(),
          type: 'other',
          testCommands: [],
          allowHostChecks: false,
          allowEdits: true,
          allowCommit: false,
          allowPush: false,
        },
      },
    });
    await runJob(
      {
        id: '33333333-3333-4333-8333-333333333333',
        shortId: 'LUX-M9ER',
        origin: 'studio',
        provider: 'ollama' as ClaimedJob['provider'],
        model: 'minimax-m3.1-flash',
        attachment: null,
        projectAlias: 'demo',
        prompt: 'crea un archivo',
        telegramChatId: null,
        telegramUserId: null,
        leaseExpiresAt: new Date(Date.now() + 120_000).toISOString(),
        metadata: {},
      },
      new AbortController().signal,
      {
        config,
        logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } as never,
        getProvider: () => provider,
        emit: () => undefined,
        worktreesDirectory: worktrees,
        downloadAttachment: vi.fn(async () => Buffer.alloc(0)),
        apiKeyFor: () => undefined,
      },
    );
  }

  it('el modelo marcado llega al proveedor con su contexto de herramientas', async () => {
    const vistos: ProviderRunRequest[] = [];
    await ejecuta(
      proveedor(vistos, (model) => (model === 'minimax-m3.1-flash' ? 'json' : undefined)),
    );
    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.agentic?.useNativeTools).toBe(false);
    expect(vistos[0]?.agentic?.allowedTools).toEqual([...AGENT_TOOL_NAMES]);
  });

  it('sin marca llega sin herramientas, que es lo que paso en LUX-M9ER', async () => {
    const vistos: ProviderRunRequest[] = [];
    await ejecuta(proveedor(vistos));
    expect(vistos).toHaveLength(1);
    expect(vistos[0]?.agentic).toBeUndefined();
  });
});
