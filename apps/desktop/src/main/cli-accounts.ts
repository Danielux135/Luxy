// las cuentas de Claude Code y Codex desde Studio (`D-115`): su estado y el
// inicio de sesion, sin abrir una consola.
//
// El inicio de sesion lo hace el propio CLI: abre el navegador en la pagina
// oficial y la contrasena se escribe alli. Luxy solo lanza el proceso, ensena
// el enlace por si el navegador no se abrio y, en Claude, le pasa el codigo
// que da la pagina. Ni el codigo ni lo que imprime el CLI se registran.
import {
  LOCAL_CLI_PROVIDERS,
  asksForLoginCode,
  extractLoginUrl,
  type CliAccountStatus,
  type CliLoginUpdate,
  type LocalCliProvider,
} from '@luxy/shared';
import type { CliLoginHandle, CliLoginResult } from '@luxy/agent/dist/cli-account.js';

/**
 * cuanto texto del CLI se guarda para buscar el enlace y la peticion de
 * codigo. Ambos salen en las primeras lineas; esto solo evita crecer sin fin
 */
const LOGIN_OUTPUT_MAX_CHARS = 20_000;

const LABELS: Record<LocalCliProvider, string> = { claude: 'Claude Code', codex: 'Codex' };

export interface CliAccountsDeps {
  readStatus: (provider: LocalCliProvider) => Promise<CliAccountStatus>;
  startLogin: (
    provider: LocalCliProvider,
    onOutput: (text: string) => void,
  ) => Promise<CliLoginHandle | null>;
  /** pide al agente que vuelva a detectar los CLI; lanza si no pudo */
  refreshAgent: () => Promise<unknown>;
  emit: (update: CliLoginUpdate) => void;
  log: (message: string, data?: Record<string, unknown>) => void;
}

export interface CliAccountsSnapshot {
  accounts: CliAccountStatus[];
  /** el inicio de sesion en curso o el ultimo terminado; null si no hubo */
  login: CliLoginUpdate | null;
  /** si se pidio renovar el agente: si lo hizo. null si no se pidio */
  agentRefreshed: boolean | null;
}

interface LoginInFlight {
  provider: LocalCliProvider;
  handle: CliLoginHandle | null;
  cancelled: boolean;
}

/**
 * que se le dice a Daniel cuando el CLI termino; null si fue bien.
 *
 * Se decide por la sesion que se ve DESPUES, no por el codigo de salida: un
 * CLI puede salir con 0 sin haber guardado nada, y lo que importa es lo que
 * vera el siguiente turno.
 */
export function describeLoginEnd(
  provider: LocalCliProvider,
  result: CliLoginResult,
  session: CliAccountStatus['session'] | null,
): string | null {
  const label = LABELS[provider];
  if (session === 'subscription') return null;
  if (result.timedOut) {
    return `Se acabó el tiempo para iniciar sesión en ${label}. Vuelve a pulsar «Iniciar sesión».`;
  }
  if (session === 'api_key') {
    return `${label} sigue usando una clave de API en lugar de tu suscripción. Quita la clave de su configuración (en Claude, el «env» de settings.json) y vuelve a comprobar.`;
  }
  if (result.exitCode === null) {
    return `No se pudo lanzar el inicio de sesión de ${label}. Comprueba que está instalado y vuelve a intentarlo.`;
  }
  return `${label} no ha guardado ninguna sesión. Vuelve a pulsar «Iniciar sesión» y termina los pasos en el navegador.`;
}

export class CliAccountsService {
  private current: LoginInFlight | null = null;
  private lastUpdate: CliLoginUpdate | null = null;

  constructor(private readonly deps: CliAccountsDeps) {}

  /** el estado de los dos CLI; con `refresh`, ademas renueva el agente */
  async snapshot(refresh: boolean): Promise<CliAccountsSnapshot> {
    const accounts = await Promise.all(
      LOCAL_CLI_PROVIDERS.map((provider) => this.deps.readStatus(provider)),
    );
    let agentRefreshed: boolean | null = null;
    if (refresh) agentRefreshed = await this.refreshAgent();
    return { accounts, login: this.lastUpdate, agentRefreshed };
  }

