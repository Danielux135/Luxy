// la cuenta de cada CLI local (Claude Code y Codex) vista desde Luxy: si tiene
// sesion, de que tipo, y que modelos y esfuerzos ofrece la version instalada
// (`D-115`).
//
// Aqui solo hay esquemas y lectores de TEXTO: lanzar los CLI es cosa de
// `apps/agent/src/cli-account.ts`. Ningun lector devuelve lo que imprimio el
// CLI tal cual: de una salida que puede llevar un trozo de clave solo sale un
// valor de una lista cerrada.
import { z } from 'zod';
import { LOCAL_CLI_PROVIDERS, REASONING_EFFORTS, isReasoningEffort } from './constants.js';
import type { ReasoningEffort } from './constants.js';

/**
 * que sesion tiene un CLI.
 *
 * `api_key` no es «con sesion»: para Claude Code es un fallo de configuracion,
 * porque el CLI tiene que ir con la suscripcion (`D-112`). Para Codex la
 * clave seria de la API de OpenAI, que Luxy tampoco usa. `unknown` es que la
 * consulta no existe en esa version o no contesto, y no bloquea nada.
 */
const CLI_SESSION_KINDS = ['subscription', 'api_key', 'none', 'unknown'] as const;

const cliSessionKindSchema = z.enum(CLI_SESSION_KINDS);
export type CliSessionKind = z.infer<typeof cliSessionKindSchema>;

export const cliProviderSchema = z.enum(LOCAL_CLI_PROVIDERS);

const reasoningEffortSchema = z.enum(REASONING_EFFORTS);

/** un modelo que la version instalada dice que sabe usar */
const cliModelOptionSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().min(1).max(120),
  efforts: z.array(reasoningEffortSchema).max(REASONING_EFFORTS.length),
  defaultEffort: reasoningEffortSchema.nullable(),
});
type CliModelOption = z.infer<typeof cliModelOptionSchema>;

/**
 * lo que se le pregunto al CLI sobre sus modelos y esfuerzos.
 *
 * `models` vacio no es «no hay modelos»: Claude no tiene un comando que los
 * liste, solo nombra ejemplos en su ayuda, y la pantalla los junta con los de
 * siempre. `efforts` son los de la sesion entera (Claude); en Codex cada modelo
 * trae los suyos.
 */
const cliCatalogSchema = z.object({
  models: z.array(cliModelOptionSchema).max(64),
  efforts: z.array(reasoningEffortSchema).max(REASONING_EFFORTS.length),
});
export type CliCatalog = z.infer<typeof cliCatalogSchema>;

export const cliAccountStatusSchema = z.object({
  provider: cliProviderSchema,
  installed: z.boolean(),
  version: z.string().max(200).nullable(),
  session: cliSessionKindSchema,
  /** el modelo por defecto que el CLI tiene en su propia configuracion */
  configuredModel: z.string().max(120).nullable(),
  /**
   * si ese modelo esta en el catalogo de la version instalada; `null` si no
   * hay modelo configurado o no hay catalogo con el que comprobarlo
   */
  configuredModelKnown: z.boolean().nullable(),
  /** `null` si no se pudo leer: la pantalla usa entonces sus listas fijas */
  catalog: cliCatalogSchema.nullable(),
  checkedAt: z.string().datetime(),
});
export type CliAccountStatus = z.infer<typeof cliAccountStatusSchema>;

/** en que punto esta un inicio de sesion lanzado desde Luxy */
const CLI_LOGIN_PHASES = [
  'starting',
  'waiting',
  'needs-code',
  'succeeded',
  'failed',
  'cancelled',
] as const;

export const cliLoginUpdateSchema = z.object({
  provider: cliProviderSchema,
  phase: z.enum(CLI_LOGIN_PHASES),
  /**
   * la pagina de inicio de sesion, para abrirla a mano si el navegador no se
   * abrio. Solo de un dominio de `LOGIN_HOSTS`; nunca se registra
   */
  url: z.string().url().max(4000).nullable(),
  /** que hacer, en palabras de Luxy; nunca lo que imprimio el CLI */
  message: z.string().max(500).nullable(),
});
export type CliLoginUpdate = z.infer<typeof cliLoginUpdateSchema>;

