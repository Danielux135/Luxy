// bucle principal del agente: sondeo, presencia, ejecucion y cancelacion
import { mkdirSync } from 'node:fs';
import { hostname, platform, release } from 'node:os';
import type {
  AgentConfig,
  AgentEvent,
  AgentEventSink,
  AgentStatus,
  ClaimedJob,
  ConnectionProfile,
  HttpProviderConfig,
  ModelDefinition,
  PendingApproval,
  ProviderExecution,
  ProviderId,
  MachineCapabilities,
  ProviderCallRecord,
  RhythmState,
} from '@luxy/shared';
import {
  defaultSleep,
  computeBackoffDelay,
  isMachineOnline,
  redact,
  LOCAL_CLI_PROVIDERS,
  buildDefaultCatalog,
  ModelRegistry,
  PROVIDER_IDS,
  PROVIDER_CALL_LOG_MESSAGE,
  DEFAULT_MACHINE_OFFLINE_SECONDS,
  INITIAL_RHYTHM,
  advanceRhythm,
  claimBounds,
  controlBounds,
  nextRhythmDelay,
  presenceCeilingMs,
} from '@luxy/shared';
import { GatewayClient } from './gateway-client.js';
import { EventQueue } from './event-queue.js';
import { OutcomeQueue } from './outcome-queue.js';
import { type AgentLogger, describeError } from './logger.js';
import { detectEnvironment, describeCapabilities } from './detect.js';
import { ClaudeCodeProvider } from './providers/claude.js';
import { CodexCliProvider } from './providers/codex.js';
import { HttpApiProvider, type BudgetStore } from './providers/http-provider.js';
import { FileBudgetStore } from './budget-store.js';
import { clearResolutionCache } from './resolve-executable.js';
import { runLocalTurn, type LocalTurnInput, type LocalTurnResult } from './local-turn.js';
import { runJob } from './job-runner.js';
import { worktreesDir, stateDir, logsDir } from './paths.js';
import { executeApproval, auditFilePath } from './approvals.js';

export const AGENT_VERSION = '0.1.0';

/** techo de espera del apagado: ni se cuelga ni corta el trabajo de inmediato */
const STOP_GRACE_MS = 15_000;

/**
 * cada cuanto vuelve a mirar el latido de compatibilidad cuando no hace falta.
 *
 * No cuesta ninguna peticion: solo relee si el gateway ya anuncia la ventana de
 * presencia, que es lo que le dice que puede seguir callado.
 */
const LEGACY_HEARTBEAT_IDLE_MS = 60_000;

/** lo que se le dice al usuario cuando el token de la maquina ya no vale */
const MACHINE_TOKEN_REJECTED_MESSAGE =
  'El token de la maquina no es valido o no se ha cargado. Vuelve a registrar la maquina.';

