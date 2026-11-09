// la cuenta de los CLI locales desde Luxy (`D-115`): estado de la sesion,
// catalogo de modelos y esfuerzos de la version instalada, e inicio de sesion.
//
// Lo usa el proceso principal de Studio, como `detectEnvironment`. Todo pasa
// por `runProcess`: spawn sin shell y el entorno recortado de los turnos, para
// que lo que se ve aqui sea lo que vera un turno de Luxy.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  parseClaudeHelpCatalog,
  parseCodexConfigModel,
  parseCodexModelCatalog,
  type CliAccountStatus,
  type CliCatalog,
  type LocalCliProvider,
} from '@luxy/shared';
import { detectTool, readHelp } from './detect.js';
import { runProcess, BASE_ENV_ALLOWLIST } from './process.js';
import { clearResolutionCache } from './resolve-executable.js';
import { probeClaudeSession } from './providers/claude.js';
import { probeCodexSession } from './providers/codex.js';

/** tope de cada consulta; son lecturas locales salvo el catalogo de Codex */
const CLI_QUERY_TIMEOUT_MS = 30_000;

/**
 * tope de la salida de `codex debug models`. Medido el 2026-11-09: 311 KB con
 * seis modelos, porque cada uno trae sus instrucciones de sistema. Con el tope
 * comun de `runProcess` se quedaba la cola y el JSON no se podia leer
 */
const CODEX_CATALOG_MAX_BYTES = 4_000_000;

/** tope del `config.toml` de Codex que se lee; uno real ocupa unos pocos KB */
const CODEX_CONFIG_MAX_BYTES = 1_000_000;

/**
 * cuanto puede durar un inicio de sesion: lo que tarda una persona en
 * escribir su contrasena y, en Claude, copiar el codigo. Pasado esto se corta
 */
const CLI_LOGIN_TIMEOUT_MS = 15 * 60_000;

async function readClaudeCatalog(): Promise<CliCatalog | null> {
  const help = await readHelp('claude', ['--help'], CLI_QUERY_TIMEOUT_MS);
  if (help === null) return null;
  const catalog = parseClaudeHelpCatalog(help);
  return catalog.efforts.length === 0 && catalog.models.length === 0 ? null : catalog;
}

async function readCodexCatalog(): Promise<{ catalog: CliCatalog; knownModels: string[] } | null> {
  try {
    const result = await runProcess({
      executable: 'codex',
      args: ['debug', 'models'],
      cwd: process.cwd(),
      timeoutMs: CLI_QUERY_TIMEOUT_MS,
      envAllowList: BASE_ENV_ALLOWLIST,
      maxCaptureBytes: CODEX_CATALOG_MAX_BYTES,
    });
    if (result.exitCode !== 0 || result.timedOut || result.cancelled) return null;
    const reading = parseCodexModelCatalog(result.stdout);
    return reading === null ? null : { catalog: reading.catalog, knownModels: reading.knownModels };
  } catch {
    return null;
  }
}

/** el modelo por defecto de `config.toml` de Codex; null si no hay o no se lee */
async function readCodexConfiguredModel(): Promise<string | null> {
  const home = process.env.CODEX_HOME ?? join(homedir(), '.codex');
  try {
    const text = await readFile(join(home, 'config.toml'), 'utf8');
    if (text.length > CODEX_CONFIG_MAX_BYTES) return null;
    return parseCodexConfigModel(text);
  } catch {
    return null;
  }
}

/**
 * el estado de un CLI tal como lo vera un turno de Luxy.
 *
 * Antes de mirar se olvida donde estaba el ejecutable: tras actualizar o
 * reinstalar un CLI la ruta guardada puede no existir ya.
 */