/**
 * el codigo que da la pagina de Claude. No se conoce su forma exacta, asi que
 * solo se exige que sea una sola palabra imprimible: va a la entrada estandar
 * del CLI y un salto de linea dentro partiria la respuesta en dos
 */
export const cliLoginCodeSchema = z
  .string()
  .trim()
  .min(4)
  .max(2000)
  .regex(/^[\x21-\x7e]+$/, 'el codigo es una sola palabra, sin espacios');

// -----------------------------------------------------------------------------
// lectores
// -----------------------------------------------------------------------------

/**
 * la sesion de Claude Code segun `claude auth status --json`; `null` si la
 * salida no es ese JSON.
 *
 * Sin sesion el CLI sale con codigo 1 y AUN ASI escribe el JSON. Con sesion,
 * una clave cuenta como clave aunque diga `loggedIn: true`: comprobado el
 * 2026-11-09 con la clave puesta en `~/.claude/settings.json`, que salia como
 * `authMethod: "api_key"` y `apiKeySource: "ANTHROPIC_API_KEY"`. Lo demas con
 * `loggedIn: true` es la suscripcion: el mismo dia, tras iniciar sesion desde
 * Luxy, salio `authMethod: "claude.ai"` con `subscriptionType: "max"`.
 */
export function parseClaudeAuthSession(stdout: string): CliSessionKind | null {
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof payload !== 'object' || payload === null) return null;
  const record = payload as { loggedIn?: unknown; authMethod?: unknown; apiKeySource?: unknown };
  if (typeof record.loggedIn !== 'boolean') return null;
  if (!record.loggedIn) return 'none';
  if (record.authMethod === 'api_key' || typeof record.apiKeySource === 'string') return 'api_key';
  return 'subscription';
}

/**
 * la sesion de Codex segun `codex login status`.
 *
 * `output` son las DOS salidas juntas: codex-cli 0.154.0 escribe «Logged in
 * using ChatGPT» por la de errores, y leyendo solo la normal Luxy dijo «usa
 * una clave de API» a una cuenta de ChatGPT (2026-11-09). Con clave dice «API
 * key» y puede llevar un trozo de ella: de aqui solo sale el tipo. Con 0 y un
 * texto que no se reconoce es «no se sabe», nunca una clave: un aviso rojo
 * falso es peor que ninguno. Otro codigo es que no hay sesion.
 */
export function codexSessionFromStatus(exitCode: number | null, output: string): CliSessionKind {
  if (exitCode === null) return 'unknown';
  if (exitCode !== 0) return 'none';
  if (/chatgpt/i.test(output)) return 'subscription';
  return /api key/i.test(output) ? 'api_key' : 'unknown';
}

function effortsOf(levels: unknown): ReasoningEffort[] {
  if (!Array.isArray(levels)) return [];
  const efforts: ReasoningEffort[] = [];
  for (const level of levels) {
    const effort =
      typeof level === 'string'
        ? level
        : typeof level === 'object' && level !== null
          ? (level as { effort?: unknown }).effort
          : null;
    if (typeof effort === 'string' && isReasoningEffort(effort) && !efforts.includes(effort)) {
      efforts.push(effort);
    }
  }
  return efforts;
}

/** lo que se lee del catalogo de Codex: lo que se ofrece y todo lo que existe */
interface CodexCatalogReading {
  catalog: CliCatalog;
  /** todos los modelos, tambien los ocultos: un modelo oculto sigue valiendo */
  knownModels: string[];
  /** entradas que no se pudieron leer y se apartaron */
  skipped: number;
}

/**
 * el catalogo de `codex debug models`; `null` si no es ese JSON.
 *
 * Es el catalogo de la VERSION INSTALADA (sin `--bundled`, refrescado de la
 * cuenta): comprobado el 2026-11-09, `gpt-6-sol` no estaba y el servidor lo
 * rechazo al usarlo. Se ofrecen solo los de `visibility: "list"`; los ocultos
 * cuentan como conocidos pero no se ofrecen. Una entrada rota se aparta y
 * las demas siguen.
 */
