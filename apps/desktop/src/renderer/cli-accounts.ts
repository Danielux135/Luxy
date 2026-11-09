// las cuentas de Claude Code y Codex en la pantalla (`D-115`): un unico estado
// para Inicio y Privado, y las decisiones que se toman con el, cada una en su
// funcion para poder probarla.
//
// Uno solo porque cada consulta lanza los dos CLI varias veces: si cada
// pantalla preguntase por su cuenta, abrir Privado costaria otra tanda.
import { useEffect, useSyncExternalStore } from 'react';
import {
  cliLoginUpdateSchema,
  type CliAccountStatus,
  type CliCatalog,
  type CliLoginUpdate,
  type LocalCliProvider,
} from '@luxy/shared';
import { callBridge } from './bridge-call.js';
import type { Tone } from './ui/primitives.js';

export const CLI_LABELS: Record<LocalCliProvider, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

export interface CliAccountsState {
  accounts: CliAccountStatus[] | null;
  login: CliLoginUpdate | null;
  /** mirando: «cargando» no es «sin datos» */
  loading: boolean;
  error: string | null;
  /** tras «Volver a comprobar»: si el agente tambien renovo; null si no se pidio */
  agentRefreshed: boolean | null;
}

// -----------------------------------------------------------------------------
// decisiones
// -----------------------------------------------------------------------------

/** como se dice la sesion de un CLI */
export function describeCliSession(account: CliAccountStatus): { text: string; tone: Tone } {
  if (!account.installed) return { text: 'No está instalado en este equipo', tone: 'idle' };
  switch (account.session) {
    case 'subscription':
      return {
        text: account.provider === 'codex' ? 'Sesión iniciada con ChatGPT' : 'Sesión iniciada con tu suscripción',
        tone: 'ok',
      };
    case 'api_key':
      return { text: 'Usa una clave de API, no tu suscripción', tone: 'fault' };
    case 'none':
      return { text: 'Sin sesión', tone: 'fault' };
    case 'unknown':
      return { text: 'No se sabe: esta versión no lo dice', tone: 'idle' };
  }
}

/**
 * por que hay que tocar algo aunque haya sesion; null si no hace falta.
 *
 * La clave en Claude es un fallo de configuracion (`D-112`): con ella el CLI
 * no usa la suscripcion. El modelo de Codex es el de su `config.toml`, el que
 * se usa cuando Privado dice «por defecto».
 */
export function cliAccountWarning(account: CliAccountStatus): string | null {
  if (!account.installed) return null;
  if (account.session === 'api_key') {
    return account.provider === 'claude'
      ? 'Claude Code está usando una ANTHROPIC_API_KEY en lugar de tu suscripción. Quítala del «env» de ~/.claude/settings.json y de las variables de entorno de Windows, y vuelve a comprobar.'
      : 'Codex está usando una clave de API en lugar de tu cuenta de ChatGPT. Inicia sesión con ChatGPT.';
  }
  if (account.configuredModelKnown === false && account.configuredModel !== null) {
    return `El config.toml de Codex pide «${account.configuredModel}», que esta versión no ofrece, y los turnos con el modelo «por defecto» fallarán. Elige otro modelo en Privado o cámbialo en config.toml.`;
  }
  return null;
}

/** true mientras un inicio de sesion sigue abierto */
export function loginInProgress(login: CliLoginUpdate | null): boolean {
  return (
    login !== null &&
    (login.phase === 'starting' || login.phase === 'waiting' || login.phase === 'needs-code')
  );
}

/** se puede pulsar «Iniciar sesion» en este CLI */
export function canStartLogin(account: CliAccountStatus, login: CliLoginUpdate | null): boolean {
  return account.installed && !loginInProgress(login);
}

/** el catalogo de un CLI, o null para quedarse con las listas fijas */
export function catalogFor(
  accounts: CliAccountStatus[] | null,
  provider: string,
): CliCatalog | null {
  return accounts?.find((account) => account.provider === provider)?.catalog ?? null;
}