/** espera a la promesa con un techo. devuelve true si termino a tiempo */
async function withTimeout(promise: Promise<void> | null, ms: number): Promise<boolean> {
  if (promise === null) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<boolean>((resolveExpired) => {
    timer = setTimeout(() => resolveExpired(false), ms);
    timer.unref?.();
  });
  try {
    // un rechazo tambien cuenta como "termino": lo relevante es que ya no corre
    return await Promise.race([promise.then(() => true).catch(() => true), expired]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// el tipo vive en shared porque cruza IPC hasta el renderer; se reexporta para
// no romper a quien ya lo importaba desde aqui
export type { AgentStatus } from '@luxy/shared';

/**
 * configuracion del proveedor de una FAMILIA servida por una conexion.
 *
 * Esta fuera de la clase para poder probarla sin arrancar un agente: es el
 * unico sitio por el que el muestreo de una conexion llega al modelo de una
 * familia, y hasta que existio `modelSampling` no llegaba ninguno.
 *
 * `modelSampling` se añade SOLO si la conexion lo tiene. Sin el, el objeto es
 * clave por clave el de siempre, y el cuerpo de la peticion tambien.
 */
export function familyProviderConfig(
  family: string,
  connection: ConnectionProfile,
  preferred: ModelDefinition,
): HttpProviderConfig {
  return {
    id: family,
    displayName: preferred.displayName,
    baseUrl: connection.baseUrl,
    model: preferred.apiModel,
    // la clave ya viene del almacen cifrado, no de una variable
    apiKeyEnv: `connection:${connection.id}`,
    enabled: true,
    supportsStreaming: preferred.supportsStreaming,
    maxOutputTokens: preferred.maxOutputTokens,
    dailyBudget: preferred.limits.dailyBudget,
    // el tope por NUMERO de llamadas. Es el que protege cuando la pasarela
    // cobra una tarifa plana por peticion: contra esa, el presupuesto en dinero
    // no ve una llamada que devuelve 0 tokens
    dailyCallLimit: preferred.limits.dailyCalls,
    ...(connection.modelSampling === undefined ? {} : { modelSampling: connection.modelSampling }),
    // sus modelos son los del catalogo de fabrica: sin marca, su ficha decide
    // si tienen herramientas (`D-113`). Una entrada de `providers.http` no
    // pasa por aqui y solo tiene lo que se le marca
    catalogTools: true,
  };
}

/**
 * dependencias inyectables del agente.
 *
 * las carpetas son parametrizables porque el proceso de escritorio usa las rutas
 * de Electron, que no son las mismas que %LOCALAPPDATA%\Luxy.
 */
export interface LuxyAgentOptions {
  stateDirectory?: string;
  worktreesDirectory?: string;
  /** receptor de eventos en el proceso local; nunca debe lanzar */
  onEvent?: AgentEventSink;
  /** avisa cuando el trabajo actual ya libero por completo el agente */
  onIdle?: () => void;
  /**
   * costura para las pruebas de los bucles.
   *
   * Sin ella no habia forma de afirmar lo que resume el sondeo —que una vuelta
   * hace UNA peticion y no tres— porque el cliente se construia dentro del
   * constructor y el reloj y el azar se leian por dentro.
   */
  client?: GatewayClient;
  random?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/**
 * el agente. solo hace conexiones salientes https: no abre puertos ni expone
 * nada a internet.
 */
export class LuxyAgent {
  private readonly client: GatewayClient;
  private readonly queue: EventQueue;
  private readonly outcomes: OutcomeQueue;
  private readonly providers = new Map<ProviderId, ProviderExecution>();
  private readonly startedAt = new Date().toISOString();

  private readonly worktreesDirectory: string;
  /**
   * donde vive el estado local del agente.
   *
   * se guarda porque el presupuesto tambien se persiste ahi, y tiene que ser la
   * MISMA carpeta que usan las colas: el proceso de escritorio pasa las rutas
   * de Electron, y una prueba pasa una temporal. Resolverla otra vez con
   * `stateDir()` escribiria en la carpeta real del usuario desde una prueba.
   */
  private readonly stateDirectory: string;
  private readonly emitEvent: AgentEventSink;
  private readonly notifyIdle: () => void;
  /** inyectables para que las pruebas fijen el azar y el tiempo */
  private readonly random: () => number;
  private readonly sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;

  private running = false;
  private stopping = false;
  private lastHeartbeatAt: string | null = null;
  private gatewayConnected = false;
  private activeJob: ClaimedJob | null = null;
  private activeJobStartedAt: string | null = null;
  private activeAbort: AbortController | null = null;
  private availableProviders: ProviderId[] = [];
  /**
   * capacidades detectadas al arrancar.
   *
   * se reanuncian en el claim, y solo cuando cambian: antes solo se enviaban al
   * REGISTRAR la maquina, asi que el gateway seguia creyendo lo que era cierto
   * ese dia. Si despues configurabas una conexion de API, el gateway no se
   * enteraba nunca y rechazaba /deepseek por "no disponible", sustituyendolo
   * por claude. Viajaron un tiempo en el latido; hoy el latido es solo un
   * respaldo, asi que el canal es el claim.
   */
  private capabilities: MachineCapabilities | null = null;
  /**
   * las capacidades han cambiado y todavia no han llegado al gateway.
   *
   * Viajan en el claim, que sale miles de veces al dia, asi que no se mandan en
   * cada vuelta: son seis presencias de herramienta mas la lista de conexiones.
   * Se marca al detectarlas y se limpia solo cuando un claim con exito las ha
   * llevado, que es lo que hace que configurar una conexion llegue al gateway
   * sin reiniciar.
   */
  private capabilitiesDirty = true;
  /**
   * ventana de presencia que anuncia el gateway, y si la anuncia.
   *
   * Mientras no la anuncie, ese gateway todavia no refresca `last_seen_at` en
   * el claim y el latido degradado tiene que seguir latiendo: es lo que hace
   * que el orden de despliegue no importe.
   */
  private offlineAfterSeconds: number | null = null;
  private gatewayKnowsPresence = false;
  /** ritmo del claim en reposo y del control mientras hay trabajo */
  private claimRhythm: RhythmState = INITIAL_RHYTHM;
  private controlRhythm: RhythmState = INITIAL_RHYTHM;
  /** evita que dos caminos ejecuten la misma aprobacion a la vez */
  private approvalsRunning = false;
  /** el token ya se dio por invalido: no se repite el aviso en cada canal */
  private tokenRejected = false;
  /** promesa de los bucles; permite esperar el apagado de verdad */
  private loops: Promise<void> | null = null;
  /** promesa del trabajo en curso; stop() la espera en vez de dormir a ciegas */
  private activeJobPromise: Promise<void> | null = null;
  /**
   * resultados de aprobaciones pendientes de confirmar al gateway.
   *
   * si la accion local termina pero se corta la red, no se ejecuta otra vez:
   * se reenvia el mismo resultado hasta que el gateway lo consume.
   */
  private readonly approvalOutcomes = new Map<string, { ok: boolean; message: string }>();

  constructor(
    private readonly config: AgentConfig,
    private readonly logger: AgentLogger,
    private readonly providerKeys: Record<string, string> = {},
    options: LuxyAgentOptions = {},
  ) {
    this.client =
      options.client ??
      new GatewayClient({
        gatewayUrl: config.gatewayUrl,
        machineToken: config.machineToken,
      });
    this.random = options.random ?? Math.random;
    this.sleepFn = options.sleep ?? defaultSleep;
    const stateDirectory = options.stateDirectory ?? stateDir();
    this.stateDirectory = stateDirectory;
    this.queue = new EventQueue(this.client, {
      directory: stateDirectory,
      renewLeaseSeconds: config.leaseSeconds,
      onError: (error) => this.logger.debug('no se pudieron enviar eventos', describeError(error)),
    });
    this.outcomes = new OutcomeQueue(this.client, {
      directory: stateDirectory,
      onError: (error) =>
        this.logger.debug('no se pudo entregar un resultado final', describeError(error)),
    });
    this.worktreesDirectory = options.worktreesDirectory ?? worktreesDir();
    this.emitEvent = options.onEvent ?? ((): void => undefined);
    this.notifyIdle = options.onIdle ?? ((): void => undefined);
    mkdirSync(this.worktreesDirectory, { recursive: true });
  }

  /**
   * un receptor de eventos que lance no puede tumbar el agente: el consumidor
   * es la interfaz, y la interfaz no manda sobre la ejecucion de un trabajo.
   */
  private emit(event: AgentEvent): void {
    try {
      this.emitEvent(event);
    } catch {
      /* un consumidor roto no interrumpe el trabajo */
    }
  }

  private now(): string {
    return new Date().toISOString();
  }

  /**
   * arranca los bucles y devuelve el control en cuanto el agente esta corriendo.
   *
   * antes esta funcion no volvia nunca. el proceso de escritorio necesita
   * recuperar el control para pintar el estado, y la CLI espera con
   * waitUntilStopped().
   */
  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.stopping = false;

    this.logger.info(`Luxy arrancando como maquina "${this.config.machineName}"`);

    try {
      // 1. detectar herramientas y construir los proveedores
      await this.initializeProviders();

      // 2. comprobar que el gateway responde antes de nada
      await this.verifyGateway();
    } catch (error) {
      this.running = false;
      this.emit({
        type: 'agent.error',
        at: this.now(),
        message: redact(describeError(error).message),
      });
      throw error;
    }

    // 3. bucles independientes que se ejecutan en paralelo
    // el sondeo lleva la presencia y las aprobaciones; el latido solo queda
    // como respaldo contra un gateway que todavia no las trae
    this.loops = Promise.all([this.pollLoop(), this.flushLoop(), this.legacyHeartbeatLoop()]).then(
      () => undefined,
    );
    // un fallo de un bucle no debe quedar como rechazo sin capturar
    this.loops.catch((error) => {
      this.logger.error('un bucle del agente termino con error', describeError(error));
      this.emit({
        type: 'agent.error',
        at: this.now(),
        message: redact(describeError(error).message),
      });
    });

    this.emit({ type: 'agent.started', at: this.now() });
  }

  /** espera hasta que el agente se detenga. es lo que usa la CLI */
  async waitUntilStopped(): Promise<void> {
    await this.loops?.catch(() => undefined);
  }

  /**
   * ejecuta un turno privado en esta maquina, sin cola y sin gateway.
   *
   * Es el unico trabajo que no se reclama: llega por memoria desde el proceso
   * principal. Usa los mismos proveedores ya detectados y las mismas claves,
   * pero ni encola eventos ni persiste el resultado, asi que nada de este turno
   * llega a Supabase. Ver local-turn.ts.
   *
   * Exige el agente en marcha porque los proveedores se construyen al arrancar.
   */
  async runPrivateTurn(
    input: LocalTurnInput,
    signal: AbortSignal,
    onProgress: (type: string, message: string) => void,
  ): Promise<LocalTurnResult> {
    if (this.providers.size === 0) {
      throw new Error('el agente no tiene proveedores disponibles en esta maquina');
    }
    return runLocalTurn(input, signal, {
      config: this.config,
      logger: this.logger,
      getProvider: (id) => this.providers.get(id) ?? null,
      worktreesDirectory: this.worktreesDirectory,
      apiKeyFor: (connectionId) => this.providerKeys[`connection:${connectionId}`],
      onProgress,
    });
  }

  /** Claude Code y Codex, construidos y detectados con lo que hay instalado hoy */
  private async buildCliProviders(
    capabilities: MachineCapabilities,
  ): Promise<Map<ProviderId, ProviderExecution>> {
    const built = new Map<ProviderId, ProviderExecution>();
    // claude y codex usan la sesion local: nunca una api key
    if (this.config.providers.claude.enabled && capabilities.claude.available) {
      const claude = new ClaudeCodeProvider(this.config.providers.claude.model);
      await claude.detect();
      // solo avisa: un CLI sin sesion sigue registrado. La consulta puede no
      // existir o equivocarse en otra version, y cada turno que falle por esto
      // ya lo dice el con `failureReason: 'auth'`
      if (claude.getAuthenticated() === false) {
        this.logger.warn('claude: sin sesion iniciada; iniciala en Inicio > Cuentas');
      }
      built.set('claude', claude);
    }
    if (this.config.providers.codex.enabled && capabilities.codex.available) {
      const codex = new CodexCliProvider(this.config.providers.codex.model);
      await codex.detect();
      built.set('codex', codex);
    }
    return built;
  }

  /**
   * vuelve a detectar Claude Code y Codex sin reiniciar el agente (`D-115`).
   *
   * Sirve tras iniciar sesion o actualizar un CLI: sus flags se leen al
   * construir el proveedor y la ruta del ejecutable queda guardada. Los nuevos
   * se construyen ANTES de quitar los viejos, asi que nunca hay un hueco en el
   * que un turno no encuentre su proveedor; uno que ya este en marcha sigue
   * con el que tenia.
   */
  async refreshCliProviders(): Promise<void> {
    clearResolutionCache();
    const detection = await detectEnvironment([]);
    const fresh = await this.buildCliProviders(detection.capabilities);
    for (const id of LOCAL_CLI_PROVIDERS) {
      const provider = fresh.get(id);
      if (provider) this.providers.set(id, provider);
      else this.providers.delete(id);
    }

    const confirmed: ProviderId[] = this.availableProviders.filter(
      (id) => !LOCAL_CLI_PROVIDERS.includes(id as (typeof LOCAL_CLI_PROVIDERS)[number]),
    );
    for (const id of LOCAL_CLI_PROVIDERS) {
      const provider = fresh.get(id);
      if (provider && (await provider.detect()).available) confirmed.unshift(id);
    }
    this.availableProviders = confirmed;
    if (this.capabilities !== null) {
      this.capabilities = {
        ...this.capabilities,
        claude: detection.capabilities.claude,
        codex: detection.capabilities.codex,
      };
      // el siguiente claim las lleva: asi un CLI que aparece o desaparece llega
      // al gateway sin reiniciar el agente
      this.capabilitiesDirty = true;
    }
    this.logger.info(`CLI vueltos a detectar; disponibles: ${confirmed.join(', ') || 'ninguno'}`);
  }

  private async initializeProviders(): Promise<void> {
    this.logger.info('detectando herramientas locales');

    const enabledHttp = this.config.providers.http.filter(
      (provider) => provider.enabled && typeof this.providerKeys[provider.apiKeyEnv] === 'string',
    );

    const detection = await detectEnvironment(enabledHttp.map((provider) => provider.id));
    this.capabilities = detection.capabilities;
    for (const line of describeCapabilities(detection.capabilities)) {
      this.logger.info(line);
    }

    for (const [id, provider] of await this.buildCliProviders(detection.capabilities)) {
      this.providers.set(id, provider);
    }

    // el presupuesto se persiste: un limite «diario» que se reinicia al cerrar
    // la ventana no es un limite, y el contador de llamadas es lo unico que
    // protege contra una pasarela que cobra por peticion
    const budgetStore = new FileBudgetStore(this.stateDirectory, (error) => {
      this.logger.warn('no se pudo guardar el presupuesto del dia', describeError(error));
    });
    for (const providerConfig of enabledHttp) {
      this.providers.set(
        providerConfig.id as ProviderId,
        new HttpApiProvider(
          providerConfig,
          this.providerKeys[providerConfig.apiKeyEnv],
          budgetStore,
          undefined,
          (record) => this.logCallRecord(record),
        ),
      );
    }

    // una conexion sirve muchas familias: se registra un proveedor por familia
    // apuntando al mismo endpoint. El modelo concreto lo fija cada trabajo, asi
    // que basta con el predeterminado de la familia como valor de partida.
    for (const family of this.buildFamilyProviders(budgetStore)) {
      if (!this.providers.has(family.id)) this.providers.set(family.id, family.provider);
    }

    // solo se anuncian los proveedores que realmente respondieron a la deteccion
    const confirmed: ProviderId[] = [];
    for (const [id, provider] of this.providers) {
      const presence = await provider.detect();
      if (presence.available) confirmed.push(id);
      else this.logger.warn(`el proveedor "${id}" no quedo disponible`);
    }
    this.availableProviders = confirmed;

    // lo que se anuncia es lo que de verdad respondio a la deteccion, no lo que
    // habia escrito en la configuracion
    if (this.capabilities !== null) {
      this.capabilities = {
        ...this.capabilities,
        httpProviders: confirmed.filter(
          (id) => !LOCAL_CLI_PROVIDERS.includes(id as (typeof LOCAL_CLI_PROVIDERS)[number]),
        ),
      };
      // el siguiente claim las lleva: es lo que hace que configurar una
      // conexion de API llegue al gateway sin reiniciar
      this.capabilitiesDirty = true;
    }

    this.logger.info(
      `proveedores disponibles: ${confirmed.length > 0 ? confirmed.join(', ') : 'ninguno'}`,
    );
    if (confirmed.length === 0) {
      this.logger.warn(
        'ningun proveedor disponible: Luxy aceptara trabajos pero no podra ejecutarlos',
      );
    }
  }

  /**
   * una linea de registro POR LLAMADA al proveedor.
   *
   * POR QUE NO BASTABA LA DE SIEMPRE: hasta ahora solo se apuntaba una linea
   * por TURNO, y un turno puede costar tres llamadas. De las tres llamadas que
   * murieron vacias el 2026-09-14 no quedo constancia de nada —ni de por que,
   * ni de cuantos tokens se pagaron— y reconstruirlo obligo a cruzar una
   * captura de la factura con el reloj del log.
   *
   * Lo que entra aqui son CIFRAS, codigos y tamaños. Ni una palabra del prompt
   * ni de la respuesta: lo que se conversa en la boveda es privado, y el
   * logger ademas lo pasa todo por `redact()`.
   */
  private logCallRecord(record: ProviderCallRecord): void {
    // los campos van SUELTOS, no anidados: asi la pantalla de Sistema de Studio
    // los pinta uno a uno y un `grep` del archivo puede contarlos sin parsear
    this.logger.info(PROVIDER_CALL_LOG_MESSAGE, { ...record });
  }

  /**
   * proveedores derivados del catalogo de modelos.
   *
   * antes solo existian los tres de providers.http, escritos a mano en la
   * configuracion. Ahora cada familia del catalogo que tenga conexion con clave
   * se registra sola, que es lo que hace que /kimi o /kat lleguen a ejecutarse.
   */
  private buildFamilyProviders(
    budget: BudgetStore,
  ): { id: ProviderId; provider: HttpApiProvider }[] {
    const built: { id: ProviderId; provider: HttpApiProvider }[] = [];

    for (const connection of this.config.connections) {
      if (!connection.enabled) continue;
      const apiKey = this.providerKeys[`connection:${connection.id}`];
      if (typeof apiKey !== 'string' || apiKey.length === 0) continue;

      const registry = new ModelRegistry({
        connections: [connection],
        models: buildDefaultCatalog(connection.id),
      });

      for (const family of registry.listFamilies()) {
        // solo familias que son proveedores ejecutables del contrato
        if (!(PROVIDER_IDS as readonly string[]).includes(family)) continue;
        const preferred = registry.defaultForFamily(family);
        if (preferred === null || !preferred.enabled) continue;

        built.push({
          id: family as ProviderId,
          provider: new HttpApiProvider(
            familyProviderConfig(family, connection, preferred),
            apiKey,
            budget,
            undefined,
            (record) => this.logCallRecord(record),
          ),
        });
      }
    }
    return built;
  }

  private async verifyGateway(): Promise<void> {
    try {
      const health = await this.client.health();
      this.gatewayConnected = true;
      this.logger.info(`gateway accesible (configurado: ${health.configured})`);
      this.emit({ type: 'gateway.connected', at: this.now() });
    } catch (error) {
      this.gatewayConnected = false;
      this.logger.warn('no se pudo contactar con el gateway al arrancar', describeError(error));
      this.logger.warn('Luxy seguira reintentando en segundo plano');
      this.emit({
        type: 'gateway.disconnected',
        at: this.now(),
        message: redact(describeError(error).message),
      });
    }
  }

  // ---------------------------------------------------------------------------
  // estado de la conexion
  //
  // Todo esto lo sostenia el bucle de latido, que era el unico que lo escribia.
  // Al repartirse la presencia entre el claim y el control habria quedado
  // copiado en tres sitios, asi que vive aqui: estos dos metodos son los UNICOS
  // que mueven `gatewayConnected` y `lastHeartbeatAt`.
  // ---------------------------------------------------------------------------

  /** un contacto con el gateway que salio bien, venga del canal que venga */
  private markGatewayContact(): void {
    this.lastHeartbeatAt = new Date().toISOString();
    if (!this.gatewayConnected) {
      this.logger.info('conexion con el gateway restablecida');
      this.emit({ type: 'gateway.connected', at: this.now() });
    }
    this.gatewayConnected = true;
    this.emit({ type: 'heartbeat.updated', at: this.lastHeartbeatAt });
  }

  /**
   * un contacto que fallo. Devuelve true si el token ya no vale.
   *
   * `tolerateFirst` es para el canal que habla mientras un trabajo corre: ahi
   * un paquete perdido no debe pintar «sin conexion», asi que el primer fallo
   * seguido no cambia nada. Del segundo en adelante se comporta igual.
   */
  private markGatewayFailure(
    error: unknown,
    failures: number,
    options: { tolerateFirst?: boolean } = {},
  ): boolean {
    // un 401 no es un corte de red: el token no vale, y reintentar en bucle
    // solo esconde el problema. Se dice lo que hay que hacer.
    const status = (error as { status?: number }).status;
    if (status === 401 || status === 403) {
      // la conexion tambien baja. Sin esto, el canal que vigila un trabajo en
      // curso dejaba la bandeja y la pantalla diciendo «conectado» durante todo
      // el trabajo, con un token que ya no vale.
      const wasConnected = this.gatewayConnected;
      this.gatewayConnected = false;
      // se dice una sola vez: lo ven tres canales, y el que vigila un trabajo
      // en curso sigue intentandolo hasta que termina
      if (!this.tokenRejected) {
        this.tokenRejected = true;
        this.logger.error(MACHINE_TOKEN_REJECTED_MESSAGE, { status });
        this.emit({ type: 'agent.error', at: this.now(), message: MACHINE_TOKEN_REJECTED_MESSAGE });
      }
      if (wasConnected) {
        this.emit({
          type: 'gateway.disconnected',
          at: this.now(),
          message: redact(describeError(error).message),
        });
      }
      return true;
    }

    if (options.tolerateFirst === true && failures <= 1) return false;

    const wasConnected = this.gatewayConnected;
    this.gatewayConnected = false;
    if (wasConnected) {
      this.emit({
        type: 'gateway.disconnected',
        at: this.now(),
        message: redact(describeError(error).message),
      });
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // bucles
  // ---------------------------------------------------------------------------

  /**
   * latido de compatibilidad con un gateway que todavia no refresca la presencia.
   *
   * El claim y el control ya la refrescan, asi que en condiciones normales este
   * bucle no gasta ni una peticion. Sigue existiendo porque un agente nuevo
   * contra un gateway sin redesplegar no tendria quien escribiese
   * `last_seen_at`: la maquina desapareceria de la seleccion y los trabajos se
   * encolarian para siempre. La ausencia de `offlineAfterSeconds` en la
   * respuesta del claim es lo que delata ese caso.
   *
   * Mientras late lo hace al ritmo de siempre, y no mas despacio: la ventana de
   * presencia es la misma, asi que espaciarlo aqui haria parpadear la maquina.
   */
  private async legacyHeartbeatLoop(): Promise<void> {
    let failures = 0;
    while (!this.stopping) {
      if (this.gatewayKnowsPresence && this.claimCoversPresence()) {
        // el gateway ya se encarga y el sondeo llega a tiempo: solo se vuelve a
        // mirar de vez en cuando, sin gastar ninguna peticion
        await this.sleep(LEGACY_HEARTBEAT_IDLE_MS);
        continue;
      }

      try {
        await this.client.heartbeat({
          activeJobId: this.activeJob?.id ?? null,
          agentVersion: AGENT_VERSION,
          projects: Object.keys(this.config.projects),
          // sin esto el gateway se queda con las capacidades del registro y
          // nunca se entera de las conexiones que configures despues
          ...(this.capabilities === null ? {} : { capabilities: this.capabilities }),
        });
        failures = 0;
        this.markGatewayContact();
      } catch (error) {
        failures += 1;
        if (this.markGatewayFailure(error, failures)) {
          void this.stop('token de maquina invalido');
          return;
        }
        // solo se avisa las primeras veces, para no llenar el log en un corte largo
        if (failures <= 3) this.logger.warn('fallo el latido', describeError(error));
      }

      const delay =
        failures > 0
          ? computeBackoffDelay(
              failures - 1,
              { baseDelayMs: this.config.heartbeatIntervalMs, maxDelayMs: 60_000 },
              this.random,
            )
          : this.config.heartbeatIntervalMs;
      await this.sleep(delay);
    }
  }

  /** polling de trabajos. una maquina ejecuta como maximo maxConcurrentJobs */
  private async pollLoop(): Promise<void> {
    let failures = 0;
    while (!this.stopping) {
      // con un trabajo en curso no se reclama otro: ahi habla el control
      if (this.activeJob !== null) {
        await this.sleep(this.config.pollIntervalMs);
        continue;
      }

      try {
        // se reclama aunque no haya ningun proveedor disponible.
        //
        // Antes esa maquina dormia sin pedir nada y solo la veia el latido. Al
        // ser el claim el unico canal, callar aqui la dejaria invisible en
        // Studio justo en el estado en que hace falta verla para arreglarla.
        // Con la lista vacia el SQL no devuelve ningun trabajo, asi que
        // reclamar es inofensivo.
        const announcesCapabilities = this.capabilitiesDirty && this.capabilities !== null;
        // se guarda LO QUE SE ENVIA para poder comprobar despues que no ha
        // cambiado mientras volaba la peticion
        const sentCapabilities = announcesCapabilities ? this.capabilities : null;
        const claimed = await this.client.claimJob({
          supportedProviders: this.availableProviders,
          projects: Object.keys(this.config.projects),
          leaseSeconds: this.config.leaseSeconds,
          agentVersion: AGENT_VERSION,
          // no se mandan en cada vuelta: son seis presencias de herramienta mas
          // la lista de conexiones, y el claim sale miles de veces al dia
          ...(announcesCapabilities ? { capabilities: this.capabilities as MachineCapabilities } : {}),
        });
        const wasFailing = failures > 0;
        failures = 0;
        // solo se da por anunciado lo que de verdad viajo: si una deteccion
        // cambio las capacidades mientras volaba la peticion, siguen sucias y
        // las lleva el siguiente claim. `refreshCliProviders` construye un
        // objeto nuevo, asi que comparar la identidad basta.
        if (sentCapabilities !== null && this.capabilities === sentCapabilities) this.capabilitiesDirty = false;

        // la marca se rehace en CADA vuelta, no solo cuando llega: si el
        // gateway vuelve atras y deja de anunciar la ventana, el latido de
        // respaldo tiene que volver a encenderse solo
        this.offlineAfterSeconds = claimed.offlineAfterSeconds;
        this.gatewayKnowsPresence = claimed.offlineAfterSeconds !== null;
        this.markGatewayContact();

        const job = claimed.job;
        const hadApprovals = (claimed.approvals?.length ?? 0) > 0;
        // SIN await, igual que en el control y por el mismo motivo.
        //
        // `executeApproval` lanza git, y un push tiene cinco minutos de techo.
        // Esperarlo aqui dejaria a la maquina sin ningun canal durante todo ese
        // rato —en reposo el claim es el unico que refresca la presencia—, asi
        // que se marcaria como desconectada estando sana, y el lease del
        // trabajo que viniera en esa misma respuesta podria caducar antes de
        // empezar. La reentrada ya la corta `approvalsRunning`, y
        // `drainApprovals` no rechaza nunca: atrapa dentro.
        void this.drainApprovals(claimed.approvals);

        if (job) {
          // con trabajo se vuelve a reclamar sin dormir: una cola no espera
          this.claimRhythm = advanceRhythm(this.claimRhythm, 'activity');
          // se guarda la promesa para que stop() pueda esperarla de verdad
          this.activeJobPromise = this.executeJob(job);
          try {
            await this.activeJobPromise;
          } finally {
            this.activeJobPromise = null;
          }
        } else {
          // recuperarse de un corte tambien es actividad: tras volver, lo
          // primero que hay que hacer es preguntar deprisa
          this.claimRhythm = advanceRhythm(
            this.claimRhythm,
            hadApprovals || wasFailing ? 'activity' : 'quiet',
          );
          await this.sleep(this.nextClaimDelay());
        }
      } catch (error) {
        failures += 1;
        if (this.markGatewayFailure(error, failures)) {
          void this.stop('token de maquina invalido');
          return;
        }

        // un 422 al reclamar no es un corte de red: el gateway no entiende lo
        // que le mandamos, casi siempre porque esta desplegada una version
        // anterior que no conoce las familias de modelos nuevas. Reintentar en
        // bucle cada pocos segundos solo esconde el problema.
        const status = (error as { status?: number }).status;
        if (status === 422 && failures === 1) {
          const message =
            'El gateway rechaza la peticion del agente. Suele significar que el gateway ' +
            'desplegado es de una version anterior y no reconoce alguna familia de modelos. ' +
            'Vuelve a desplegar el gateway y aplica las migraciones pendientes.';
          this.logger.error(message, { status, providers: this.availableProviders.join(', ') });
          this.emit({ type: 'agent.error', at: this.now(), message });
        } else if (failures <= 3) {
          this.logger.warn('fallo consultando trabajos', describeError(error));
        }
        // el backoff arranca en `pollIntervalMs`, no en el techo del ritmo:
        // hacen falta varios fallos seguidos para separar dos intentos mas de
        // lo que dura la ventana de presencia
        await this.sleep(
          computeBackoffDelay(
            failures - 1,
            { baseDelayMs: this.config.pollIntervalMs, maxDelayMs: 60_000 },
            this.random,
          ),
        );
      }
    }
  }

  /**
   * el sondeo refresca la presencia lo bastante a menudo como para que el
   * latido de respaldo pueda callarse.
   *
   * `pollIntervalMs` es el SUELO del ritmo, y el esquema lo admite mayor que la
   * ventana de presencia. Cuando eso pasa, dos claims pueden separarse mas de
   * lo que dura la ventana y la maquina parpadearia a desconectada aunque el
   * gateway escriba `last_seen_at` en cada uno: ahi el latido tiene que seguir.
   */
  private claimCoversPresence(): boolean {
    const presenceWindow = this.offlineAfterSeconds ?? DEFAULT_MACHINE_OFFLINE_SECONDS;
    return this.config.pollIntervalMs <= presenceCeilingMs(presenceWindow);
  }

  /** espera de la siguiente vuelta del claim, segun el ritmo y la ventana */
  private nextClaimDelay(): number {
    const presenceWindow = this.offlineAfterSeconds ?? DEFAULT_MACHINE_OFFLINE_SECONDS;
    return nextRhythmDelay(
      this.claimRhythm,
      claimBounds(this.config.pollIntervalMs, presenceWindow),
      this.random,
    );
  }

  /** espera de la siguiente consulta de control mientras un trabajo corre */
  private nextControlDelay(): number {
    const presenceWindow = this.offlineAfterSeconds ?? DEFAULT_MACHINE_OFFLINE_SECONDS;
    return nextRhythmDelay(
      this.controlRhythm,
      controlBounds(presenceWindow, this.config.leaseSeconds),
      this.random,
    );
  }

  /**
   * ejecuta las aprobaciones que el usuario haya confirmado.
   *
   * el gateway solo devuelve las de trabajos de esta maquina, pero eso no
   * basta: las politicas del proyecto se vuelven a comprobar en executeApproval
   * antes de tocar nada. Que llegue una orden no significa que se pueda hacer.
   */
  private async drainApprovals(pending: PendingApproval[] | null): Promise<void> {
    // `null` es «el gateway no lo ha dicho», nunca «no hay ninguna».
    //
    // La poda de abajo es lo UNICO que evita volver a ejecutar un commit, y se
    // hace por AUSENCIA del identificador en la lista: tomar un silencio por
    // una lista vacia borraria la cache y repetiria el git.
    if (pending === null) return;

    // ahora la llaman dos caminos, el claim y el control, y executeApproval
    // toca git: dos a la vez ejecutarian la misma aprobacion
    if (this.approvalsRunning) return;
    this.approvalsRunning = true;

    try {
      const visible = new Set(pending.map((approval) => approval.approvalId));
      for (const approvalId of this.approvalOutcomes.keys()) {
        if (!visible.has(approvalId)) this.approvalOutcomes.delete(approvalId);
      }
      for (const approval of pending) {
        if (this.stopping) break;

        let cached = this.approvalOutcomes.get(approval.approvalId);
        if (cached === undefined) {
          const outcome = await executeApproval(
            {
              approvalId: approval.approvalId,
              jobId: approval.jobId,
              shortId: approval.shortId,
              action: approval.action,
              projectAlias: approval.projectAlias,
              worktreePath: approval.worktreePath,
              branch: approval.branch,
              message: approval.message ?? undefined,
              confirmedTwice: approval.confirmedTwice,
              source: approval.source,
              requestedBy: approval.requestedBy,
            },
            {
              config: this.config,
              worktreesDirectory: this.worktreesDirectory,
              auditFile: auditFilePath(logsDir()),
            },
          );

          cached = {
            ok: outcome.ok,
            message: outcome.message,
          };
          this.approvalOutcomes.set(approval.approvalId, cached);
          this.logger.info(`aprobacion ${approval.action} de ${approval.shortId}`, {
            ok: outcome.ok,
            deniedBy: outcome.deniedBy,
          });
          this.queue.push(
            approval.jobId,
            outcome.ok ? 'phase' : 'warning',
            `${approval.action}: ${outcome.message}`,
          );
          void this.queue.flush().catch(() => undefined);
          this.emit({
            type: 'approval.resolved',
            at: this.now(),
            jobId: approval.jobId,
            shortId: approval.shortId,
            action: approval.action,
            ok: outcome.ok,
            message: outcome.message,
          });
        }

        try {
          await this.client.completeApproval(approval.approvalId, cached.ok, cached.message);
          this.approvalOutcomes.delete(approval.approvalId);
        } catch {
          // la accion ya ocurrio: la siguiente respuesta reenvia el
          // resultado, nunca vuelve a tocar git ni convierte un exito en un
          // rechazo
        }
      }
    } catch (error) {
      this.logger.debug('fallo ejecutando una aprobacion', describeError(error));
    } finally {
      this.approvalsRunning = false;
    }
  }

  /** reenvia los eventos que quedaron pendientes por un corte de red */
  private async flushLoop(): Promise<void> {
    while (!this.stopping) {
      if (this.queue.size > 0) {
        await this.queue.flush().catch(() => undefined);
      }
      if (this.outcomes.size > 0) {
        await this.outcomes.flush().catch(() => undefined);
      }
      await this.sleep(2000);
    }
  }

  // ---------------------------------------------------------------------------
  // ejecucion de un trabajo
  // ---------------------------------------------------------------------------

  private async executeJob(job: ClaimedJob): Promise<void> {
    this.activeJob = job;
    this.activeJobStartedAt = new Date().toISOString();
    // cada trabajo empieza preguntando deprisa: quien acaba de lanzarlo es
    // quien lo cancela, y es al principio cuando eso pasa
    this.controlRhythm = INITIAL_RHYTHM;
    const abort = new AbortController();
    this.activeAbort = abort;

    this.logger.info(`ejecutando ${job.shortId}`, {
      provider: job.provider,
      project: job.projectAlias,
    });
    this.emit({
      type: 'job.claimed',
      at: this.activeJobStartedAt,
      jobId: job.id,
      shortId: job.shortId,
      provider: job.provider,
      projectAlias: job.projectAlias,
    });

    // vigilancia de cancelacion y renovacion del lease en paralelo
    const watcher = this.watchForCancellation(job, abort);

    try {
      const outcome = await runJob(job, abort.signal, {
        config: this.config,
        logger: this.logger,
        getProvider: (id) => this.providers.get(id) ?? null,
        emit: (type, message, metadata) => {
          this.queue.push(job.id, type, message, metadata);
          // los eventos se envian en cuanto se puede, sin bloquear la ejecucion
          void this.queue.flush().catch(() => undefined);
          // el mismo evento alimenta la interfaz local sin pasar por la red
          this.emitJobProgress(job, type, message);
        },
        worktreesDirectory: this.worktreesDirectory,
        downloadAttachment: () => this.client.downloadAttachment(job.id),
        apiKeyFor: (connectionId) => this.providerKeys[`connection:${connectionId}`],
      });

      // se vacia la cola antes de cerrar, para que el orden sea correcto. Si la
      // entrega que estaba en marcha fallo, lo que llego mientras tanto no se ha
      // intentado nunca, y tras el cierre el gateway ignora los eventos y
      // `forget` borra el resto: un intento propio antes de cerrar
      if (!(await this.queue.flush().catch(() => false))) {
        await this.queue.flush().catch(() => undefined);
      }

      switch (outcome.kind) {
        case 'completed':
          // se persiste ANTES de llamar al gateway. Si la red cae o el proceso
          // termina, flushLoop lo reenvia al volver a arrancar.
          this.outcomes.pushCompleted(job.id, outcome.result);
          await this.outcomes.flush();
          this.logger.info(`${job.shortId} terminado`, {
            filesChanged: outcome.result.filesChanged,
            testsFailed: outcome.result.testsFailed,
          });
          this.emit({
            type: 'job.completed',
            at: this.now(),
            jobId: job.id,
            shortId: job.shortId,
            summary: outcome.result.summary,
            filesChanged: outcome.result.filesChanged,
            testsPassed: outcome.result.testsPassed,
            testsFailed: outcome.result.testsFailed,
            durationMs: outcome.result.durationMs,
            worktreePath: outcome.result.worktreePath,
            branch: outcome.result.branch,
            projectAlias: job.projectAlias,
          });
          break;
        case 'failed': {
          const payload = {
            errorMessage: outcome.errorMessage,
            hasLocalChanges: outcome.hasLocalChanges,
            worktreePath: outcome.worktreePath,
            durationMs: outcome.durationMs,
            ...(outcome.executedModel === undefined
              ? {}
              : { executedModel: outcome.executedModel }),
          };
          this.outcomes.pushFailed(job.id, payload);
          await this.outcomes.flush();
          this.logger.warn(`${job.shortId} fallido`, { error: outcome.errorMessage });
          this.emit({
            type: 'job.failed',
            at: this.now(),
            jobId: job.id,
            shortId: job.shortId,
            errorMessage: outcome.errorMessage,
            worktreePath: outcome.worktreePath ?? null,
          });
          break;
        }
        case 'cancelled': {
          const payload = {
            modifiedFiles: outcome.modifiedFiles,
            worktreePath: outcome.worktreePath,
            durationMs: outcome.durationMs,
            // lo generado antes de parar viaja con la cancelacion (`P0.6d`)
            ...(outcome.partialText === undefined ? {} : { partialText: outcome.partialText }),
            ...(outcome.responseTermination === undefined
              ? {}
              : { responseTermination: outcome.responseTermination }),
            ...(outcome.executedModel === undefined
              ? {}
              : { executedModel: outcome.executedModel }),
          };
          this.outcomes.pushCancelled(job.id, payload);
          await this.outcomes.flush();
          this.logger.info(`${job.shortId} cancelado`, {
            modifiedFiles: outcome.modifiedFiles.length,
          });
          this.emit({
            type: 'job.cancelled',
            at: this.now(),
            jobId: job.id,
            shortId: job.shortId,
            modifiedFiles: outcome.modifiedFiles.length,
            worktreePath: outcome.worktreePath ?? null,
          });
          break;
        }
      }

      if (this.outcomes.has(job.id)) {
        this.logger.warn('el resultado final queda pendiente de reenvio', { jobId: job.id });
      }
      this.queue.forget(job.id);
    } catch (error) {
      this.logger.error('no se pudo cerrar el trabajo en el gateway', {
        jobId: job.id,
        ...describeError(error),
      });
    } finally {
      watcher.stop();
      this.activeJob = null;
      this.activeJobStartedAt = null;
      this.activeAbort = null;
      try {
        this.notifyIdle();
      } catch {
        /* una notificacion local rota no altera el resultado del trabajo */
      }
    }
  }

  /** traduce los eventos del runner al contrato que consume la interfaz local */
  private emitJobProgress(
    job: ClaimedJob,
    type: 'phase' | 'log' | 'provider_output' | 'test_result' | 'warning',
    message: string,
  ): void {
    const common = { at: this.now(), jobId: job.id, shortId: job.shortId, message };
    switch (type) {
      case 'phase':
        this.emit({ type: 'job.phase', ...common });
        break;
      case 'test_result':
        this.emit({ type: 'job.tests', ...common });
        break;
      case 'warning':
        this.emit({ type: 'job.warning', ...common });
        break;
      default:
        this.emit({ type: 'job.output', ...common });
        break;
    }
  }

  /**
   * consulta periodicamente si se pidio cancelar Y renueva el lease.
   *
   * la renovacion tiene que estar aqui, no en la cola de eventos: la cola no
   * envia nada cuando no hay eventos pendientes, asi que un modelo que tarda
   * minutos sin decir nada dejaba caducar el lease y el barrido del gateway
   * marcaba el trabajo como interrumpido mientras seguia vivo.
   */
  private watchForCancellation(job: ClaimedJob, abort: AbortController): { stop: () => void } {
    let stopped = false;

    const tick = async (): Promise<void> => {
      let failures = 0;
      let cancelSeen = false;

      // se pregunta ANTES de dormir: antes los primeros segundos de cada
      // trabajo no tenian ningun canal al gateway
      //
      // Y NO se sale al abortar. Mientras se desmonta una cancelacion —matar el
      // arbol, calcular diffs, reportar— el bucle de sondeo esta bloqueado
      // esperando el trabajo, asi que si el vigilante muriese aqui ese rato se
      // quedaria sin presencia y sin renovacion de lease.
      while (!stopped && !this.stopping) {
        try {
          const control = await this.client.getJobControl(job.id, this.config.leaseSeconds);
          failures = 0;
          this.markGatewayContact();

          // las aprobaciones llegan por aqui mientras el claim calla. Sin
          // await: un git lento no debe retrasar la renovacion del lease
          void this.drainApprovals(control.approvals ?? null);

          if (control.cancelRequested && !cancelSeen) {
            cancelSeen = true;
            this.logger.info(`cancelacion recibida para ${job.shortId}`);
            // esto propaga el AbortSignal y mata el arbol de procesos
            abort.abort();
          }
          this.controlRhythm = advanceRhythm(this.controlRhythm, cancelSeen ? 'activity' : 'quiet');
        } catch (error) {
          failures += 1;
          // un corte de red no debe cancelar el trabajo en curso: el fallo solo
          // mueve el estado de conexion, y con tolerancia al primero. Un token
          // rechazado tampoco lo para; lo recoge el sondeo al terminar.
          this.markGatewayFailure(error, failures, { tolerateFirst: true });
          this.logger.debug('no se pudo consultar el control del trabajo', describeError(error));
        }

        if (stopped || this.stopping) return;
        await this.sleep(this.nextControlDelay());
      }
    };

    void tick();
    return {
      stop: () => {
        stopped = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // estado y apagado
  // ---------------------------------------------------------------------------

  getStatus(): AgentStatus {
    return {
      machineName: this.config.machineName,
      gatewayConnected: this.gatewayConnected,
      lastHeartbeatAt: this.lastHeartbeatAt,
      activeJob: this.activeJob
        ? {
            shortId: this.activeJob.shortId,
            provider: this.activeJob.provider,
            projectAlias: this.activeJob.projectAlias,
            startedAt: this.activeJobStartedAt ?? this.startedAt,
          }
        : null,
      projects: Object.keys(this.config.projects),
      providers: this.availableProviders,
      // los cierres pendientes tambien son entregas de red; se muestran en el
      // mismo contador para que nunca queden invisibles en la interfaz.
      pendingEvents: this.queue.size + this.outcomes.size,
      startedAt: this.startedAt,
    };
  }

  /**
   * true si el ultimo contacto con el gateway cabe en su ventana de presencia.
   *
   * `lastHeartbeatAt` ya no significa «el ultimo latido» sino «el ultimo
   * contacto con el gateway», venga del claim, del control o del latido de
   * respaldo: es lo que de verdad significa para quien lo pinta. Y la ventana
   * es la que anuncia el gateway, no una constante local.
   */
  isOnline(): boolean {
    return isMachineOnline(
      { lastSeenAt: this.lastHeartbeatAt, enabled: true },
      new Date(),
      this.offlineAfterSeconds ?? DEFAULT_MACHINE_OFFLINE_SECONDS,
    );
  }

  /**
   * apagado limpio: cancela el trabajo activo conservando los cambios y
   * vacia la cola de eventos antes de salir.
   */
  async stop(reason = 'peticion de parada'): Promise<void> {
    if (this.stopping || !this.running) return;
    this.stopping = true;
    this.logger.info('deteniendo Luxy');

    if (this.activeAbort && this.activeJob) {
      this.logger.info(`interrumpiendo ${this.activeJob.shortId}; los cambios se conservan`);
      this.activeAbort.abort();
    }

    // se espera al trabajo en curso de verdad, con un techo para no colgar el
    // apagado si el proveedor ignora la cancelacion
    await withTimeout(this.activeJobPromise, STOP_GRACE_MS);
    // y despues a que los tres bucles vean stopping y salgan
    const loopsFinished = await withTimeout(this.loops, STOP_GRACE_MS);

    await this.queue.flush().catch(() => undefined);
    await this.outcomes.flush().catch(() => undefined);

    if (this.queue.size > 0 || this.outcomes.size > 0) {
      this.logger.warn(
        `quedan ${this.queue.size} eventos y ${this.outcomes.size} resultados sin enviar; ` +
          'se reenviaran al arrancar',
      );
    }

    this.running = false;
    if (loopsFinished) {
      this.loops = null;
      // stopping solo vuelve a false cuando los bucles han salido de verdad:
      // si se reseteara antes, un bucle superviviente seguiria girando. esto es
      // lo que permite "reiniciar agente" desde la bandeja.
      this.stopping = false;
    } else {
      this.logger.warn('los bucles no terminaron a tiempo; no se puede reutilizar esta instancia');
    }
    this.emit({ type: 'agent.stopped', at: this.now(), reason });
  }

  /** true si los bucles estan corriendo */
  get isRunning(): boolean {
    return this.running;
  }

  /** espera interrumpible por el apagado */
  private async sleep(ms: number): Promise<void> {
    const step = 250;
    let waited = 0;
    while (waited < ms && !this.stopping) {
      await this.sleepFn(Math.min(step, ms - waited)).catch(() => undefined);
      waited += step;
    }
  }
}

/** datos de la maquina para el registro */
export function buildMachineIdentity(): {
  hostname: string;
  platform: string;
  platformVersion: string;
  agentVersion: string;
} {
  return {
    hostname: hostname(),
    platform: platform(),
    platformVersion: release(),
    agentVersion: AGENT_VERSION,
  };
}
