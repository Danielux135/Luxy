// nombres de canal y de secreto.
//
// ESTE ARCHIVO NO PUEDE TENER DEPENDENCIAS EN TIEMPO DE EJECUCION.
//
// lo importa el preload, que corre con sandbox:true y por tanto solo dispone de
// contextBridge, ipcRenderer y unos pocos modulos de node. Un `import` de zod
// aqui hace que el preload falle entero con "module not found", y entonces
// window.luxy no existe y el renderer se queda en blanco. Los esquemas zod
// viven en ipc.ts, que solo cargan el main y el renderer.

/** canales de peticion/respuesta (renderer -> main) */
export const IPC_INVOKE = {
  appInfo: 'luxy:app:info',
  remoteViewerOpen: 'luxy:remote:viewer:open',
  agentStatus: 'luxy:agent:status',
  agentStart: 'luxy:agent:start',
  agentStop: 'luxy:agent:stop',
  agentRestart: 'luxy:agent:restart',
  logsTail: 'luxy:logs:tail',
  logsOpenFolder: 'luxy:logs:open-folder',
  artifactOpenFolder: 'luxy:artifact:open-folder',
  worktreeOpenFolder: 'luxy:worktree:open-folder',
  pickFolder: 'luxy:dialog:pick-folder',
  configGet: 'luxy:config:get',
  configSave: 'luxy:config:save',
  secretSet: 'luxy:secret:set',
  secretDelete: 'luxy:secret:delete',
  migrationScan: 'luxy:migration:scan',
  migrationImport: 'luxy:migration:import',
  migrationDeleteFile: 'luxy:migration:delete-file',
  toolsDetect: 'luxy:tools:detect',
  /** las cuentas de Claude Code y Codex, y su inicio de sesion (`D-115`) */
  cliAccountsStatus: 'luxy:cli-accounts:status',
  cliLoginStart: 'luxy:cli-accounts:login',
  cliLoginCode: 'luxy:cli-accounts:code',
  cliLoginCancel: 'luxy:cli-accounts:cancel',
  gatewayCheck: 'luxy:gateway:check',
  machineRegister: 'luxy:machine:register',
  connectionTest: 'luxy:connection:test',
  catalogRefresh: 'luxy:catalog:refresh',
  catalogRead: 'luxy:catalog:read',
  approvalResolve: 'luxy:approval:resolve',
  workspacePrepare: 'luxy:workspace:prepare',
  workspaceOpen: 'luxy:workspace:open',
  studioOptions: 'luxy:studio:options',
  studioJobCreate: 'luxy:studio:job:create',
  studioJobsList: 'luxy:studio:jobs:list',
  studioJobGet: 'luxy:studio:job:get',
  studioJobCancel: 'luxy:studio:job:cancel',
  studioJobFeedback: 'luxy:studio:job:feedback',
  studioConversationUpdate: 'luxy:studio:conversation:update',
  studioConversationDelete: 'luxy:studio:conversation:delete',
  trashOwner: 'luxy:vault:trash:owner',
  studioTrashList: 'luxy:studio:trash:list',
  studioTrashRestore: 'luxy:studio:trash:restore',
  studioJobAction: 'luxy:studio:job:action',
  vaultStatus: 'luxy:vault:status',
  vaultAccountRegister: 'luxy:vault:account:register',
  vaultAccountLogin: 'luxy:vault:account:login',
  vaultAccountLink: 'luxy:vault:account:link',
  vaultAccountLogout: 'luxy:vault:account:logout',
  vaultCreate: 'luxy:vault:create',
  vaultUnlock: 'luxy:vault:unlock',
  vaultLock: 'luxy:vault:lock',
  /** hay alguien delante de Privado: lo unico, ademas de esperar, que la mantiene abierta */
  vaultPresence: 'luxy:vault:presence',
  vaultChangePassword: 'luxy:vault:change-password',
  vaultDeviceUnlockSet: 'luxy:vault:device-unlock:set',
  vaultAutoLockSet: 'luxy:vault:auto-lock:set',
  vaultConversationList: 'luxy:vault:conversation:list',
  vaultConversationRead: 'luxy:vault:conversation:read',
  vaultConversationSend: 'luxy:vault:conversation:send',
  vaultConversationDelete: 'luxy:vault:conversation:delete',
  /**
   * borra lo que ella recuerda de un hilo, dejando el hilo entero.
   *
   * Va aparte de `vaultRecapUpdate`, que decide sobre la ficha RETROACTIVA: son
   * dos textos distintos, viven en dos almacenes distintos y solo uno viaja.
   */
  vaultConversationMemoryForget: 'luxy:vault:conversation:memory:forget',
  /**
   * la memoria de una enganchada, reescrita con la ficha (`D-108`): volver a la
   * de antes, o pedirla otra vez.
   */
  vaultMemoryRelinkDecide: 'luxy:vault:conversation:memory:relink',
  /**
   * lo que pasaria al enganchar o soltar esa conversacion, SIN hacerlo.
   *
   * La confirmacion no se enseña hasta tenerlo: su texto sale de aqui (`D-093`).
   */
  vaultConversationOwnerPreview: 'luxy:vault:conversation:owner:preview',
  /** engancha una conversacion sin personaje, o suelta un enganche propio (`D-103`) */
  vaultConversationOwnerSet: 'luxy:vault:conversation:owner:set',
  vaultMediaAttach: 'luxy:vault:media:attach',
  vaultCompatibility: 'luxy:vault:compatibility',
  vaultMemoryList: 'luxy:vault:memory:list',
  vaultMemoryRead: 'luxy:vault:memory:read',
  vaultMemoryExclude: 'luxy:vault:memory:exclude',
  vaultCatalogSync: 'luxy:vault:catalog:sync',
  /** apunta las promesas y los planes que quedaron pendientes entre los dos */
  vaultRelationSync: 'luxy:vault:relation:sync',
  /** lo apuntado, para repasarlo: la cita literal y a que turno apunta */
  vaultRelationList: 'luxy:vault:relation:list',
  /** la ultima palabra de Daniel sobre un pendiente; el extractor no la pisa */
  vaultRelationUpdate: 'luxy:vault:relation:update',
  /**
   * rellena hacia atras la memoria acumulativa de las conversaciones que nunca
   * la tuvieron. Ventana a ventana, y siempre por el CLI local
   */
  vaultRecapSync: 'luxy:vault:recap:sync',
  /**
   * lo rellenado, para poder LEERLO.
   *
   * No es un adorno: es la unica pantalla desde la que se puede leer la memoria
   * de una conversacion antes de que el modelo de pago la arrastre para siempre
   */
  vaultRecapList: 'luxy:vault:recap:list',
  /** la ultima palabra de Daniel: aprobar una, aprobarlas todas, o borrarla */
  vaultRecapUpdate: 'luxy:vault:recap:update',
  /** quien hace el trabajo de fondo de la boveda: solo Claude o Codex */
  vaultAuxiliaryGet: 'luxy:vault:auxiliary:get',
  vaultAuxiliarySet: 'luxy:vault:auxiliary:set',
  vaultCharacterInstructions: 'luxy:vault:character:instructions',
  vaultMediaList: 'luxy:vault:media:list',
  vaultMediaRead: 'luxy:vault:media:read',
  vaultMediaTrash: 'luxy:vault:media:trash',
  vaultMediaExport: 'luxy:vault:media:export',
  vaultMediaGenerate: 'luxy:vault:media:generate',
  /** corrige a mano el pie de foto de un medio ya guardado */
  vaultMediaCaption: 'luxy:vault:media:caption',
  /** se lo pide a un modelo que sepa mirar. Gasta una llamada */
  vaultMediaDescribe: 'luxy:vault:media:describe',
  /** reescribe en buen español un pie de foto ya escrito. No guarda nada */
  vaultMediaRewriteCaption: 'luxy:vault:media:rewrite-caption',
  /** cifras sobre todas las conversaciones de la boveda, nunca su contenido */
  vaultMemoryDiagnostics: 'luxy:vault:memory:diagnostics',
  vaultVisionProbe: 'luxy:vault:vision:probe',
  vaultCharacterCreate: 'luxy:vault:character:create',
  vaultCharacterList: 'luxy:vault:character:list',
  vaultCharacterForget: 'luxy:vault:character:forget',
  vaultCharacterImport: 'luxy:vault:character:import',
  vaultCharacterAvatar: 'luxy:vault:character:avatar',
  vaultMediaKeySet: 'luxy:vault:media-key:set',
  vaultMediaKeyDelete: 'luxy:vault:media-key:delete',
  /** clave de AI Horde, el proveedor de imagenes gratuito */
  vaultHordeKeySet: 'luxy:vault:horde-key:set',
  vaultHordeKeyDelete: 'luxy:vault:horde-key:delete',
  /** saldo de kudos y nombre de la cuenta del horde: dice que prioridad tienes */
  vaultHordeAccount: 'luxy:vault:horde:account',
  /** modelos que el horde sirve AHORA: los workers cambian cada pocos minutos */
  vaultHordeModels: 'luxy:vault:horde:models',
  /** guarda la receta de un personaje del horde. No llama a ninguna API */
  vaultHordeCharacterSave: 'luxy:vault:horde:character-save',
  /** cambia quien le hace las fotos a un personaje, sin tocar nada mas */
  vaultCharacterImageProvider: 'luxy:vault:character:image-provider',
  /** decide si ese personaje enseña el texto de la imagen antes de generarla */
  vaultCharacterImageReview: 'luxy:vault:character:image-review',
  /** decide si una escena con los dos se dibuja entera o solo con el personaje */
  vaultCharacterImageCast: 'luxy:vault:character:image-cast',
  /** enciende o apaga las notas de direccion contra la autocopia (`D-102`) */
  vaultCharacterReplyGuidance: 'luxy:vault:character:reply-guidance',
  vaultCharacterPendingPacing: 'luxy:vault:character:pending-pacing',
  /** enciende o apaga el resumen de sus dos ultimas conversaciones (`D-105`) */
  vaultCharacterRecentMemories: 'luxy:vault:character:recent-memories',
  /**
   * el intento de imagen que quedo esperando decision en esa conversacion.
   *
   * Existe para que la tarjeta reaparezca al reabrir Studio: el pendiente vive
   * cifrado en disco, asi que cerrar la ventana no es decir que no.
   */
  vaultImagePending: 'luxy:vault:image:pending',
  /** la decision sobre ese pendiente: mandarlo —con el texto que sea— o tirarlo */
  vaultImageCommit: 'luxy:vault:image:commit',
  /** cuanto costaria, preguntado en seco: valida la forma y no encola nada */
  vaultImageEstimate: 'luxy:vault:image:estimate',
  /** lo que se mando de verdad, para poder mirarlo despues de que falle */
  vaultImageAttempts: 'luxy:vault:image:attempts',
  vaultSync: 'luxy:vault:sync',
  /** cifras de cada conversacion de este equipo antes de sincronizar; no descifra nada */
  vaultSyncDiagnose: 'luxy:vault:sync:diagnose',
  /** renombra la boveda local sin cuenta para poder entrar en una; nunca borra */
  vaultLocalSetAside: 'luxy:vault:local:set-aside',
} as const;