  private async refreshAgent(): Promise<boolean> {
    try {
      await this.deps.refreshAgent();
      return true;
    } catch (error) {
      this.deps.log('no se pudo renovar la deteccion de los CLI en el agente', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  private publish(update: CliLoginUpdate): void {
    this.lastUpdate = update;
    this.deps.emit(update);
  }

  /**
   * lanza el inicio de sesion. Solo uno a la vez: dos CLI abriendo el
   * navegador a la vez confunden mas que ayudan
   */
  async start(provider: LocalCliProvider): Promise<{ started: boolean; reason: string | null }> {
    if (this.current !== null) {
      return {
        started: false,
        reason: `Ya hay un inicio de sesión en marcha en ${LABELS[this.current.provider]}. Termínalo o cancélalo antes.`,
      };
    }
    const inFlight: LoginInFlight = { provider, handle: null, cancelled: false };
    this.current = inFlight;
    this.publish({ provider, phase: 'starting', url: null, message: null });

    let output = '';
    let url: string | null = null;
    let needsCode = false;
    const onOutput = (text: string): void => {
      output = (output + text).slice(-LOGIN_OUTPUT_MAX_CHARS);
      const nextUrl = url ?? extractLoginUrl(output);
      const nextNeedsCode = needsCode || asksForLoginCode(output);
      if (nextUrl === url && nextNeedsCode === needsCode) return;
      url = nextUrl;
      needsCode = nextNeedsCode;
      if (this.current === inFlight) {
        this.publish({ provider, phase: needsCode ? 'needs-code' : 'waiting', url, message: null });
      }
    };

    let handle: CliLoginHandle | null;
    try {
      handle = await this.deps.startLogin(provider, onOutput);
    } catch {
      handle = null;
    }
    if (handle === null) {
      this.current = null;
      this.publish({
        provider,
        phase: 'failed',
        url: null,
        message: `Esta versión de ${LABELS[provider]} no permite iniciar sesión desde Luxy. Actualízala y pulsa «Volver a comprobar».`,
      });
      return { started: false, reason: this.lastUpdate?.message ?? null };
    }
    inFlight.handle = handle;
    // se pudo cancelar mientras se leia la ayuda del CLI
    if (inFlight.cancelled) handle.cancel();
    if (!needsCode) this.publish({ provider, phase: 'waiting', url, message: null });
    void this.finish(inFlight, handle);
    return { started: true, reason: null };
  }

  private async finish(inFlight: LoginInFlight, handle: CliLoginHandle): Promise<void> {
    const result = await handle.finished;
    const { provider } = inFlight;
    if (inFlight.cancelled || result.cancelled) {
      this.current = null;
      this.deps.log('inicio de sesion de CLI cancelado', { provider });
      this.publish({ provider, phase: 'cancelled', url: null, message: null });
      return;
    }

    let session: CliAccountStatus['session'] | null = null;
    try {
      session = (await this.deps.readStatus(provider)).session;
    } catch {
      session = null;
    }
    const message = describeLoginEnd(provider, result, session);
    this.deps.log('inicio de sesion de CLI terminado', {
      provider,
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      session,
    });
    if (message === null) await this.refreshAgent();
    this.current = null;
    this.publish({
      provider,
      phase: message === null ? 'succeeded' : 'failed',
      url: null,
      message,
    });
  }

  /** pasa al CLI el codigo de la pagina; false si no hay a quien darselo */
  submitCode(provider: LocalCliProvider, code: string): boolean {
    const inFlight = this.current;
    if (inFlight === null || inFlight.provider !== provider || inFlight.handle === null) {
      return false;
    }
    const accepted = inFlight.handle.submitCode(code);
    if (accepted) this.publish({ provider, phase: 'waiting', url: null, message: null });
    return accepted;
  }

  cancel(provider: LocalCliProvider): boolean {
    const inFlight = this.current;
    if (inFlight === null || inFlight.provider !== provider) return false;
    inFlight.cancelled = true;
    inFlight.handle?.cancel();
    return true;
  }

  /** al cerrar Luxy: un inicio de sesion a medias no se queda huerfano */
  dispose(): void {
    const inFlight = this.current;
    if (inFlight === null) return;
    inFlight.cancelled = true;
    inFlight.handle?.cancel();
  }
}