/**
 * el CLI al que le falta la sesion segun el ultimo error de Privado; null si
 * ese error ya no es el que se ve.
 *
 * Se compara con el error de AHORA porque el aviso se guarda aparte: cuando el
 * error cambia o se borra, el boton de iniciar sesion no se queda colgado de
 * un fallo viejo.
 */
export function loginShortcutFor(
  hint: { provider: LocalCliProvider; error: string } | null,
  currentError: string | null,
): LocalCliProvider | null {
  if (hint === null || currentError === null) return null;
  return hint.error === currentError ? hint.provider : null;
}

/**
 * el proveedor de un fallo de sesion; null si el fallo no es de sesion o no es
 * de un CLI local.
 */
export function loginHintProvider(
  provider: string | null,
  failureReason: string | null,
): LocalCliProvider | null {
  if (failureReason !== 'auth') return null;
  return provider === 'claude' || provider === 'codex' ? provider : null;
}

// -----------------------------------------------------------------------------
// el estado compartido
// -----------------------------------------------------------------------------

let state: CliAccountsState = {
  accounts: null,
  login: null,
  loading: false,
  error: null,
  agentRefreshed: null,
};
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;
let stopUpdates: (() => void) | null = null;

function setState(patch: Partial<CliAccountsState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

/**
 * mira los dos CLI. Sin `refresh`, una consulta en marcha vale para todos;
 * con `refresh` se espera a que acabe y se pide otra que renueve el agente.
 */
export async function loadCliAccounts(refresh: boolean): Promise<void> {
  if (inFlight !== null) {
    if (!refresh) return inFlight;
    await inFlight;
  }
  setState({ loading: true });
  const request = (async () => {
    const result = await callBridge(() => window.luxy.cliAccounts(refresh));
    if (result.ok) {
      setState({
        accounts: result.value.accounts,
        // uno en marcha que ya se ve en pantalla no lo pisa una foto mas vieja
        login: loginInProgress(state.login) ? state.login : result.value.login,
        agentRefreshed: result.value.agentRefreshed,
        error: null,
        loading: false,
      });
    } else {
      setState({ error: result.error, loading: false });
    }
  })();
  inFlight = request;
  try {
    await request;
  } finally {
    if (inFlight === request) inFlight = null;
  }
}

function listenToLoginUpdates(): void {
  if (stopUpdates !== null) return;
  stopUpdates = window.luxy.onCliLoginUpdate((payload) => {
    const parsed = cliLoginUpdateSchema.safeParse(payload);
    if (!parsed.success) return;
    setState({ login: parsed.data });
    // con la sesion guardada, lo que se ve tiene que decirlo ya
    if (parsed.data.phase === 'succeeded') void loadCliAccounts(false);
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  listenToLoginUpdates();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && stopUpdates !== null) {
      stopUpdates();
      stopUpdates = null;
    }
  };
}

/** el estado compartido; la primera pantalla que lo pide lo carga */
export function useCliAccounts(): CliAccountsState {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (state.accounts === null && !state.loading) void loadCliAccounts(false);
  }, []);
  return snapshot;
}

/** devuelve el motivo si no arranco; null si arranco */
export async function startCliLoginFromUi(provider: LocalCliProvider): Promise<string | null> {
  const result = await callBridge(() => window.luxy.startCliLogin(provider));
  if (!result.ok) return result.error;
  return result.value.started ? null : (result.value.reason ?? 'No se pudo iniciar sesión.');
}

/** devuelve el motivo si el codigo no llego al CLI; null si llego */
export async function sendCliLoginCodeFromUi(
  provider: LocalCliProvider,
  code: string,
): Promise<string | null> {
  const result = await callBridge(() => window.luxy.sendCliLoginCode(provider, code));
  if (!result.ok) return result.error;
  return result.value.accepted
    ? null
    : 'El inicio de sesión ya no esperaba ningún código. Vuelve a pulsar «Iniciar sesión».';
}

/** devuelve el motivo si no se pudo cancelar; null si se cancelo */
export async function cancelCliLoginFromUi(provider: LocalCliProvider): Promise<string | null> {
  const result = await callBridge(() => window.luxy.cancelCliLogin(provider));
  if (!result.ok) return result.error;
  return result.value.cancelled ? null : 'No había ningún inicio de sesión que cancelar.';
}