/** canales de notificacion (main -> renderer) */
export const IPC_EVENT = {
  agentEvent: 'luxy:agent:event',
  /** la boveda se cerro; viaja el motivo, un enumerado cerrado, nada mas */
  vaultLocked: 'luxy:vault:locked',
  /**
   * como va la cola de AI Horde mientras se espera una imagen.
   *
   * Viajan SOLO contadores: puesto, segundos y cuantas peticiones tuyas hay en
   * cada estado. Ni el prompt, ni el personaje, ni la imagen.
   */
  hordeProgress: 'luxy:vault:horde:progress',
  /**
   * como va un inicio de sesion de un CLI. Viaja la fase, el enlace de la
   * pagina oficial y un texto de Luxy; nunca lo que imprimio el CLI
   */
  cliLoginUpdate: 'luxy:cli-accounts:login-update',
} as const;

export type IpcInvokeChannel = (typeof IPC_INVOKE)[keyof typeof IPC_INVOKE];

/**
 * canales del renderer OCULTO de captura.
 *
 * Van aparte de los de la interfaz a proposito: son dos ventanas con permisos
 * muy distintos y cruzar los canales significaria que la interfaz puede mandarle
 * ordenes al motor de captura.
 *
 * Estan aqui, y no en remote-host/capture-ipc.ts, porque los necesita el preload
 * de la ventana oculta y ese archivo importa zod: ver la cabecera de este
 * archivo.
 */
