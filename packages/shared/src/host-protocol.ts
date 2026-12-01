// protocolo entre el proceso principal de Electron y el proceso del agente.
//
// el agente corre en un utilityProcess aparte, no dentro del main. razones:
// resolve-executable necesita un node.exe real, agent.start() gira bucles
// propios que no deben competir con la UI, y una excepcion del agente no puede
// llevarse por delante la ventana ni la bandeja.
//
// todo mensaje se valida con zod en ambos extremos: el borde entre procesos se
// trata igual que la entrada de telegram.
import { z } from 'zod';
import { agentEventSchema, agentHostStatusSchema } from './agent-events.js';
import { PROVIDER_FAILURE_REASONS, REASONING_EFFORTS } from './constants.js';
import { conversationMemorySchema, conversationMemoryStatusSchema, responseOutcomeSchema } from './schemas.js';

/** presupuesto de texto del canal local; no es la ventana de contexto del modelo. */
export const MAX_LOCAL_TURN_PROMPT_CHARS = 2_000_000;

/**
 * tope de imagenes en un turno privado.
 *
 * cuatro no es un numero magico: es lo que cabe sin convertir un turno en una
 * subida de archivos. Cada imagen paga tokens de entrada en cada vuelta de la
 * conversacion, asi que el limite protege el bolsillo, no solo la memoria.
 */
export const MAX_LOCAL_TURN_IMAGES = 4;

/**
 * tope de una imagen, en caracteres de base64 (~8 MB de texto).
 *
 * el mensaje cruza dos procesos por memoria; sin tope, un archivo suelto podia
 * llevarse la ventana por delante antes de que nadie validara nada.
 */
export const MAX_LOCAL_TURN_IMAGE_BASE64 = 8 * 1024 * 1024;

/**
 * una imagen adjunta a un turno privado.
 *
 * el base64 se exige PURO: si aqui entrase un `data:image/png;base64,...`
 * entero, quien compone la peticion generaria `data:...;base64,data:...` y el
 * proveedor devolveria un 400 que no señala a este punto. La forma del campo es
 * lo que impide ese fallo.
 */
const localTurnImageSchema = z.object({
  mimeType: z.string().regex(/^image\/[a-z0-9][a-z0-9.+-]{0,62}$/, 'tipo de imagen no valido'),
  base64: z
    .string()
    .min(1)
    .max(MAX_LOCAL_TURN_IMAGE_BASE64)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'el base64 debe ir sin el prefijo data:'),
  /**
   * la ruta del archivo, cuando existe sin cifrar en el disco.
   *
   * Solo la pone el banco de pruebas de vision, donde el usuario elige un
   * archivo suyo en un dialogo: ese archivo ya estaba ahi en claro. Para el
   * contenido de la boveda NO se manda, porque no hay ninguna copia en claro
   * que apuntar y crearla romperia la boveda.
   *
   * Sirve para Codex, que ve imagenes pero solo por ruta
   * (`codex exec -i, --image <FILE>...`).
   */
  path: z.string().min(1).max(4096).optional(),
});

/** mensajes del proceso principal hacia el agente */
export const hostRequestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), requestId: z.string() }),
  z.object({ type: z.literal('stop'), requestId: z.string(), reason: z.string().max(200) }),
  z.object({ type: z.literal('restart'), requestId: z.string() }),
  z.object({ type: z.literal('status'), requestId: z.string() }),
  /**
   * vuelve a detectar Claude Code y Codex sin reiniciar (`D-115`): tras
   * iniciar sesion o actualizar un CLI. Contesta con un 'ack' como 'status'
   */
  z.object({ type: z.literal('refresh_cli'), requestId: z.string() }),
  z.object({
    type: z.literal('prepare_worktree'),
    requestId: z.string(),
    projectAlias: z.string().min(1).max(64),
    label: z.string().trim().min(1).max(120),
  }),
  z.object({
    type: z.literal('configure'),
    requestId: z.string(),
    /** se valida con agentConfigSchema en el hijo; null = sin configurar */
    config: z.unknown(),
    /**
     * claves de API en claro. viajan solo por memoria entre dos procesos de
     * Luxy y NUNCA se escriben en un log ni se devuelven al renderer.
     */
    providerKeys: z.record(z.string().max(64), z.string().max(512)).default({}),
  }),
  z.object({
    type: z.literal('approval'),
    requestId: z.string(),
    /**
     * aprobacion pedida desde la interfaz de escritorio.
     *
     * el agente NO se fia de esto: vuelve a comprobar allowCommit, allowPush y
     * la doble confirmacion, y confina la ruta del worktree. Que la interfaz lo
     * pida no significa que se pueda hacer.
     */
    approval: z.object({
      jobId: z.string().max(64),
      shortId: z.string().max(32),
      action: z.enum(['commit', 'discard', 'push']),
      projectAlias: z.string().max(64),
      worktreePath: z.string().max(1024),
      branch: z.string().max(256),
      message: z.string().max(500).nullable().default(null),
      confirmedTwice: z.boolean().default(false),
    }),
  }),
  /**
   * ejecuta un turno de conversacion privada en esta maquina.
   *
   * Es el UNICO camino de trabajo que no pasa por la cola de Supabase, y existe
   * exactamente por eso: un turno privado no puede encolarse en un servidor que
   * no debe poder leerlo. El prompt viaja por memoria entre dos procesos de
   * Luxy, igual que ya hacen las claves de API en 'configure'.
   *
   * A cambio se pierde lo que da la cola: no hay lease, no hay reintento tras
   * un corte y no hay historial en el servidor. Si Luxy se cierra a media
   * respuesta, esa respuesta se pierde. Es el precio de que nadie mas la vea.
   */
  z.object({
    type: z.literal('run_local_turn'),
    requestId: z.string(),
    /** identificador local; NO es un id de trabajo del gateway */
    localTurnId: z.string().uuid(),
    provider: z.string().min(1).max(64),
    model: z.string().max(128).nullable().default(null),
    projectAlias: z.string().min(1).max(64),
    /** texto en claro. no se escribe en ningun log ni se devuelve al gateway */
    prompt: z.string().min(1).max(MAX_LOCAL_TURN_PROMPT_CHARS),
    /**
     * para que es el turno.
     *
     * `conversation` es un turno de roleplay y recibe el envoltorio de
     * personaje de `D-055`. `technical` es una tarea SOBRE un texto —catalogar
     * escenas, por ejemplo— y no debe encarnar a nadie: pedirle a quien esta
     * interpretando a alguien que ademas rellene un JSON estropea las dos cosas.
     */
    kind: z.enum(['conversation', 'technical']).default('conversation'),
    /**
     * imagenes que acompañan al prompt.
     *
     * opcional porque un turno de texto —que son casi todos— no manda ninguna,
     * y un agente anterior no sabria rellenar el campo. Vacio y ausente
     * significan lo mismo.
     */
    images: z.array(localTurnImageSchema).max(MAX_LOCAL_TURN_IMAGES).default([]),

    /**
     * cuanta salida pedirle al proveedor en este turno.
     *
     * Opcional: ausente significa el tope de la conexion, que es lo de
     * siempre. Lo manda quien sabe cuanto va a conservar de verdad. El tope
     * de 32.000 es holgado a proposito —no somos nosotros quien decide el
     * limite del modelo— pero cierra la puerta a un numero absurdo.
     */
    maxOutputTokens: z.number().int().min(64).max(32_000).optional(),

    /**
     * cuanto dejarle pensar en este turno.
     *
     * Opcional: ausente es lo que traiga el proveedor. Se valida contra la
     * lista cerrada porque esto cruza un limite de proceso —lo manda el
     * proceso principal de Electron y lo recibe el hijo— y ahi la regla es que
     * nada entra sin validar, por muy nuestro que sea quien lo manda.
     *
     * Cerrarlo aqui NO comprueba que el modelo elegido acepte ese esfuerzo:
     * eso depende del modelo y lo filtra quien pinta la lista.
     */
    effort: z.enum(REASONING_EFFORTS).optional(),
  }),
  z.object({
    type: z.literal('cancel_local_turn'),
    requestId: z.string(),
    localTurnId: z.string().uuid(),
  }),
  z.object({ type: z.literal('shutdown'), requestId: z.string() }),
]);