export async function readCliAccountStatus(
  provider: LocalCliProvider,
  now: () => Date = () => new Date(),
): Promise<CliAccountStatus> {
  clearResolutionCache();
  const presence = await detectTool(provider, ['--version'], CLI_QUERY_TIMEOUT_MS);
  const base = {
    provider,
    installed: presence.available,
    version: presence.version,
    configuredModel: null,
    configuredModelKnown: null,
    catalog: null,
  };
  if (!presence.available) {
    return { ...base, session: 'unknown', checkedAt: now().toISOString() };
  }

  if (provider === 'claude') {
    const [session, catalog] = await Promise.all([probeClaudeSession(), readClaudeCatalog()]);
    return { ...base, session: session ?? 'unknown', catalog, checkedAt: now().toISOString() };
  }

  const [session, reading, configuredModel] = await Promise.all([
    probeCodexSession(),
    readCodexCatalog(),
    readCodexConfiguredModel(),
  ]);
  return {
    ...base,
    session,
    catalog: reading?.catalog ?? null,
    configuredModel,
    configuredModelKnown:
      configuredModel === null || reading === null
        ? null
        : reading.knownModels.includes(configuredModel),
    checkedAt: now().toISOString(),
  };
}

export interface CliLoginResult {
  exitCode: number | null;
  timedOut: boolean;
  cancelled: boolean;
}

export interface CliLoginHandle {
  /** manda el codigo que dio la pagina; false si el proceso ya no lo acepta */
  submitCode(code: string): boolean;
  cancel(): void;
  finished: Promise<CliLoginResult>;
}

/**
 * los argumentos del inicio de sesion de esa version, o null si no lo tiene.
 *
 * Se exige la linea de uso del subcomando, como en las consultas de sesion: en
 * una version sin el, el CLI podria tomar `login` por un prompt. En Claude se
 * pide la suscripcion de forma explicita si la version lo admite: la otra
 * opcion, `--console`, factura por la API (`D-112`).
 */
export function cliLoginArgs(provider: LocalCliProvider, help: string | null): string[] | null {
  if (help === null) return null;
  if (provider === 'claude') {
    if (!help.includes('claude auth login')) return null;
    return help.includes('--claudeai') ? ['auth', 'login', '--claudeai'] : ['auth', 'login'];
  }
  return help.includes('codex login') ? ['login'] : null;
}

/**
 * lanza el inicio de sesion de un CLI. El navegador lo abre el propio CLI y la
 * contrasena se escribe solo en la pagina oficial; Luxy no toca la web.
 *
 * `onOutput` recibe la salida ya redactada para buscar el enlace y la peticion
 * de codigo. No se registra: lleva el estado del inicio de sesion.
 */
export async function startCliLogin(
  provider: LocalCliProvider,
  onOutput: (text: string) => void,
  timeoutMs = CLI_LOGIN_TIMEOUT_MS,
): Promise<CliLoginHandle | null> {
  const helpArgs = provider === 'claude' ? ['auth', 'login', '--help'] : ['login', '--help'];
  const args = cliLoginArgs(provider, await readHelp(provider, helpArgs, CLI_QUERY_TIMEOUT_MS));
  if (args === null) return null;

  const abort = new AbortController();
  let write: ((text: string) => boolean) | null = null;
  const finished = runProcess({
    executable: provider,
    args,
    cwd: process.cwd(),
    timeoutMs,
    signal: abort.signal,
    envAllowList: BASE_ENV_ALLOWLIST,
    onStdinReady: (writer) => {
      write = writer;
    },
    onStdout: onOutput,
    onStderr: onOutput,
  }).then(
    (result) => ({
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      cancelled: result.cancelled,
    }),
    // no se pudo ni lanzar: para quien espera es un fallo como otro cualquiera
    (): CliLoginResult => ({ exitCode: null, timedOut: false, cancelled: false }),
  );

  return {
    submitCode: (code) => {
      const writer: ((text: string) => boolean) | null = write;
      return writer === null ? false : writer(`${code}\n`);
    },
    cancel: () => abort.abort(),
    finished,
  };
}