export const VIEWER_FILE_CHANNEL = {
  action: 'luxy-viewer-file',
  frame: 'luxy-viewer-file-frame',
  progress: 'luxy-viewer-file-progress',
} as const;

export const CAPTURE_CHANNEL = {
  /** main -> renderer oculto */
  toCapture: 'luxy:capture:to',
  /** renderer oculto -> main */
  fromCapture: 'luxy:capture:from',
  readNativeFrame: 'luxy:capture:read-native-frame',
  readNativeTexture: 'luxy:capture:read-native-texture',
} as const;

/**
 * nombres canonicos de los secretos.
 *
 * los usan los tres lados: el almacen cifrado para guardarlos, el main para
 * leerlos y el renderer para saber si estan configurados. El renderer solo
 * maneja el NOMBRE, nunca el valor.
 */
export const MACHINE_TOKEN_SECRET = 'machineToken';

/**
 * llave con la que el sistema operativo custodia la envoltura "recordar en
 * este equipo" de la boveda.
 *
 * Es un secreto que solo escribe y lee el proceso principal. Esta en
 * RESERVED_SECRET_NAMES para que nadie pueda apropiarselo declarando un
 * proveedor HTTP con este mismo apiKeyEnv: sobrescribirlo no lo revelaria,
 * pero dejaria la boveda sin poder abrirse con el desbloqueo rapido.
 */