export type HostRequest = z.infer<typeof hostRequestSchema>;

/** mensajes del agente hacia el proceso principal */
export const hostResponseSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ready'),
    /**
     * huella del bundle del agente.
     *
     * existe porque una vez se regenero el instalador y no se reinstalo: la
     * aplicacion seguia ejecutando el agente antiguo y el fallo "arreglado"
     * reaparecia identico. Con esto se ve de un vistazo que build corre.
     */
    build: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('ack'),
    requestId: z.string(),
    ok: z.boolean(),
    error: z.string().nullable(),
    status: agentHostStatusSchema.nullable(),
    workspace: z
      .object({
        projectAlias: z.string().min(1).max(64),
        path: z.string().min(1).max(1024),
        branch: z.string().min(1).max(256),
      })
      .nullable()
      .default(null),
  }),
  z.object({ type: z.literal('event'), event: agentEventSchema }),
  /**
   * resultado de un turno privado.
   *
   * viaja aparte de 'ack' porque lleva el TEXTO de la respuesta, que en el
   * camino normal nunca sale del agente sin pasar por el gateway. Aqui es al
   * reves: es lo unico que debe llegar al proceso principal, y solo a el.
   */
  z.object({
    type: z.literal('local_turn'),
    requestId: z.string(),
    localTurnId: z.string(),
    outcome: z.enum(['completed', 'failed', 'cancelled']),
    responseOutcome: responseOutcomeSchema.nullable().optional(),
    text: z.string(),
    error: z.string().nullable(),
    executedModel: z.string().nullable(),
    durationMs: z.number().int().min(0),
    inputTokens: z.number().int().min(0).nullable(),
    outputTokens: z.number().int().min(0).nullable(),
    /**
     * la memoria del turno, YA separada de la respuesta.
     *
     * El job-runner quita el bloque `<LUXY_MEMORY>` del texto antes de
     * devolverlo, asi que buscarlo en `text` no encuentra nada: sin estos dos
     * campos la memoria acumulativa del camino privado no se guardaba nunca.
     * Opcionales para que un agente viejo siga hablando con un Studio nuevo.
     */
    memory: conversationMemorySchema.nullable().optional(),
    memoryStatus: conversationMemoryStatusSchema.nullable().optional(),
    /**
     * por que fallo el CLI, cuando el CLI lo dijo de forma estructurada.
     *
     * Solo viene con `outcome: 'failed'`. Existe para que el proceso principal
     * distinga «Claude Code no tiene la sesion iniciada» de una negativa o de
     * cualquier otro fallo SIN leer `error`, que es prosa para una persona.
     * Antes ese caso llegaba como `completed` con el mensaje de error del CLI
     * en `text`, y los trabajos de fondo lo contaban como una negativa.
     *
     * Opcional y anulable para que un agente viejo siga hablando con un Studio
     * nuevo; ausente y null significan «no se sabe».
     */
    failureReason: z.enum(PROVIDER_FAILURE_REASONS).nullable().optional(),
  }),
]);

export type HostResponse = z.infer<typeof hostResponseSchema>;