export function parseCodexModelCatalog(json: string): CodexCatalogReading | null {
  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch {
    return null;
  }
  const list =
    typeof payload === 'object' && payload !== null
      ? (payload as { models?: unknown }).models
      : null;
  if (!Array.isArray(list)) return null;

  const models: CliModelOption[] = [];
  const knownModels: string[] = [];
  let skipped = 0;
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) {
      skipped += 1;
      continue;
    }
    const raw = entry as {
      slug?: unknown;
      display_name?: unknown;
      visibility?: unknown;
      supported_reasoning_levels?: unknown;
      default_reasoning_level?: unknown;
    };
    const parsed = cliModelOptionSchema.safeParse({
      id: raw.slug,
      label: typeof raw.display_name === 'string' ? raw.display_name : raw.slug,
      efforts: effortsOf(raw.supported_reasoning_levels),
      defaultEffort:
        typeof raw.default_reasoning_level === 'string' &&
        isReasoningEffort(raw.default_reasoning_level)
          ? raw.default_reasoning_level
          : null,
    });
    if (!parsed.success) {
      skipped += 1;
      continue;
    }
    knownModels.push(parsed.data.id);
    if (raw.visibility === 'list' && models.length < 64) models.push(parsed.data);
  }
  return { catalog: { models, efforts: [] }, knownModels, skipped };
}

/**
 * lo que dice `claude --help` de modelos y esfuerzos.
 *
 * Claude no lista sus modelos: su ayuda nombra unos alias de ejemplo («e.g.
 * 'fable', 'opus', or 'sonnet'») y los niveles de `--effort` entre parentesis.
 * Lo que no aparezca se queda fuera; la pantalla lo junta con su lista fija.
 */
export function parseClaudeHelpCatalog(help: string): CliCatalog {
  const flat = help.replace(/\s+/g, ' ');
  const efforts: ReasoningEffort[] = [];
  const effortMatch = /--effort\b[^(]*\(([^)]*)\)/.exec(flat);
  if (effortMatch?.[1]) {
    for (const part of effortMatch[1].split(',')) {
      const value = part.trim();
      if (isReasoningEffort(value) && !efforts.includes(value)) efforts.push(value);
    }
  }

  const models: CliModelOption[] = [];
  const modelMatch = /--model\b.*?e\.g\.([^)]*)\)/.exec(flat);
  if (modelMatch?.[1]) {
    for (const alias of modelMatch[1].matchAll(/'([a-z0-9][a-z0-9.-]{0,60})'/g)) {
      const id = alias[1];
      if (id && !models.some((model) => model.id === id)) {
        models.push({ id, label: id, efforts: [...efforts], defaultEffort: null });
      }
    }
  }
  return { models, efforts };
}

/**
 * el `model` de primer nivel de `config.toml` de Codex; `null` si no hay.
 *
 * Solo se mira lo que va antes de la primera tabla (`[...]`): un `model`
 * dentro de `[profiles.x]` es de ese perfil, no el de por defecto.
 */
export function parseCodexConfigModel(toml: string): string | null {
  for (const line of toml.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) return null;
    const match = /^model\s*=\s*"([^"]{1,120})"\s*(#.*)?$/.exec(trimmed);
    if (match?.[1]) return match[1];
  }
  return null;
}

/**
 * dominios de las paginas de inicio de sesion que Luxy acepta ensenar.
 *
 * La pagina la abre el propio CLI en el navegador; esto solo sirve para el
 * enlace de «si no se abrio». Un enlace de otro dominio no se ensena: lo que
 * imprime un CLI no lo controla Luxy.
 */
const LOGIN_HOSTS = [
  'claude.com',
  'claude.ai',
  'anthropic.com',
  'openai.com',
  'chatgpt.com',
] as const;

/** la primera pagina de inicio de sesion de un texto, si es de `LOGIN_HOSTS` */
export function extractLoginUrl(text: string): string | null {
  for (const match of text.matchAll(/https:\/\/[^\s"'<>]+/g)) {
    let url: URL;
    try {
      url = new URL(match[0]);
    } catch {
      continue;
    }
    const host = url.hostname.toLowerCase();
    if (LOGIN_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
      return url.toString();
    }
  }
  return null;
}

/**
 * true si el CLI pide que se pegue un codigo.
 *
 * Sin consola, `claude auth login` imprime «Paste code here if prompted >»
 * (2.1.314, 2026-11-09) y espera el codigo por la entrada estandar.
 */
export function asksForLoginCode(text: string): boolean {
  return /paste (the )?code/i.test(text);
}