export const VAULT_DEVICE_SECRET = 'VAULT_DEVICE_KEY';

/**
 * clave del proveedor de generacion de imagen y video.
 *
 * Reservada por el mismo motivo que la del equipo: la gestiona solo el proceso
 * principal, y nadie puede apropiarsela declarando un proveedor http con este
 * apiKeyEnv.
 */
export const VAULT_MEDIA_API_SECRET = 'VAULT_MEDIA_API_KEY';

/**
 * clave de AI Horde, el proveedor de imagenes gratuito.
 *
 * Va aparte de la del proveedor de pago y no la sustituye: son dos cuentas
 * distintas y un personaje pertenece a una sola de las dos. Reservada por el
 * mismo motivo que las demas.
 *
 * Se puede guardar la clave anonima `0000000000`, que funciona sin registrarse
 * pero con la prioridad mas baja de la red y —esto es lo que importa aqui— con
 * `shared` forzado a true: el horde dona esas imagenes a un conjunto de datos
 * publico. Por eso Luxy pide una clave propia, que es gratis y no exige tarjeta.
 */
export const VAULT_HORDE_API_SECRET = 'VAULT_HORDE_API_KEY';

/**
 * sesion abierta en la cuenta de la boveda.
 *
 * Es una credencial reutilizable contra el gateway, asi que vive en el almacen
 * cifrado del sistema y no en config.json. Reservada por el mismo motivo que
 * las otras dos: nadie puede apropiarsela declarando un proveedor http con este
 * apiKeyEnv.
 */
export const VAULT_SESSION_SECRET = 'VAULT_ACCOUNT_SESSION';

/** nombres que la interfaz no puede fijar ni reutilizar como apiKeyEnv */
export const RESERVED_SECRET_NAMES: readonly string[] = [
  VAULT_DEVICE_SECRET,
  VAULT_MEDIA_API_SECRET,
  VAULT_HORDE_API_SECRET,
  VAULT_SESSION_SECRET,
];

export function connectionSecretName(connectionId: string): string {
  return `connection:${connectionId}`;
}
