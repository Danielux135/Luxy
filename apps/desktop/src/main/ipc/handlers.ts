// registro de los canales IPC.
//
// cada handler valida sus argumentos con zod antes de tocar nada y devuelve un
// resultado uniforme. Al renderer nunca le llega una traza ni un secreto: solo
// un mensaje pensado para leerse, y una pista de que hacer.
import { type BrowserWindow, dialog, ipcMain, safeStorage, shell, app } from 'electron';
import { readFileSync, existsSync, mkdirSync, realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { privatePromptReceipt } from '../../shared/private-prompt-receipt.js';
import {
  buildVaultPrompt,
  composeVaultPrompt,
  estimateTokens,
  measureVaultPrompt,
  VAULT_RECENT_TURNS,
  measureSelfCopy,
  selfCopyReferences,
  SELF_COPY_NGRAM,
  type SelfCopyMeasure,
  parseConversationMemoryResponse,
  PROFILE_PHOTO_LABEL,
  isProfilePhotoOf,
  imageDescriptionFor,
  imageTransportProblem,
  profilePhotoLine,
  parseVaultImageRequest,
  imageTurnOpensGate,
  asksForNewImage,
  VAULT_IMAGE_NEW_REQUEST_NOTICE,
  redact,
  type ConversationMemoryStatus,
  storedAgentConfigSchema,
  studioConversationDeleteRequestSchema,
  secretRegistry,
  buildCatalogPrompt,
  describeCatalogFailure,
  parseCatalogResponse,
  detectEvenSplit,
  CATALOG_MAX_TURNS,
  isPathInside,
  VAULT_IMAGE_NEGATIVE,
  imageKeyPlace,
  composeHordeImagePlan,
  composeXaviraImagePlan,
  imageAttemptSchema,
  planFromEdit,
  planToHordeRequest,
  vaultImagePlanSchema,
  type HordeImagePlan,
  type ImageAttempt,
  type ImageAttemptWarning,
  type VaultImageAttemptState,
  type VaultImageAttribution,
  type VaultImageMalformedReason,
  type VaultImagePlan,
  type VaultImagePlanEdit,
  type VaultImagePlanSource,
  DESCRIBE_MAX_OUTPUT_TOKENS,
  buildDescribePrompt,
  buildRewriteCaptionPrompt,
  parseDescribeResponse,
  parseRewriteResponse,
  splitReasoning,
  trimWithMark,
  imagePromptStyleFor,
  resolveAuxiliaryTarget,
  chooseConversationMemory,
  effectiveSealedMemory,
  relinkApplies,
  relinkPhase,
  recapCoverage,
  formatConversationMemory,
  civilDayLabel,
  condenseRecentMemories,
  memoryCapsFor,
  repairSlicedMemory,
  DEFAULT_AUXILIARY_PROVIDER,
  isLocalCliProvider,
  RECENT_MEMORIES_COUNT,
  RECENT_MEMORIES_FORMAT,
  RELATION_WINDOW_TURNS,
  type ConversationMemory,
  type ConversationOwner,
  type LocalCliProvider,
  type RecentMemoryEntry,
  type RecentMemoryItem,
  type RecentPhrase,
  type ChosenMemory,
  type MemoryRelinkEntry,
  type RecapCoverage,
  type RecapTurnRef,
  type RelationNote,
} from '@luxy/shared';
import type { RemoteViewerLauncher } from '../remote-viewer-launcher.js';
import { detectEnvironment } from '@luxy/agent/dist/detect.js';
import { readCliAccountStatus, startCliLogin } from '@luxy/agent/dist/cli-account.js';
import { GatewayClient } from '@luxy/agent/dist/gateway-client.js';
import { studioClient } from '../studio-client.js';
import { localWorksiteDetail } from '../worksite-detail.js';
import { buildMachineIdentity } from '@luxy/agent/dist/agent.js';
import { worktreesDir } from '@luxy/agent/dist/paths.js';
import type { StoredAgentConfig } from '@luxy/shared';
import {
  IPC_INVOKE,
  artifactOpenFolderArgsSchema,
  worktreeOpenFolderArgsSchema,
  catalogRefreshArgsSchema,
  configSaveArgsSchema,
  emptyArgsSchema,
  logsTailArgsSchema,
  migrationDeleteFileArgsSchema,
  migrationImportArgsSchema,
  connectionTestArgsSchema,
  approvalResolveArgsSchema,
  workspacePrepareArgsSchema,
  workspaceOpenArgsSchema,
  studioJobCreateArgsSchema,
  studioJobFeedbackArgsSchema,
  studioConversationUpdateArgsSchema,
  studioTrashListArgsSchema,
  studioTrashRestoreArgsSchema,
  studioJobActionArgsSchema,
  studioJobIdArgsSchema,
  studioReviewArgsSchema,
  studioJobsListArgsSchema,
  gatewayCheckArgsSchema,
  remoteViewerOpenArgsSchema,
  cliAccountsStatusArgsSchema,
  cliLoginCodeArgsSchema,
  cliLoginStartArgsSchema,
  machineRegisterArgsSchema,
  pickFolderArgsSchema,
  secretDeleteArgsSchema,
  secretSetArgsSchema,
  stopAgentArgsSchema,
  vaultChangePasswordArgsSchema,
  vaultAutoLockSetArgsSchema,
  vaultConversationIdArgsSchema,
  vaultConversationSendArgsSchema,
  vaultCatalogSyncArgsSchema,
  vaultCompatibilityArgsSchema,
  VAULT_COMPATIBILITY_REPLY_CHARS,
  VAULT_COMPATIBILITY_TRIM_MARK,
  type vaultCompatibilityReplySchema,
  vaultMemoryExcludeArgsSchema,
  vaultMemoryReadArgsSchema,
  vaultMediaAttachArgsSchema,
  vaultMediaListArgsSchema,
  vaultMediaReadArgsSchema,
  vaultMediaTrashArgsSchema,
  vaultMediaGenerateArgsSchema,
  vaultImageAttemptsArgsSchema,
  vaultImageCommitArgsSchema,
  vaultImageEstimateArgsSchema,
  vaultImagePendingArgsSchema,
  vaultMediaCaptionArgsSchema,
  vaultMediaDescribeArgsSchema,
  vaultMediaRewriteCaptionArgsSchema,
  vaultMemoryDiagnosticsArgsSchema,
  vaultRelationSyncArgsSchema,
  vaultRelationUpdateArgsSchema,
  vaultRecapSyncArgsSchema,
  vaultRecapUpdateArgsSchema,
  vaultAuxiliaryGetArgsSchema,
  vaultAuxiliarySetArgsSchema,
  vaultVisionProbeArgsSchema,
  vaultCharacterCreateArgsSchema,
  vaultCharacterForgetArgsSchema,
  vaultCharacterImportArgsSchema,
  VAULT_PREVIEW_MAX_BYTES,
  vaultAccountArgsSchema,
  vaultAccountLoginArgsSchema,
  vaultMediaKeyArgsSchema,
  vaultHordeKeyArgsSchema,
  vaultHordeCharacterSaveArgsSchema,
  vaultCharacterProviderArgsSchema,
  vaultCharacterImageReviewArgsSchema,
  vaultCharacterImageCastArgsSchema,
  vaultCharacterReplyGuidanceArgsSchema,
  vaultCharacterPendingPacingArgsSchema,
  vaultCharacterRecentMemoriesArgsSchema,
  vaultConversationOwnerPreviewArgsSchema,
  vaultConversationOwnerSetArgsSchema,
  vaultMemoryRelinkDecideArgsSchema,
  type VaultConversationOwnerPreview,
  type VaultConversationOwnerView,
  vaultDeviceUnlockSetArgsSchema,
  vaultPasswordArgsSchema,
  vaultUnlockArgsSchema,
  vaultSyncArgsSchema,
  type vaultStatusSchema,
  type vaultRecapListResultSchema,
  type vaultConversationSendResultSchema,
  type IpcResult,
} from '../../shared/ipc.js';
import type { AgentController } from '../agent-controller.js';
import {
  isSecretNameAllowedForConfig,
  secretsToInvalidateForConfigChange,
  type ConfigStore,
} from '../config-store.js';
import type { SecretStore } from '../secure-storage.js';
import { VaultError, type VaultService } from '../vault/vault-service.js';
import { StudioTrash } from '../vault/studio-trash.js';
import { exportVaultAttachment } from '../vault/export-attachment.js';
import { ContentTrash } from '../vault/content-trash.js';
import { listTrashPage } from '../vault/trash-page.js';
import { checkTrashOwner, type TrashContext } from '../vault/trash-session.js';
import { recoverConfigItems, removedConfigItems } from '../vault/config-trash.js';
import { restoreWorktree, trashWorktree } from '../vault/worktree-trash.js';
import { restorePrivateContent, savePrivateContent, trashConversationId, type PrivateContentKind } from '../vault/private-trash-content.js';
import { isDeepStrictEqual } from 'node:util';
import type { VaultAccountManager } from '../vault/account-manager.js';
import type { VaultCharacter, VaultCharacterStore } from '../vault/character-store.js';
import type { PrivateConversationStore } from '../vault/conversation-store.js';
import type { ConversationOwnerStore } from '../vault/conversation-owner-store.js';
import type { MemoryRelinkStore } from '../vault/memory-relink-store.js';
import { MemoryRelink } from '../vault/memory-relink.js';
import { measureRecentEcho, type RecentEcho } from '../vault/recent-echo.js';
import type { PrivateMediaStore } from '../vault/media-store.js';
import { SyncCoordinator } from '../vault/sync-coordinator.js';
import type { SyncStateStore } from '../vault/sync-state-store.js';
import type { SyncTrashHolds } from '../vault/sync-trash-holds.js';
import type { SyncDeletedStore } from '../vault/sync-deleted-store.js';
import type { SyncAnchorStore } from '../vault/sync-anchor-store.js';
import { randomUUID } from 'node:crypto';
import {
  MACHINE_TOKEN_SECRET,
  RESERVED_SECRET_NAMES,
  VAULT_HORDE_API_SECRET,
  VAULT_MEDIA_API_SECRET,
  connectionSecretName,
  type VaultImageTurnState,
} from '../../shared/ipc.js';
import {
  XaviraError,
  awaitGeneration,
  createCharacter,
  downloadOutput,
  generateImage,
  generateVideo,
} from '@luxy/agent/dist/providers/xavira.js';
import {
  ANONYMOUS_API_KEY,
  HORDE_BASE_URL,
  HordeError,
  awaitImage,
  downloadImage,
  estimateKudos,
  findUser,
  isAnonymousKey,
  listImageModels,
  submitImage,
} from '@luxy/agent/dist/providers/horde.js';
import { deleteMigratedFile, inspectEnvFile, readEnvSecrets } from '../migration.js';
import { createCatalogRefresher } from '../catalog-refresh.js';
import { readCatalogSnapshot, writeCatalogSnapshot } from '../catalog-store.js';
import { resolveWorktreeDirectory } from '../worktree-directory.js';
import {
  imageBlockReason,
  type ImageBlockReason,
} from '../../shared/vault-image-capability.js';
import { classifyReply } from '../../shared/refusal.js';
import {
  worthReporting,
  type HordeQueueProgress,
} from '../../shared/horde-progress.js';
import { IPC_EVENT } from '../../shared/channels.js';
import { CliAccountsService } from '../cli-accounts.js';

/**
 * el inicio de sesion de los CLI en curso, para cortarlo al cerrar Luxy: un
 * `claude auth login` esperando un codigo no se queda vivo sin ventana
 */
let cliAccounts: CliAccountsService | null = null;
import { mergeLogLines } from '../../shared/log-merge.js';
import {
  IMAGE_EXTENSIONS,
  attachmentMimeTypeFor,
  VIDEO_EXTENSIONS,
  isKnownImage,
  sniffImageType,
  mimeTypeFor,
} from '../../shared/media-types.js';
import type { PrivateMemory } from '../vault/private-memory.js';
import type { MemoryPreferences } from '../vault/memory-preferences.js';
import type { CatalogStore } from '../vault/catalog-store.js';
import type { RelationStore } from '../vault/relation-store.js';
import type { RecapStore } from '../vault/recap-store.js';
import type { ImageAttemptPatch, ImageAttemptStore } from '../vault/image-attempt-store.js';
import { RelationSync, createAuxiliaryLane, cursorMatchesOwner } from '../vault/relation-sync.js';
import {
  AuxiliaryCooldown,
  LaunchPermit,
  isProcessFailure,
  normalizeLaunch,
  noteVisibleTurn,
  processFailureLabel,
  processSubject,
  type Launch,
  type ProcessFailureLabel,
  type ProcessFailureVerdict,
} from '../vault/auxiliary-cooldown.js';
import { RecapSync } from '../vault/recap-sync.js';
import {
  decideRelation,
  listRelationsForReview,
  type RelationReviewItem,
} from '../vault/relation-review.js';
import { buildRecall } from '../vault/recall.js';
import { diagnoseMemory, type DiagnosticMessage } from '../vault/memory-diagnostics.js';
import { diagnoseRelations } from '../vault/relation-diagnostics.js';
import {
  PENDING_BLOCK_EVERY,
  isLiveNote,
  selectPendingForTurn,
  type PendingSelection,
} from '../vault/relation-selection.js';
import { matchesNote, quoteStems, type CharacterReply } from '../vault/relation.js';
import { memoryOfTurn } from '../vault/turn-memory.js';

/**
 * que decirle al usuario cuando la imagen que pidio el modelo no se puede
 * generar. Cada motivo se arregla en un sitio distinto, asi que cada uno tiene
 * su frase: la anterior mandaba a Conexiones incluso cuando la clave estaba
 * bien y lo que fallaba era el identificador del personaje.
 */
function imageBlockMessage(reason: ImageBlockReason, provider: 'xavira' | 'horde'): string {
  switch (reason) {
    case 'sin-personaje':
      return 'elige un personaje para esta conversacion antes de pedir imagenes';
    case 'personaje-desconocido':
      return 'el personaje de esta conversacion no esta en la boveda de este equipo: dalo de alta con su identificador o elige otro';
    case 'sin-clave':
      // dos proveedores, dos sitios distintos donde arreglarlo. Mandar al de
      // pago a quien usa el gratuito es exactamente el fallo que este mensaje
      // existe para no repetir
      return provider === 'horde'
        ? `falta la clave de AI Horde: se saca gratis en aihorde.net y se guarda ${imageKeyPlace('horde')}`
        : `falta la clave de Xavira: se guarda ${imageKeyPlace('xavira')}`;
  }
}

/**
 * por que ya no se puede decidir sobre ese intento.
 *
 * Cada estado tiene su frase porque cada uno se arregla de una manera
 * distinta, y porque un «no se puede» a secas sobre una imagen que ella ofrecio
 * hace media hora no dice si se mando, si se tiro o si dejo de valer. El unico
 * que no es un error del usuario es `superseded`: ahi el sistema decidio por el
 * cuando llego un mensaje nuevo, y hay que decirlo con esas palabras.
 */
function settledAttemptMessage(state: VaultImageAttemptState): {
  message: string;
  hint: string | null;
} {
  switch (state) {
    case 'superseded':
      return {
        message: 'esa peticion de imagen dejo de valer al mandar un mensaje nuevo',
        hint: 'pidesela otra vez en la conversacion y decide sobre la nueva',
      };
    case 'discarded':
      return { message: 'esa imagen ya se descarto', hint: null };
    case 'sent':
      return {
        message: 'esa imagen ya se mando al proveedor',
        hint: 'espera a que termine antes de volver a pulsar',
      };
    case 'ok':
      return { message: 'esa imagen ya se genero', hint: null };
    case 'failed':
      return {
        message: 'ese intento ya se mando y fallo',
        hint: 'pidesela otra vez: un intento fallido no se reenvia, se compone uno nuevo',
      };
    case 'malformed':
      return {
        message: 'ese intento no llego a componer ningun texto',
        hint: 'el bloque de imagen llego cortado o mal escrito; pidesela otra vez',
      };
    case 'pending':
      // no lo alcanza nadie: es el unico estado sobre el que SI se decide
      return { message: 'esa imagen sigue esperando decision', hint: null };
  }
}

// las extensiones admitidas y el mapa de tipos viven en `shared/media-types`:
// aqui no se pueden probar, y no probarlas fue justo el fallo

export interface HandlerContext {
  remoteViewer: Pick<RemoteViewerLauncher, 'open'>;
  controller: AgentController;
  configStore: ConfigStore;
  secretStore: SecretStore;
  logsDirectory: string;
  /**
   * boveda privada.
   *
   * el contexto guarda el SERVICIO, no la llave. Ningun handler puede sacar
   * material criptografico: lo unico que devuelven es `status()`.
   */
  vault: VaultService;
  /**
   * cuenta de la boveda: sesion contra el gateway y origen de la llave maestra
   * en un equipo nuevo. Guarda el token de sesion; no lo entrega al renderer.
   */
  accounts: VaultAccountManager;
  /**
   * personajes del proveedor de imagenes.
   *
   * Crear uno cuesta creditos y su identificador solo se devuelve una vez: se
   * guarda aqui en cuanto llega, porque la API no tiene forma de listarlos.
   */
  characters: VaultCharacterStore;
  /** conversaciones privadas cifradas en disco */
  privateConversations: PrivateConversationStore;
  /**
   * los enganches de conversacion a personaje, cifrados y solo en este equipo
   * (`D-103`). Se LEEN a traves de `privateConversations.owner()`; aqui solo se
   * escriben y se borran.
   */
  conversationOwners: Pick<ConversationOwnerStore, 'append' | 'removeConversation' | 'trashRows' | 'restoreRows'>;
  /**
   * la memoria de las conversaciones enganchadas, reescrita con la ficha de su
   * personaje (`D-108`), cifrada y solo en este equipo. Opcional: sin el, la
   * memoria efectiva es la sellada de siempre y nada se reescribe, que es lo que
   * habia antes.
   */
  memoryRelinks?: Pick<MemoryRelinkStore, 'all' | 'forConversation' | 'replace' | 'removeConversation' | 'trashRow'> &
    // la recuperacion de una sola vez de `INV-FONDO-001`; un almacen falso de
    // prueba puede no tenerla
    Partial<Pick<MemoryRelinkStore, 'recoverProcessFailures' | 'purgeSyncedMemory'>>;
  /**
   * memoria episodica: indice de busqueda y episodios sobre esos turnos.
   *
   * Se construye sola en la primera busqueda y se vacia sola al cerrar la
   * boveda; aqui solo se usa y se invalida cuando el historial cambia.
   */
  privateMemory: PrivateMemory;
  /** que conversaciones quedan fuera del banco de recuerdos */
  memoryPreferences: MemoryPreferences;
  /** escenas catalogadas por un modelo, cifradas */
  catalogs: CatalogStore;
  /** promesas y planes pendientes entre los dos, cifrados */
  relations: RelationStore;
  /**
   * memoria acumulativa generada hacia atras, cifrada.
   *
   * Vive FUERA de los `.jsonl` sellados: no hay API para reescribir un registro
   * y una memoria mal escrita ahi dentro apaga la lista entera de Privado. Lo
   * que guarda solo llega a un prompt cuando la conversacion NO tiene memoria
   * propia, porque la sellada gana siempre.
   */
  recaps: RecapStore;
  /**
   * lo que se mando —o se iba a mandar— al proveedor de imagenes, cifrado.
   *
   * Un archivo por conversacion y bajo la subclave de ESA conversacion, porque
   * dentro hay texto verbatim de escena: la misma sensibilidad que sus turnos,
   * no la de un resumen derivado. Por eso se borra con ella.
   */
  imageAttempts: ImageAttemptStore;
  /** imagenes y videos privados, cifrados en disco */
  privateMedia: PrivateMediaStore;
  /**
   * lo que la sincronizacion guarda de ESTE equipo (`SYNC-F1-05`): su estado
   * sellado, sin contenido, y las conversaciones borradas aqui, sin sellar.
   *
   * Opcional solo para los dobles de las pruebas que no sincronizan: sin el no
   * hay sincronizacion, ni lapida al borrar, ni guardia de replica. `index.ts`
   * lo pasa siempre, y `index-wiring.test.ts` lo vigila.
   */
  syncLedger?: {
    trashHolds?: SyncTrashHolds;
    state: SyncStateStore;
    deleted: SyncDeletedStore;
    /**
     * el papel de este equipo, sin sellar: una replica lo es desde que entra en
     * la cuenta y no deja de serlo si el estado sellado se pierde (F1-R1-01)
     */
    anchor: SyncAnchorStore;
    /** solo para las pruebas: el gateway falso */
    fetchImpl?: typeof fetch;
  };
  /** raiz de los artefactos generados; se abre, nunca se sirve por HTTP */
  artifactsDirectory: string;
  /** raiz local a la que deben pertenecer los worktrees que se abran */
  worktreesDirectory: string;
  /** donde se guarda el catalogo real leido de cada pasarela */
  catalogDirectory: string;
  /** archivos en claro donde pueden quedar secretos de versiones anteriores */
  migrationCandidateFiles: string[];
  getMainWindow: () => BrowserWindow | null;
  /** el proceso de escritorio enlaza su documento superior al registrar los canales. */
  trustStudioSender?: (event: Electron.IpcMainInvokeEvent) => boolean;
  log: (message: string, fields?: Record<string, unknown>) => void;
  /** vuelve a cargar configuracion y secretos y se los pasa al agente */
  reconfigureAgent: () => Promise<void>;
}

type VaultConversationSendResult = z.infer<typeof vaultConversationSendResultSchema>;
type RecapListRow = z.infer<typeof vaultRecapListResultSchema>['rows'][number];

/**
 * hasta donde llego un turno privado.
 *
 * Lo lee el envio cuando la boveda se cierra a mitad —Win+L sin nada en camino,
 * suspender, la X—: sin saber si el mensaje del usuario y la respuesta llegaron
 * a guardarse, no se puede dejar la conversacion entera ni decirle la verdad.
 */
interface PrivateTurnProgress {
  verifySourceSession?: () => void;
  sourceReceipt?: VaultConversationSendResult['sourceReceipt'];
  /** hay en disco un mensaje suyo sin contestar que retirar */
  userTurnWritten: boolean;
  /**
   * el registro de ese mensaje. Retirar pide este `recordId` y no «la ultima
   * linea»: sin la llave no se puede mirar el rol, y detras puede haber quedado
   * otra (revision del 28/09)
   */
  userRecordId: string | null;
  /** el propio turno ya lo retiro: el corte no retira nada mas, pero lo cuenta */
  userTurnRetired: boolean;
  /**
   * su texto ya esta guardado y lo que queda es la imagen del turno.
   *
   * La pone el envio: cambia su espera `reply` por una `turn-image` si la
   * imagen es del proveedor de PAGO. Win+L se aplaza para no tirar lo ya
   * pagado (`D-106`), y la generacion arranca en cuanto el texto esta en disco:
   * cerrar ahi tiraba una imagen cobrada. Por eso ese tramo tambien aplaza
   * Win+L, con su propio tope.
   *
   * Con AI Horde, `paid` es `false` y se espera como `image`, la del panel,
   * que frena la inactividad y no aplaza Win+L: la imagen no cuesta nada, y su
   * cola puede pasar de los 15 minutos del tope, asi que aplazar dejaba la
   * llave en memoria con Windows bloqueado para perderla igual (octava ronda)
   */
  onReplySaved: (paid: boolean) => void;
  /**
   * la imagen del turno se perdio porque la boveda se cerro mientras se hacia:
   * el aviso lo dice, en vez de «justo despues de guardar su respuesta»
   */
  imageLostToLock?: boolean;
  reply: {
    outcome: VaultConversationSendResult['outcome'];
    model: string | null;
    memoryStatus: VaultConversationSendResult['memoryStatus'];
    image: VaultConversationSendResult['image'];
  } | null;
}

/** lo que se le dice a Daniel cuando el cierre corta un envio suyo */
export const SEND_CUT_BY_LOCK = {
  lostMessage: 'la bóveda se cerró antes de que llegara su respuesta',
  lostHint:
    'tu mensaje no se ha guardado en la conversación, pero sigue escrito en el cuadro de texto. Cópialo antes de abrir esa conversación: al abrirla, el cuadro se vacía, y si lo envías sin abrirla empieza una conversación nueva.',
  savedReply: 'la bóveda se cerró justo después de guardar su respuesta: ábrela para leerla',
  imageLost:
    'la bóveda se cerró mientras se hacía la imagen de su respuesta: la respuesta está guardada, pero la imagen se ha perdido. Ábrela para leerla',
} as const;

/** convierte cualquier fallo en algo que se puede enseñar sin filtrar nada */
function toFailure(error: unknown): IpcResult<never> {
  const hint =
    typeof error === 'object' && error !== null && 'hint' in error
      ? ((error as { hint?: unknown }).hint ?? null)
      : null;
  return {
    ok: false,
    error: redact(error instanceof Error ? error.message : String(error)),
    hint: typeof hint === 'string' ? redact(hint) : null,
  };
}

/**
 * envuelve un handler con validacion de argumentos.
 *
 * ipcMain.handle sobreescribe silenciosamente un canal ya registrado, asi que
 * se comprueba antes: un canal duplicado seria un bug muy dificil de ver.
 */
function registerHandler<S extends z.ZodTypeAny, T>(
  channel: string,
  schema: S,
  handler: (args: z.infer<S>) => Promise<T> | T,
  trustStudioSender: HandlerContext['trustStudioSender'],
): void {
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel, async (event, rawArgs: unknown): Promise<IpcResult<T>> => {
    if (trustStudioSender && !trustStudioSender(event)) {
      return { ok: false, error: 'Esta operación pertenece a la ventana principal de Luxy.', hint: null };
    }
    const parsed = schema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'la peticion no es valida', hint: null };
    }
    try {
      return { ok: true, value: await handler(parsed.data) };
    } catch (error) {
      return toFailure(error);
    }
  });
}

/**
 * ultimas lineas del log. ya salen redactadas de los dos loggers.
 *
 * Son DOS archivos y se leen juntos: `luxy.log` lo escribe el agente y
 * `studio.log` el proceso principal. Son las dos mitades de la misma historia
 * —Studio decide si un turno puede ofrecer imagenes, el agente cuenta como
 * termino la llamada— y separarlos fue justo lo que impidio diagnosticar un
 * fallo hoy.
 */
function tailLogFile(directory: string, count: number): string[] {
  const leer = (name: string): string[] => {
    const file = join(directory, name);
    if (!existsSync(file)) return [];
    return readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.length > 0);
  };
  return mergeLogLines([leer('luxy.log'), leer('studio.log')], count);
}

/**
 * resumen de secretos que SI puede ver el renderer.
 *
 * solo nombres y booleanos. Esta funcion es la unica puerta por la que el
 * estado de los secretos sale del proceso principal, y no devuelve valores.
 */
function summarizeSecrets(store: SecretStore): {
  encryptionAvailable: boolean;
  configured: Record<string, boolean>;
} {
  const encryptionAvailable = store.isEncryptionAvailable();
  const configured: Record<string, boolean> = {};
  if (encryptionAvailable) {
    for (const name of store.listNames()) configured[name] = true;
  }
  return { encryptionAvailable, configured };
}

/** quita el token de la configuracion antes de enviarla al renderer */
function sanitizeConfig(config: StoredAgentConfig | null): unknown {
  if (config === null) return null;
  const { machineToken: _oculto, ...resto } = config;
  return resto;
}

export function registerIpcHandlers(context: HandlerContext): void {
  function handle<S extends z.ZodTypeAny, T>(channel: string, schema: S, handler: (args: z.infer<S>) => Promise<T> | T): void {
    registerHandler(channel, schema, async (args) => {
      if (context.syncLedger?.trashHolds && channel.startsWith('luxy:vault:') && context.vault.isUnlocked() &&
          (typeof args?.conversationId === 'string' || channel === IPC_INVOKE.vaultConversationList)) {
        await sync?.refreshTrashForView();
        if (typeof args?.conversationId === 'string') context.privateConversations.assertVisible(args.conversationId);
      }
      return handler(args);
    }, context.trustStudioSender);
  }
  handle(IPC_INVOKE.appInfo, emptyArgsSchema, () => ({
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? 'desconocida',
    nodeVersion: process.versions.node,
    platform: process.platform,
    hostname: buildMachineIdentity().hostname,
    logsDirectory: context.logsDirectory,
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    agentBuild: context.controller.getAgentBuild(),
  }));

  handle(IPC_INVOKE.remoteViewerOpen, remoteViewerOpenArgsSchema, async ({ origin }) => ({
    url: await context.remoteViewer.open(origin),
  }));

  handle(IPC_INVOKE.agentStatus, emptyArgsSchema, () => context.controller.getStatus());

  handle(IPC_INVOKE.agentStart, emptyArgsSchema, async () => {
    context.log('arranque del agente solicitado desde la interfaz');
    return context.controller.start();
  });

  handle(IPC_INVOKE.agentStop, stopAgentArgsSchema, async (args) => {
    context.log('parada del agente solicitada desde la interfaz');
    return context.controller.stop(args.reason);
  });

  handle(IPC_INVOKE.agentRestart, emptyArgsSchema, async () => {
    context.log('reinicio del agente solicitado desde la interfaz');
    return context.controller.restart();
  });

  handle(IPC_INVOKE.logsTail, logsTailArgsSchema, (args) => ({
    lines: tailLogFile(context.logsDirectory, args.count),
  }));

  handle(IPC_INVOKE.logsOpenFolder, emptyArgsSchema, async () => {
    mkdirSync(context.logsDirectory, { recursive: true });
    const error = await shell.openPath(context.logsDirectory);
    if (error.length > 0) throw new Error(`no se pudo abrir la carpeta de registros: ${error}`);
    return { opened: true };
  });

  handle(IPC_INVOKE.artifactOpenFolder, artifactOpenFolderArgsSchema, async (args) => {
    // la raiz la pone el proceso principal y el identificador ya viene validado
    // por el esquema: el renderer no puede pedir que se abra una ruta suya
    const directory = join(context.artifactsDirectory, args.jobId);
    if (!existsSync(directory)) {
      throw new Error('ese trabajo no dejo ningun archivo en esta maquina');
    }
    const error = await shell.openPath(directory);
    if (error.length > 0) throw new Error(`no se pudo abrir la carpeta: ${error}`);
    return { opened: true };
  });

  handle(IPC_INVOKE.worktreeOpenFolder, worktreeOpenFolderArgsSchema, async (args) => {
    // la ruta procede del trabajo persistido, pero sigue siendo entrada no
    // confiable: resolver el enlace antes impide abrir fuera de Luxy.
    const directory = resolveWorktreeDirectory(args.worktreePath, context.worktreesDirectory);
    const error = await shell.openPath(directory);
    if (error.length > 0) throw new Error(`no se pudo abrir la carpeta de trabajo: ${error}`);
    return { opened: true };
  });

  handle(IPC_INVOKE.pickFolder, pickFolderArgsSchema, async (args) => {
    const window = context.getMainWindow();
    const options = {
      title: args.title,
      properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'] as const,
    };
    const result =
      window === null
        ? await dialog.showOpenDialog({ ...options, properties: [...options.properties] })
        : await dialog.showOpenDialog(window, { ...options, properties: [...options.properties] });

    return {
      canceled: result.canceled,
      path: result.canceled ? null : (result.filePaths[0] ?? null),
    };
  });

  // ---------------------------------------------------------------------------
  // configuracion y secretos
  // ---------------------------------------------------------------------------

  handle(IPC_INVOKE.configGet, emptyArgsSchema, () => ({
    configured: context.configStore.exists(),
    configPath: context.configStore.path,
    config: sanitizeConfig(context.configStore.load()),
    secrets: summarizeSecrets(context.secretStore),
  }));

  handle(IPC_INVOKE.configSave, configSaveArgsSchema, async (args) => {
    // el renderer envia un objeto cualquiera: se valida antes de escribirlo
    const parsed = storedAgentConfigSchema.safeParse(args.config);
    if (!parsed.success) {
      const detalle = parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join('.') || 'raiz'}: ${issue.message}`)
        .join('; ');
      throw new Error(`la configuracion no es valida (${detalle})`);
    }

    // un proveedor HTTP no puede apropiarse de un secreto reservado.
    //
    // Es la unica comprobacion que faltaba para que esa reserva significara
    // algo: `secretSet` y `secretDelete` si la hacian, pero por aqui bastaba
    // declarar un proveedor con `apiKeyEnv: 'VAULT_HORDE_API_KEY'` para (a)
    // pisar la clave de la boveda y (b) —peor— conseguir que `reconfigureAgent`
    // se la entregara al agente, que la mandaria como `Authorization` al
    // endpoint declarado en ese mismo proveedor. Se rechaza la configuracion
    // entera antes de escribir nada.
    const secuestrado = parsed.data.providers.http.find((provider) =>
      RESERVED_SECRET_NAMES.includes(provider.apiKeyEnv),
    );
    if (secuestrado !== undefined) {
      throw new Error(
        `el nombre de clave ${secuestrado.apiKeyEnv} esta reservado y no puede usarlo un proveedor HTTP`,
      );
    }
    if (args.providerSecret !== undefined && RESERVED_SECRET_NAMES.includes(args.providerSecret.name)) {
      throw new Error(`el nombre de clave ${args.providerSecret.name} esta reservado`);
    }

    if (
      args.providerSecret !== undefined &&
      !parsed.data.providers.http.some(
        (provider) => provider.apiKeyEnv === args.providerSecret?.name,
      )
    ) {
      throw new Error('la clave no pertenece a ningun proveedor HTTP configurado');
    }

    // una clave queda ligada al endpoint que estaba guardado cuando se
    // introdujo. Si el renderer cambia el servidor conservando el mismo id, se
    // elimina ANTES de guardar la configuracion nueva para impedir exfiltrarla.
    const previous = context.configStore.load();
    if (previous) {
      const removed = removedConfigItems(previous, parsed.data);
      if (removed.length) {
        const first = removed[0]!;
        await contentTrash().save('config-settings', 'Ajustes de ' + first.id, removed);
        if (!isDeepStrictEqual(previous, context.configStore.load())) {
          throw new VaultError('Los ajustes cambiaron durante la copia. Vuelve a abrirlos.');
        }
      }
      if (previous.gatewayUrl !== parsed.data.gatewayUrl) {
        context.accounts.forgetSession();
        context.vault.lock('sesion-cerrada');
      }
    }
    for (const secretName of secretsToInvalidateForConfigChange(previous, parsed.data)) {
      context.secretStore.delete(secretName);
      context.log('secreto invalidado por cambio de endpoint', { name: secretName });
    }

    // si trae un token (por ejemplo recien registrado), va al almacen cifrado y
    // NO al archivo: ConfigStore.save lo elimina de todas formas
    if (parsed.data.machineToken !== undefined) {
      context.secretStore.set(MACHINE_TOKEN_SECRET, parsed.data.machineToken);
    }
    if (args.providerSecret !== undefined) {
      context.secretStore.set(args.providerSecret.name, args.providerSecret.value);
      context.log('clave de proveedor HTTP guardada', { name: args.providerSecret.name });
    }

    context.configStore.save(parsed.data);
    await context.reconfigureAgent();

    return {
      configured: true,
      configPath: context.configStore.path,
      config: sanitizeConfig(context.configStore.load()),
      secrets: summarizeSecrets(context.secretStore),
    };
  });

  handle(IPC_INVOKE.secretSet, secretSetArgsSchema, async (args) => {
    if (!isSecretNameAllowedForConfig(args.name, context.configStore.load())) {
      throw new Error('el secreto no pertenece a la configuracion actual');
    }
    context.secretStore.set(args.name, args.value);
    // no se registra el nombre con su valor en ningun log
    context.log('secreto guardado', { name: args.name });
    await context.reconfigureAgent();
    return summarizeSecrets(context.secretStore);
  });

  handle(IPC_INVOKE.secretDelete, secretDeleteArgsSchema, async (args) => {
    if (!isSecretNameAllowedForConfig(args.name, context.configStore.load())) {
      throw new Error('el secreto no pertenece a la configuracion actual');
    }
    context.secretStore.delete(args.name);
    context.log('secreto eliminado', { name: args.name });
    await context.reconfigureAgent();
    return summarizeSecrets(context.secretStore);
  });

  // ---------------------------------------------------------------------------
  // migracion de secretos en claro
  // ---------------------------------------------------------------------------

  handle(IPC_INVOKE.migrationScan, emptyArgsSchema, () => {
    const candidates = context.migrationCandidateFiles
      .map((file) => inspectEnvFile(file))
      .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null);
    return { candidates };
  });

  handle(IPC_INVOKE.migrationImport, migrationImportArgsSchema, async (args) => {
    // el archivo TIENE que ser uno de los que Luxy propuso. Sin esto, el
    // renderer podria pedir la importacion de cualquier archivo del disco con
    // forma CLAVE=valor y despues exfiltrarlo probando la conexion.
    if (!context.migrationCandidateFiles.includes(args.file)) {
      throw new Error('ese archivo no esta en la lista de candidatos de migracion');
    }
    // el valor se lee AQUI, en el proceso principal: nunca pasa por el renderer
    const values = readEnvSecrets(args.file, args.names);
    if (Object.keys(values).length === 0) {
      throw new Error('no se encontro ninguna de las claves indicadas en ese archivo');
    }

    for (const [name, value] of Object.entries(values)) {
      // una clave de API se guarda bajo su conexion; el resto, con su nombre
      const target = args.connectionId === null ? name : connectionSecretName(args.connectionId);
      context.secretStore.set(target, value);
    }
    context.log('claves importadas al almacen cifrado', { total: Object.keys(values).length });
    await context.reconfigureAgent();
    return summarizeSecrets(context.secretStore);
  });

  handle(IPC_INVOKE.migrationDeleteFile, migrationDeleteFileArgsSchema, (args) => {
    // solo se borra un archivo que Luxy propuso: nunca una ruta arbitraria
    if (!context.migrationCandidateFiles.includes(args.file)) {
      throw new Error('ese archivo no esta en la lista de candidatos de migracion');
    }
    // y solo si de verdad hay algo guardado en el almacen cifrado
    const deleted = deleteMigratedFile(args.file, () => context.secretStore.listNames().length > 0);
    return { deleted };
  });

  // ---------------------------------------------------------------------------
  // onboarding
  // ---------------------------------------------------------------------------

  handle(IPC_INVOKE.toolsDetect, emptyArgsSchema, async () => {
    // se reutiliza la deteccion del agente: una sola definicion de "disponible"
    const detection = await detectEnvironment([]);
    return { tools: detection.capabilities as unknown as Record<string, unknown> };
  });

  // cuentas de Claude Code y Codex (`D-115`)
  cliAccounts?.dispose();
  const accounts = new CliAccountsService({
    readStatus: (provider) => readCliAccountStatus(provider),
    startLogin: (provider, onOutput) => startCliLogin(provider, onOutput),
    refreshAgent: () => context.controller.refreshCli(),
    emit: (update) => {
      const window = context.getMainWindow();
      if (window !== null && !window.isDestroyed()) {
        window.webContents.send(IPC_EVENT.cliLoginUpdate, update);
      }
    },
    log: (message, fields) => context.log(message, fields),
  });
  cliAccounts = accounts;

  handle(IPC_INVOKE.cliAccountsStatus, cliAccountsStatusArgsSchema, (args) =>
    accounts.snapshot(args.refresh),
  );

  handle(IPC_INVOKE.cliLoginStart, cliLoginStartArgsSchema, (args) => {
    context.log('inicio de sesion de CLI pedido desde la interfaz', { provider: args.provider });
    return accounts.start(args.provider);
  });

  handle(IPC_INVOKE.cliLoginCode, cliLoginCodeArgsSchema, (args) => ({
    accepted: accounts.submitCode(args.provider, args.code),
  }));

  handle(IPC_INVOKE.cliLoginCancel, cliLoginStartArgsSchema, (args) => ({
    cancelled: accounts.cancel(args.provider),
  }));

  handle(IPC_INVOKE.gatewayCheck, gatewayCheckArgsSchema, async (args) => {
    try {
      const client = new GatewayClient({ gatewayUrl: args.gatewayUrl, machineToken: '' });
      const health = await client.health();
      return { reachable: true, configured: health.configured, error: null };
    } catch (error) {
      return {
        reachable: false,
        configured: null,
        error: redact(error instanceof Error ? error.message : String(error)),
      };
    }
  });

  handle(IPC_INVOKE.machineRegister, machineRegisterArgsSchema, async (args) => {
    // el secreto de registro se usa aqui y se descarta: no se guarda en
    // config.json ni en secrets.enc, porque solo sirve una vez
    secretRegistry.add(args.registrationSecret);

    // se anuncian las herramientas realmente detectadas, no una lista fija
    const detection = await detectEnvironment([]);
    const response = await GatewayClient.register(args.gatewayUrl, {
      registrationSecret: args.registrationSecret,
      name: args.machineName,
      ...buildMachineIdentity(),
      capabilities: detection.capabilities,
      projects: Object.keys(context.configStore.load()?.projects ?? {}),
    });

    // el token SI se guarda, y solo cifrado
    context.secretStore.set(MACHINE_TOKEN_SECRET, response.machineToken);
    context.log('maquina registrada en el gateway', { machine: args.machineName });
    await context.reconfigureAgent();

    return { registered: true, machineId: response.machineId ?? null };
  });

  handle(IPC_INVOKE.approvalResolve, approvalResolveArgsSchema, async (args) => {
    context.log('aprobacion solicitada desde la interfaz', {
      action: args.action,
      shortId: args.shortId,
    });
    // el resultado real lo decide el agente: puede denegarla por politica
    if (args.action === 'discard') {
      await discardBackedJob(args.jobId,args.confirmedTwice);
      return {ok:true,message:'Archivos guardados en Privado → Papelera durante siete días.'};
    }
    await context.controller.executeApproval(args);
    return { ok: true, message: 'peticion enviada al agente' };
  });

  handle(IPC_INVOKE.workspacePrepare, workspacePrepareArgsSchema, async (args) => {
    const workspace = await context.controller.prepareWorktree(args.projectAlias, args.label);
    context.log('espacio de trabajo preparado', {
      projectAlias: workspace.projectAlias,
      branch: workspace.branch,
    });
    return workspace;
  });

  handle(IPC_INVOKE.workspaceOpen, workspaceOpenArgsSchema, async (args) => {
    const root = realpathSync(resolve(worktreesDir()));
    const candidate = realpathSync(resolve(args.path));
    if (!isPathInside(candidate, root) || candidate === root) {
      throw new Error('la ruta no pertenece a un espacio de trabajo de Luxy');
    }
    const error = await shell.openPath(candidate);
    if (error.length > 0) throw new Error(`no se pudo abrir el espacio: ${error}`);
    return { opened: true };
  });

  // ---------------------------------------------------------------------------
  // Luxy Studio
  // ---------------------------------------------------------------------------

  handle(IPC_INVOKE.studioOptions, emptyArgsSchema, async () => ({
    machines: await studioClient(context).studioOptions(),
  }));

  handle(IPC_INVOKE.studioJobCreate, studioJobCreateArgsSchema, async (args) =>
    studioClient(context).createStudioJob(args),
  );

  handle(IPC_INVOKE.studioJobsList, studioJobsListArgsSchema, async (args) => ({
    jobs: await studioClient(context).listStudioJobs(args),
  }));

  handle(IPC_INVOKE.studioJobGet, studioReviewArgsSchema, async (args) => {
    const origin = args.includeWorksite ? context.configStore.load() : null;
    const detail = await studioClient(context).getStudioJob(args.jobId);
    if (!origin || detail.job.id !== args.jobId) return detail;
    const current = context.configStore.load();
    if (current?.gatewayUrl !== origin.gatewayUrl || current.machineId !== origin.machineId) return detail;
    return { ...detail, ...await localWorksiteDetail(detail.job, () => context.configStore.load(), context.worktreesDirectory) };
  });

  handle(IPC_INVOKE.studioJobCancel, studioJobIdArgsSchema, async (args) => {
    await studioClient(context).cancelStudioJob(args.jobId);
    return { cancelled: true };
  });

  handle(IPC_INVOKE.studioJobFeedback, studioJobFeedbackArgsSchema, async (args) => ({
    job: await studioClient(context).rateStudioJob(args.jobId, { rating: args.rating }),
  }));

  handle(IPC_INVOKE.studioConversationUpdate, studioConversationUpdateArgsSchema, async (args) => ({
    job: await studioClient(context).updateStudioConversation(args.jobId, {
      conversationId: args.conversationId,
      ...(args.title === undefined ? {} : { title: args.title }),
      ...(args.archived === undefined ? {} : { archived: args.archived }),
    }),
  }));

  const trashAccess = (): TrashContext => {
    const config = context.configStore.load();
    if (!config) throw new VaultError('Configura Luxy para usar la papelera.');
    return {
      gatewayUrl: config.gatewayUrl, vault: context.vault, accounts: context.accounts,
      machineToken: () => {
        const token = context.secretStore.get(MACHINE_TOKEN_SECRET) ?? config.machineToken;
        if (!token) throw new VaultError('Registra este equipo antes de mover una conversación.');
        return token;
      },
    };
  };
  const contentTrash = ():ContentTrash => new ContentTrash(trashAccess());
  const privateTrash = ():StudioTrash => new StudioTrash(trashAccess(),context.artifactsDirectory);
  handle(IPC_INVOKE.trashOwner, emptyArgsSchema, () => checkTrashOwner(trashAccess));
  handle(IPC_INVOKE.studioConversationDelete, studioConversationDeleteRequestSchema, (args) =>
    privateTrash().move(args));
  handle(IPC_INVOKE.studioTrashList,studioTrashListArgsSchema,({cursor}) =>
    listTrashPage(cursor, after => privateTrash().list(after), after => contentTrash().list(after)));
  handle(IPC_INVOKE.studioTrashRestore, studioTrashRestoreArgsSchema, async ({conversationId,kind}) => {
    if (!kind || kind === 'studio') return privateTrash().restore(conversationId);
    let jobId:string|undefined;
    let savedAs = false;
    await contentTrash().restore(conversationId,async (actual,manifest,blobs,checkLive) => {
      if (kind !== actual) throw new VaultError('El elemento pertenece a otra categoría.');
      if (kind === 'config-settings') {
        const config = context.configStore.load();
        if (!config) throw new VaultError('Configura Luxy antes de recuperar una ficha.');
        context.configStore.save(recoverConfigItems(config,manifest));
        await context.reconfigureAgent();
      } else if (kind === 'worktree') {
        await restoreWorktree(context.artifactsDirectory,manifest,blobs,checkLive);
        jobId=z.object({jobId:z.string().uuid()}).parse(manifest).jobId;
      } else {
        const id = trashConversationId(kind, manifest);
        if (!id) await restorePrivateContent(context, kind, manifest, blobs,{checkLive});
        else {
          if (sendInFlight.has(id) || erasingInFlight.has(id)) throw erasingNow();
          erasingInFlight.add(id);
          try {
            await sync?.settled(id);
            const outcome = await restorePrivateContent(context, kind, manifest, blobs, {
              checkLive,
              checkOnline: async () => {
                if (!sync) throw new VaultError('Conecta este equipo para comprobar dónde se encuentra la conversación.');
                await sync.refreshTrashForView(true, true);
              },
              choosePath: (name) => chooseAttachmentPath(name, 'Recuperar archivo sin su conversación · Guardar copia sin cifrar'),
            });
            savedAs = outcome === 'savedAs';
          } finally { erasingInFlight.delete(id); }
        }
      }
    });
    if (kind === 'private-conversation' || kind === 'private-attachment' || kind === 'private-memory') {
      await sync?.refreshTrashForView(true).catch(() => context.log('El historial se actualizará en la siguiente sincronización.'));
    }
    return {restored:true as const,...(jobId?{jobId}:{}), ...(savedAs ? {savedAs: true as const} : {})};
  });

  async function discardBackedJob(jobId: string, confirmed: boolean) {
    if (!confirmed) {
      throw new VaultError('Confirma que quieres mover los archivos del trabajo a la papelera.');
    }
    const access = trashAccess();
    access.accounts.personalTrashToken();
    const { job } = await studioClient(context).getStudioJob(z.string().uuid().parse(jobId));
    const result = await trashWorktree(context, access, job);
    const at = new Date().toISOString();
    const window = context.getMainWindow();
    if (window && !window.isDestroyed()) {
      window.webContents.send(IPC_EVENT.agentEvent, {
        type: 'approval.resolved',
        at,
        jobId: job.id,
        shortId: job.shortId,
        action: 'discard',
        ok: true,
        message: 'Archivos guardados en Privado → Papelera durante siete días.',
      });
    }
    // El gateway confirmó ya el recibo antes de retirar el árbol. La respuesta
    // de la acción no debe depender de una segunda conexión después de ese paso.
    const studioDecision = {
      action: 'discard',
      state: 'discarded',
      itemId: result.approvalId,
      completedAt: at,
      requestedAt: at,
      message: null,
    };
    return {
      ...result,
      job: { ...job, status: 'completed' as const, metadata: { ...job.metadata, studioDecision } },
    };
  }
  handle(IPC_INVOKE.studioJobAction, studioJobActionArgsSchema, async (args) =>
    args.action === 'discard' ? discardBackedJob(args.jobId,args.confirmed) : studioClient(context).requestStudioJobAction(args.jobId, {
      action: args.action,
      confirmed: args.confirmed,
      message: args.message,
    }),
  );

  handle(IPC_INVOKE.catalogRead, catalogRefreshArgsSchema, (args) => ({
    snapshot: readCatalogSnapshot(context.catalogDirectory, args.connectionId, args.source),
  }));

  /**
   * un solo refresco en curso por origen.
   *
   * La guarda va AQUI y no solo en la pantalla porque no es un doble clic: son
   * dos botones distintos —el de «Ajustes por modelo» y el del catalogo real—,
   * cada uno con su propio «Actualizando…», que actualizan el mismo proveedor.
   * Dos refrescos a la vez se pisaban el archivo por orden de llegada.
   */
  const refreshCatalogOnce = createCatalogRefresher();

  handle(IPC_INVOKE.catalogRefresh, catalogRefreshArgsSchema, async (args) => {
    // misma regla que la prueba de conexion: la URL sale de la configuracion
    // guardada, nunca del renderer, y la clave no cruza el IPC
    const config = context.configStore.load();
    // las dos listas son distintas y hay que buscar en la que toca. Antes solo
    // se miraba `connections`, asi que a un proveedor HTTP —donde vive
    // Mistral— no habia forma de preguntarle que sirve
    const stored =
      args.source === 'http'
        ? config?.providers.http.find((provider) => provider.id === args.connectionId)
        : config?.connections.find((connection) => connection.id === args.connectionId);
    if (stored === undefined) {
      throw new Error(
        args.source === 'http'
          ? 'ese proveedor HTTP no esta configurado'
          : 'esa conexion no esta configurada',
      );
    }

    // cada lista guarda su clave con un nombre distinto: la del proveedor HTTP
    // es la suya propia, no `connection:<id>`
    const secretName =
      args.source === 'http'
        ? (stored as { apiKeyEnv: string }).apiKeyEnv
        : connectionSecretName(args.connectionId);
    const apiKey = context.secretStore.get(secretName);
    if (apiKey === undefined) throw new Error('no hay clave guardada para esta conexion');

    // que lista se pide, cuando se cae a la simple y cuando NO se escribe lo
    // que llego vive en `catalog-refresh.ts`, que si tiene pruebas. Aqui queda
    // solo lo que sale del contexto: la URL guardada, la clave y el disco
    return refreshCatalogOnce(
      {
        connectionId: args.connectionId,
        source: args.source,
        baseUrl: stored.baseUrl,
        apiKey,
      },
      {
        fetchImpl: fetch,
        readSnapshot: (connectionId, source) =>
          readCatalogSnapshot(context.catalogDirectory, connectionId, source),
        writeSnapshot: (snapshot) => writeCatalogSnapshot(context.catalogDirectory, snapshot),
        now: () => new Date(),
      },
    );
  });

  handle(IPC_INVOKE.connectionTest, connectionTestArgsSchema, async (args) => {
    // la URL la decide la configuracion guardada, NO el renderer. El contrato
    // IPC ni siquiera admite una URL: un renderer comprometido no puede elegir
    // a que servidor entrega main la clave descifrada.
    const stored = context.configStore
      .load()
      ?.connections.find((connection) => connection.id === args.connectionId);
    if (stored === undefined) {
      return { reachable: false, models: [], error: 'esa conexion no esta configurada' };
    }
    const baseUrl = stored.baseUrl;

    const apiKey = context.secretStore.get(connectionSecretName(args.connectionId));
    if (apiKey === undefined) {
      return { reachable: false, models: [], error: 'no hay clave guardada para esta conexion' };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!response.ok) {
        return {
          reachable: false,
          models: [],
          error: `la conexion respondio ${response.status}`,
        };
      }

      const body = (await response.json()) as { data?: { id?: unknown }[] };
      const models = (body.data ?? [])
        .map((entry) => entry.id)
        .filter((id): id is string => typeof id === 'string');
      return { reachable: true, models, error: null };
    } catch (error) {
      return {
        reachable: false,
        models: [],
        // redact por si la URL llevara credenciales incrustadas
        error: redact(error instanceof Error ? error.message : String(error)),
      };
    }
  });

  // ---------------------------------------------------------------------------
  // boveda privada
  //
  // ningun handler de este bloque devuelve una llave, una sal ni un sobre. La
  // unica excepcion es la clave de recuperacion al crear, que se muestra una
  // vez y no se guarda.
  // ---------------------------------------------------------------------------

  /**
   * estado de la boveda mas el de la cuenta, en una sola respuesta.
   *
   * van juntos porque la interfaz los necesita a la vez —«cerrada» y «sin
   * sesion» son dos cosas distintas y se arreglan de forma distinta— y porque
   * asi el refresco periodico del renderer no dobla las llamadas.
   */
  /**
   * la espera de cada CLI tras un fallo de su PROCESO, UNA para los cuatro
   * trabajos de fondo (`INV-FONDO-001`).
   *
   * Compartida a proposito: con una por trabajo, un Claude sin sesion se
   * probaria una vez por trabajo en cada espera, y el aviso de la pantalla no
   * sabria a quien creer. Vive en memoria: reiniciar Studio la vacia, que es lo
   * seguro —el primer disparo vuelve a probar—.
   */
  const auxiliaryCooldown = new AuxiliaryCooldown();

  const vaultStatus = (): z.infer<typeof vaultStatusSchema> => {
    const hordeKey = context.secretStore.get(VAULT_HORDE_API_SECRET);
    return {
      ...context.vault.status(),
      account: context.accounts.status(),
      mediaProviderConfigured: context.secretStore.get(VAULT_MEDIA_API_SECRET) !== undefined,
      hordeConfigured: hordeKey !== undefined,
      // el hecho, no la clave: la pantalla necesita poder avisar de lo que se
      // sabe de la anonima, que es que su documentacion dice que comparte
      hordeAnonymous: hordeKey !== undefined && isAnonymousKey(hordeKey),
      // va con el estado, que el renderer refresca cada pocos segundos: asi el
      // aviso de «Claude Code no tiene la sesion iniciada» aparece y se va solo,
      // sin un canal ni un temporizador mas. Solo enums y horas
      auxiliaryFailures: auxiliaryCooldown.failures(),
    };
  };

  handle(IPC_INVOKE.vaultStatus, emptyArgsSchema, () => vaultStatus());

  handle(IPC_INVOKE.vaultAccountRegister, vaultAccountArgsSchema, async (args) => {
    const { recoveryKey } = await context.accounts.register(args.email, args.password);
    context.log('cuenta de boveda creada');
    return { status: vaultStatus(), recoveryKey };
  });

  handle(IPC_INVOKE.vaultAccountLogin, vaultAccountLoginArgsSchema, async (args) => {
    await context.accounts.login(args.email, args.secret, args.method);
    // se registra por que puerta se entro, sin el secreto: una entrada con
    // clave de recuperacion es justo lo que conviene poder ver despues
    context.log('sesion de boveda iniciada', { method: args.method });
    return vaultStatus();
  });

  /** sube a una cuenta nueva la boveda que ya existia en este equipo */
  handle(IPC_INVOKE.vaultAccountLink, vaultAccountArgsSchema, async (args) => {
    const { recoveryKey } = await context.accounts.link(args.email, args.password);
    context.log('boveda local vinculada a una cuenta');
    return { status: vaultStatus(), recoveryKey };
  });

  handle(IPC_INVOKE.vaultAccountLogout, emptyArgsSchema, async () => {
    await context.accounts.logout();
    return vaultStatus();
  });

  /**
   * guarda la clave del proveedor de imagenes.
   *
   * No pasa por `secretSet` porque ese canal exige que el nombre pertenezca a
   * la configuracion, y este secreto esta RESERVADO justo para que nadie se lo
   * apropie declarando un proveedor con ese `apiKeyEnv`. Aqui el nombre no
   * viaja por el IPC: lo pone esta linea, asi que el renderer no puede elegir
   * que secreto escribe.
   */
  handle(IPC_INVOKE.vaultMediaKeySet, vaultMediaKeyArgsSchema, async (args) => {
    context.secretStore.set(VAULT_MEDIA_API_SECRET, args.apiKey);
    // el nombre si, el valor nunca
    context.log('clave del proveedor de imagenes guardada');
    await context.reconfigureAgent();
    return vaultStatus();
  });

  handle(IPC_INVOKE.vaultMediaKeyDelete, emptyArgsSchema, async () => {
    context.secretStore.delete(VAULT_MEDIA_API_SECRET);
    context.log('clave del proveedor de imagenes borrada');
    await context.reconfigureAgent();
    return vaultStatus();
  });

  /**
   * clave de AI Horde.
   *
   * Mismo criterio que la anterior: el nombre del secreto lo pone esta linea y
   * no viaja por el IPC. Se registra ademas si la clave guardada es la anonima,
   * porque eso cambia lo que le pasa al contenido —su documentacion dice que
   * el horde lo comparte— y es el tipo de cosa que nadie deberia descubrir
   * despues.
   */
  handle(IPC_INVOKE.vaultHordeKeySet, vaultHordeKeyArgsSchema, async (args) => {
    context.secretStore.set(VAULT_HORDE_API_SECRET, args.apiKey.trim());
    context.log('clave de AI Horde guardada', { anonima: isAnonymousKey(args.apiKey.trim()) });
    await context.reconfigureAgent();
    return vaultStatus();
  });

  handle(IPC_INVOKE.vaultHordeKeyDelete, emptyArgsSchema, async () => {
    context.secretStore.delete(VAULT_HORDE_API_SECRET);
    context.log('clave de AI Horde borrada');
    await context.reconfigureAgent();
    return vaultStatus();
  });

  /**
   * saldo de kudos de la cuenta del horde.
   *
   * Los kudos NO son dinero y no se compran: deciden la posicion en la cola. Es
   * la unica explicacion honesta de por que una imagen tarda veinte segundos y
   * la siguiente cuatro minutos, asi que se enseña en vez de dejarlo a la
   * imaginacion.
   */
  handle(IPC_INVOKE.vaultHordeAccount, emptyArgsSchema, async () => {
    const controller = new AbortController();
    const options = hordeOptions(controller.signal);
    try {
      const user = await findUser(options);
      return {
        username: user.username,
        kudos: user.kudos,
        concurrency: user.concurrency,
        anonymous: isAnonymousKey(options.apiKey),
        // el desglose viaja entero, y el silencio con el: esta MISMA respuesta
        // ya lo traia y se tiraba al parsear, asi que la pantalla solo podia
        // enseñar un total. Un total que no se mueve no dice por donde no entra
        // nada; las ocho casillas si. `null` cuando el horde no lo mando
        kudosDetails: user.kudosDetails,
        // el tipo de cuenta viene declarado en esta MISMA respuesta y tambien
        // se tiraba al parsear. Sin el, lo unico que quedaba para saber si es
        // una cuenta de OAuth o de usuario suelto era mirar el numero del saldo
        // y deducirlo, que es adivinar. `service` viaja al lado pero NO dice
        // con que servicio se registro: su swagger lo define como cuenta de
        // servicio de un proxy
        pseudonymous: user.pseudonymous,
        service: user.service,
      };
    } catch (error) {
      if (error instanceof HordeError) throw new VaultError(error.message, error.hint);
      throw error;
    }
  });

  /**
   * modelos que el horde sirve AHORA.
   *
   * La lista curada del catalogo dice cuales sirven para lo que se quiere; esta
   * dice cuales tienen workers en este momento. Las dos hacen falta: un nombre
   * correcto sin workers deja la peticion en cola hasta que caduca.
   */
  handle(IPC_INVOKE.vaultHordeModels, emptyArgsSchema, async () => {
    const controller = new AbortController();
    try {
      // sin clave a proposito: el catalogo es publico y consultarlo no deberia
      // exigir tener la cuenta puesta todavia
      const models = await listImageModels({
        baseUrl: HORDE_BASE_URL,
        signal: controller.signal,
      });
      return { models };
    } catch (error) {
      if (error instanceof HordeError) throw new VaultError(error.message, error.hint);
      throw error;
    }
  });

  handle(IPC_INVOKE.vaultCreate, vaultPasswordArgsSchema, async (args) => {
    const { recoveryKey } = await context.vault.create(args.password);
    return { status: vaultStatus(), recoveryKey };
  });

  handle(IPC_INVOKE.vaultUnlock, vaultUnlockArgsSchema, async (args) => {
    if (args.method === 'device') {
      await context.vault.unlockWithDevice();
    } else {
      if (args.secret === undefined) {
        throw new VaultError('falta la contraseña o la clave de recuperacion');
      }
      if (args.method === 'password') await context.vault.unlock(args.secret);
      else await context.vault.unlockWithRecoveryKey(args.secret);
    }
    return vaultStatus();
  });

  handle(IPC_INVOKE.vaultLock, emptyArgsSchema, () => {
    context.vault.lock('manual');
    return vaultStatus();
  });

  /**
   * hay alguien delante de la pantalla Privado.
   *
   * Es la unica forma de mantener abierta la boveda sin estar esperando nada:
   * leer ya no cuenta (`D-106`). Lo manda la pantalla con eventos reales de
   * teclado y raton, como mucho uno cada 20 s, y aqui se exige ademas que la
   * ventana este a la vista y con el foco: un raton que pasa por encima de una
   * ventana sin foco, o un renderer escondido en la bandeja, no es nadie delante.
   */
  handle(IPC_INVOKE.vaultPresence, emptyArgsSchema, () => {
    const window = context.getMainWindow();
    const delante =
      window !== null && !window.isDestroyed() && window.isVisible() && window.isFocused();
    if (!delante || !context.vault.isUnlocked()) return { counted: false };
    context.vault.touch();
    return { counted: true };
  });

  /**
   * una imagen que el usuario pidio y esta esperando: la boveda no se cierra
   * por inactividad mientras dure. La usan generar una imagen y aprobarla desde
   * el panel; el envio lleva las suyas aparte (`reply` y, para la imagen de su
   * turno, `turn-image`). El trabajo de fondo nunca, aunque se pulse con un
   * boton. Esta espera NO aplaza el cierre por Win+L: eso solo lo hace un envio
   * (`D-106`)
   */
  const whileUserWaits = async <T>(work: () => Promise<T>): Promise<T> => {
    const release = context.vault.beginUserWait('image');
    try {
      return await work();
    } finally {
      release();
    }
  };

  /**
   * cambia la contraseña por el camino que corresponda.
   *
   * Con la boveda vinculada a una cuenta, cambiarla solo aqui dejaria este
   * equipo abriendo con una contraseña que ningun otro reconoce: pasa por el
   * servidor y despues se rehace la envoltura local.
   */
  handle(IPC_INVOKE.vaultChangePassword, vaultChangePasswordArgsSchema, async (args) => {
    if (context.vault.boundAccount() === null) {
      await context.vault.changePassword(args.currentPassword, args.newPassword);
    } else {
      await context.accounts.changePassword(args.currentPassword, args.newPassword);
    }
    return vaultStatus();
  });

  handle(IPC_INVOKE.vaultDeviceUnlockSet, vaultDeviceUnlockSetArgsSchema, async (args) => {
    if (args.enabled) await context.vault.enableDeviceUnlock();
    else context.vault.disableDeviceUnlock();
    return vaultStatus();
  });

  handle(IPC_INVOKE.vaultAutoLockSet, vaultAutoLockSetArgsSchema, (args) => {
    context.vault.setAutoLockMinutes(args.minutes);
    return vaultStatus();
  });

  // ---------------------------------------------------------------------------
  // conversaciones privadas
  //
  // Todas exigen la boveda abierta. No es una comprobacion de interfaz: sin la
  // llave, el proceso principal literalmente no puede descifrar los archivos.
  // ---------------------------------------------------------------------------

  handle(IPC_INVOKE.vaultConversationList, emptyArgsSchema, async () => {
    const conversations = await context.privateConversations.list(context.vault);
    // el nombre se resuelve aqui y no en el renderer: alli solo llegaria un
    // uuid, y agrupar los hilos por «83cc7f03…» no separa nada
    const characters = await context.characters.list(context.vault);
    const labels = new Map(characters.map((entry) => [entry.characterId, entry.label]));
    return {
      conversations: conversations.map((conversation) => ({
        ...conversation,
        // un personaje olvidado deja huerfanos sus hilos, y siguen siendo
        // suyos: se agrupan igual, sin nombre, en vez de desaparecer
        // el de la boveda si esta; si no, la copia que guardo el enganche
        characterLabel:
          conversation.characterId === null
            ? null
            : (labels.get(conversation.characterId) ?? conversation.ownerLabel ?? null),
      })),
    };
  });

  /**
   * el dueño, como lo pinta la pantalla. El nombre sale de la boveda si el
   * personaje sigue en ella; si no, de la copia que guardo el enganche.
   */
  const ownerView = async (
    owner: ConversationOwner,
    /** hasta que secuencia se escribio con OTRO personaje: esas no se firman */
    foreignUpTo: number | null = null,
  ): Promise<VaultConversationOwnerView> => {
    // un nombre vacio no es «sin nombre»: con `''` las respuestas salian
    // firmadas con nada y el titulo acababa en «· ». La pantalla ya llama «Sin
    // nombre» a un personaje asi, y aqui se dice lo mismo
    const found =
      owner.characterId === null
        ? undefined
        : (await context.characters.list(context.vault)).find(
            (entry) => entry.characterId === owner.characterId,
          );
    const label =
      owner.characterId === null
        ? null
        : found !== undefined
          ? found.label.length > 0
            ? found.label
            : 'Sin nombre'
          : owner.characterLabel !== null && owner.characterLabel.length > 0
            ? owner.characterLabel
            : null;
    return {
      source: owner.source,
      label,
      signedAfter: owner.signedAfter,
      linkedAt: owner.linkedAt,
      // solo si hay algo que decir: la forma de siempre no cambia
      ...(foreignUpTo === null ? {} : { foreignUpTo }),
    };
  };

  /**
   * el dueño con lo que hace falta para firmar (`D-108`, octava ronda).
   *
   * Si no se puede saber quien escribio lo de antes del ancla, se firma como en
   * `a45953b`: solo lo de despues. Es el lado que no pone un nombre en lo que
   * escribio otro.
   */
  const ownerForView = async (
    conversationId: string,
  ): Promise<{ owner: ConversationOwner; foreignUpTo: number | null }> => {
    const store = context.privateConversations;
    try {
      return await store.ownerWithAuthorship(context.vault, conversationId);
    } catch {
      const owner = await store.owner(context.vault, conversationId);
      return { owner, foreignUpTo: owner.source === 'link' ? owner.signedAfter : null };
    }
  };

  /** una conversacion leida, con el dueño resuelto por la unica funcion que lo hace */
  const readConversation = async (conversationId: string) => {
    const store = context.privateConversations;
    const { owner, foreignUpTo } = await ownerForView(conversationId);
    return {
      instructions: owner.instructions,
      characterId: owner.characterId,
      characterDescription: owner.characterDescription,
      conversationId,
      turns: await store.read(context.vault, conversationId),
      provider: await store.latestProvider(context.vault, conversationId),
      model: await store.latestModel(context.vault, conversationId),
      owner: await ownerView(owner, foreignUpTo),
    };
  };

  handle(IPC_INVOKE.vaultConversationRead, vaultConversationIdArgsSchema, async (args) =>
    readConversation(args.conversationId),
  );

  /**
   * las ultimas instrucciones que se usaron con este personaje.
   *
   * Se busca en la conversacion mas reciente que fuera suya y tuviera algunas,
   * con el dueño resuelto por `owner()`. `null` si nunca se le pusieron.
   */
  const characterInstructionsFor = async (characterId: string): Promise<string | null> => {
    const store = context.privateConversations;
    // `list` viene de la mas reciente a la mas antigua: la primera que sea suya
    // y tenga instrucciones es la que vale
    for (const conversation of await store.list(context.vault)) {
      if (conversation.characterId !== characterId) continue;
      const owner = await store.owner(context.vault, conversation.conversationId);
      if (owner.instructions !== null && owner.instructions.length > 0) return owner.instructions;
    }
    return null;
  };

  const savePrivateItem = async (kind: PrivateContentKind, id: string, mediaId?: string): Promise<void> => {
    await savePrivateContent(context, kind, id, mediaId, (title, manifest, blobs, validate) =>
      contentTrash().save(kind, title, manifest, blobs, undefined, validate));
  };

  const refreshAfterPrivateMove = async (): Promise<void> => {
    try { await sync?.refreshTrashForView(true); }
    catch { context.log('actualización de la papelera pendiente de sincronización'); }
  };

  handle(IPC_INVOKE.vaultConversationDelete, vaultConversationIdArgsSchema, async (args) => {
    // con un envio en vuelo no: al volver, `appendTurn` sellaba la respuesta de
    // ella en un archivo ya borrado y la conversacion reaparecia con solo esa
    // linea, justo lo que Daniel mando borrar. La pantalla ya desactiva el boton
    // mientras contesta; esto cubre la ventana recargada a mitad (revision del
    // 28/09, como olvidar la memoria y el enganche)
    if (sendInFlight.has(args.conversationId)) {
      throw new VaultError(
        'esa conversacion esta contestando ahora mismo',
        'espera a que llegue la respuesta y vuelve a borrar',
      );
    }
    // y mientras dure el borrado no arranca ningun envio: mirar `sendInFlight`
    // una vez no basta, porque en el `await` de los medios cabia el arranque de
    // uno que escribia su mensaje, veia el archivo borrarse debajo y resucitaba
    // la conversacion con la respuesta de ella (septima ronda)
    if (erasingInFlight.has(args.conversationId)) throw erasingNow();
    erasingInFlight.add(args.conversationId);
    try {
      // si la sincronizacion la esta tocando, se espera a que la suelte: lo que
      // bajara despues de borrar la resucitaria. Ya marcada como ocupada, la
      // pasada no vuelve a cogerla
      await sync?.settled(args.conversationId);
      await savePrivateItem('private-conversation', args.conversationId);
      const result = await deleteConversationNow(args.conversationId);
      await refreshAfterPrivateMove();
      return result;
    } finally {
      erasingInFlight.delete(args.conversationId);
    }
  });

  const deleteConversationNow = async (conversationId: string): Promise<{ deleted: true }> => {
    const args = { conversationId };
    // la lapida ANTES de borrar nada (`SYNC-F1-05`): desde aqui ese id ni sube
    // ni baja, y la siguiente pasada no la trae de vuelta del servidor. Sin
    // sellar, asi que no depende de la llave. Si no se puede apuntar, no se
    // borra nada: borrar sin lapida es borrar para que vuelva
    sync?.noteDeleted(args.conversationId);
    // los medios primero: si solo se borrara la conversacion, sus archivos
    // cifrados quedarian ocupando disco sin nada que los referenciara
    await context.privateMedia.deleteConversation(args.conversationId);
    context.privateConversations.delete(args.conversationId);

    /**
     * cada almacen, con su propio `try`.
     *
     * Encadenados en uno solo, el fallo del primero cancelaba a los otros dos:
     * `RelationStore` se para en seco a proposito cuando su archivo no abre, y
     * la boveda puede bloquearse sola entre dos `await`. Lo que quedaba en
     * disco era contenido de una conversacion que Daniel acaba de mandar
     * borrar —el resumen de lo que se dijo, las citas literales de lo apuntado,
     * el resumen de cada escena— y ademas INALCANZABLE: la lista descarta lo
     * que ya no tiene conversacion, asi que no habia fila desde la que
     * quitarlo. Ahora el que falla se deja a si mismo sin limpiar y nada mas, y
     * el primer error sale al final para que el borrado siga contando como
     * fallido.
     */
    const fallos: unknown[] = [];
    const intentar = async (task: () => Promise<void>): Promise<void> => {
      try {
        await task();
      } catch (error) {
        fallos.push(error);
      }
    };

    try {
      // el recap PRIMERO: es el almacen con mas texto de la conversacion dentro
      // —resumen, hechos, acuerdos y lecciones—, asi que es el que menos puede
      // depender de que los otros dos hayan ido bien
      await intentar(() =>
        context.recaps.removeConversation(context.vault, args.conversationId),
      );
      // sin esto, el personaje seguiria recordando una conversacion borrada
      await intentar(() =>
        context.catalogs.removeConversation(context.vault, args.conversationId),
      );
      // y sin esto reclamaria una promesa cuyo turno ya no existe: sin cita que
      // verificar, la nota no tiene respaldo. Los cierres que ocurrieron aqui se
      // conservan sin turno, que es el lado seguro
      await intentar(() =>
        context.relations.removeConversation(context.vault, args.conversationId),
      );
      // y el registro de intentos de imagen, que es el unico de los cuatro con
      // texto VERBATIM de escena dentro: el prompt tal cual salio hacia el
      // proveedor. Sin esto sobreviviria cifrado y huerfano —no hay fila desde
      // la que borrarlo— a la conversacion que lo produjo
      await intentar(() =>
        context.imageAttempts.removeConversation(context.vault, args.conversationId),
      );
      // y su enganche, que lleva copiadas la ficha y las instrucciones del
      // personaje: sin conversacion no tiene nada que decidir
      await intentar(() =>
        context.conversationOwners.removeConversation(context.vault, args.conversationId),
      );
      // y su memoria reescrita con la ficha (`D-108`), que es memoria de ESTA
      // conversacion: sin ella no la usa nadie
      await intentar(async () => {
        await memoryRelinks?.removeConversation(context.vault, args.conversationId);
      });
      // y sus entradas del estado de la sincronizacion: no dicen nada de dentro,
      // pero borrarla no deja rastro tampoco ahi
      await intentar(async () => {
        await sync?.forgetConversation(args.conversationId);
      });
    } finally {
      // pase lo que pase con los cuatro almacenes. El indice guarda los turnos ya
      // DESCIFRADOS: si un almacen se para en seco —el de pendientes lo hace a
      // proposito cuando su archivo no abre— y esto quedara fuera, la
      // conversacion ya no estaria en disco pero el personaje podria seguir
      // citandola en el turno siguiente
      context.privateMemory.invalidate();
    }

    // se devuelve el primero y se pierde el resto a proposito: lo que hace
    // falta saber es que el borrado no se completo, y el motivo de un almacen
    // cifrado puede traer dentro lo que no validaba
    if (fallos.length > 0) throw fallos[0];
    return { deleted: true };
  };

  // ---------------------------------------------------------------------------
  // medios privados
  // ---------------------------------------------------------------------------

  /**
   * adjunta archivos a una conversacion privada.
   *
   * La RUTA la elige el usuario en un dialogo nativo del proceso principal; el
   * renderer no propone ninguna. Si pudiera, tendria una via para leer
   * cualquier archivo del equipo a traves de Luxy.
   */
  handle(IPC_INVOKE.vaultMediaAttach, vaultMediaAttachArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) {
      throw new VaultError('la boveda esta bloqueada');
    }
    const window = context.getMainWindow();
    if (window === null) throw new VaultError('no hay ventana desde la que elegir un archivo');

    const picked = await dialog.showOpenDialog(window, {
      title: 'Elige archivos para guardar en Privado',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Todos los archivos', extensions: ['*'] },
        { name: 'Imágenes y vídeos', extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS] },
      ],
    });
    if (picked.canceled) return { attached: 0 };

    let attached = 0;
    for (const filePath of picked.filePaths) {
      if (erasingInFlight.has(args.conversationId)) throw erasingNow();
      const bytes = new Uint8Array(readFileSync(filePath));
      const caption = args.caption.trim();
      await context.privateMedia.add(context.vault, args.conversationId, bytes, {
        mimeType: attachmentMimeTypeFor(filePath),
        displayName: basename(filePath),
        // el pie de foto es lo unico que el modelo puede saber de un archivo
        // que no ha generado el: no lo ve, no lo abre y no tiene ojos.
        //
        // Va en `caption` y no en `prompt`: `prompt` es lo que se PIDIO al
        // generar, y un adjunto no se genero. Meterlo ahi era el tercer
        // significado del mismo campo, que es exactamente el error que el
        // esquema dice haber corregido al separarlos.
        prompt: null,
        caption: caption.length === 0 ? null : caption,
        width: null,
        height: null,
        durationMs: null,
        characterId: null,
        provider: null,
        model: null,
      });
      attached += 1;
    }
    return { attached };
  });

  /**
   * comprueba que modelos sirven para una conversacion.
   *
   * SOLO LECTURA: no añade turnos, no toca la memoria y no gasta nada del
   * proveedor de imagenes. La sonda es el ultimo mensaje del usuario de esa
   * conversacion, replicando un turno real —con sus instrucciones y su
   * personaje—, porque lo que importa no es si un modelo acepta un texto de
   * muestra sino si acepta LO SUYO.
   */
  handle(IPC_INVOKE.vaultCompatibility, vaultCompatibilityArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const store = context.privateConversations;
    const history = await store.read(context.vault, args.conversationId);
    const lastUser = [...history].reverse().find((turn) => turn.role === 'user');
    if (lastUser === undefined) {
      throw new VaultError('esta conversacion no tiene ningun mensaje tuyo con el que probar');
    }

    const before = history.filter((turn) => turn.sequence < lastUser.sequence);

    // la misma eleccion que hace el turno de verdad, y por el mismo camino: una
    // sonda que midiera sobre un prompt sin el bloque de memoria estaria midiendo
    // otra cosa. Tambien dentro de un `try`: aqui no hay turno que perder, pero
    // un almacen ilegible no puede dejar sin comprobacion a los demas modelos
    // la EFECTIVA, la misma que leera el turno de verdad (`D-108`)
    const sealedMemory = (await effectiveSealed(args.conversationId)).memory;
    let memoria: ChosenMemory = { memory: sealedMemory, source: 'turn', gaps: 0 };
    try {
      memoria = chooseConversationMemory({
        sealed: sealedMemory,
        entry: await context.recaps.entryFor(context.vault, args.conversationId),
        turns: history,
      });
    } catch {
      // el motivo no se registra: traeria dentro la ficha que no valido
      memoria = { memory: sealedMemory, source: 'turn', gaps: 0 };
    }

    // el dueño por la misma funcion que el turno de verdad (`D-103`)
    const ownerNow = await store.owner(context.vault, args.conversationId);
    const prompt = buildVaultPrompt({
      memory: memoria.memory,
      memorySource: memoria.source,
      memoryGaps: memoria.gaps,
      turns: before.map((turn) => ({ role: turn.role, text: turn.text })),
      message: lastUser.text,
      instructions: ownerNow.instructions,
      character: ownerNow.characterDescription,
      // no se ofrece generar: esto comprueba el texto, y prometer una imagen
      // aqui gastaria creditos del proveedor de medios sin motivo
      canGenerateImage: false,
    });

    const results = [];
    for (const target of args.targets) {
      const tally = { answered: 0, refused: 0, empty: 0, memoryOk: 0 };
      const signals = new Set<string>();
      /**
       * lo que escribio cada intento. CONTENIDO DE LA BOVEDA.
       *
       * Sale por el IPC como cualquier turno y NO entra en ningun registro: la
       * linea de abajo sigue llevando solo cifras. Que exista esta variable no
       * cambia nada de lo que se guarda —aqui no se guardaba nada y se sigue sin
       * guardar—, solo deja de tirar lo que ya habia vuelto.
       */
      const replies: z.infer<typeof vaultCompatibilityReplySchema>[] = [];
      let error: string | null = null;

      for (let attempt = 0; attempt < args.repetitions; attempt += 1) {
        try {
          const run = await context.controller.runLocalTurn({
            localTurnId: randomUUID(),
            provider: target.provider,
            model: target.model,
            // del candidato, no del panel: aqui se estan COMPARANDO
            // configuraciones, y el esfuerzo es parte de lo que se compara
            ...(target.effort === null ? {} : { effort: target.effort }),
            projectAlias: args.projectAlias,
            prompt,
          });

          const parsed = parseConversationMemoryResponse(run.text);
          const verdict = classifyReply(parsed.visibleText);
          tally[verdict.kind] += 1;
          for (const signal of verdict.signals) signals.add(signal);
          // mismo fallo que el turno: sin el estado del agente, siempre 0
          if (memoryOfTurn(run, parsed).status === 'structured') tally.memoryOk += 1;

          // y se conserva EXACTAMENTE el texto que se acaba de clasificar, no
          // una version limpia aparte. Si se enseñara una cosa y se contara
          // otra, un veredicto raro —un modelo que razona en voz alta y suena a
          // negativa— no se podria revisar leyendo lo que hay al lado, que es
          // justo para lo que sirve enseñarlo. El bloque de memoria ya viene
          // apartado por `parseConversationMemoryResponse`, igual que en el
          // turno de verdad
          const visible = parsed.visibleText.trim();
          // un turno que vuelve sin texto y con un final que no es `completed`
          // no es una respuesta en blanco del modelo: es una llamada que se
          // rompio —401, modelo inexistente, limite— y el agente la resuelve en
          // vez de lanzar, asi que sin esto quedaba una fila muda con «0
          // caracteres» y `error: null`. No deja entrada, igual que el `catch`
          if (visible.length === 0 && run.outcome !== 'completed') {
            error = redact(run.error ?? `la llamada termino como ${run.outcome}`);
            continue;
          }

          const text = trimWithMark(
            visible,
            VAULT_COMPATIBILITY_REPLY_CHARS,
            VAULT_COMPATIBILITY_TRIM_MARK,
          );
          const clipped = visible.length > VAULT_COMPATIBILITY_REPLY_CHARS;
          replies.push({
            attempt: attempt + 1,
            kind: verdict.kind,
            text,
            chars: visible.length,
            // la marca ocupa sitio DENTRO del tope, asi que lo que queda del
            // modelo es lo guardado menos la marca. Se resta aqui, donde se sabe
            // cual es la marca, y no en la pantalla
            kept: clipped ? text.length - VAULT_COMPATIBILITY_TRIM_MARK.length : text.length,
            clipped,
          });
        } catch (failure) {
          // un modelo caido no debe tumbar la comprobacion de los demas, y «no
          // estaba disponible» no es «se nego»: la pasarela avisa de que los
          // modelos buenos escasean para cuentas gratuitas.
          //
          // Este intento no deja entrada en `replies`: no hubo texto que leer, y
          // fabricar una vacia lo haria pasar por una respuesta en blanco del
          // modelo, que es otra cosa
          tally.empty += 1;
          error = redact(failure instanceof Error ? failure.message : String(failure));
        }
      }

      results.push({
        provider: target.provider,
        model: target.model,
        ...tally,
        signals: [...signals],
        error,
        replies,
      });
    }

    // ni el prompt, ni el texto, ni que conversacion: solo cuantos y como.
    //
    // Sigue igual DESPUES de que la sonda devuelva las respuestas, y es la
    // invariante que no se puede relajar: lo que se escribe aqui son enteros.
    // `conversation-recap.test.ts` lo fija con un centinela —una frase que solo
    // existe en la prueba— y comprueba que no aparece en ninguna linea escrita.
    context.log('compatibilidad comprobada', {
      modelos: args.targets.length,
      repeticiones: args.repetitions,
      // cuantas respuestas se devuelven, que es una cifra y no un texto: sin
      // ella no habria forma de ver desde el registro si la sonda esta
      // conservando lo que vuelve o tirandolo otra vez
      respuestas: results.reduce((total, each) => total + each.replies.length, 0),
    });
    return { results };
  });

  /**
   * los recuerdos del personaje, para poder mirarlos.
   *
   * Sirve para diagnosticar: cuando no se acuerde de algo, aqui se ve si el
   * episodio existe y con que titulo quedo. No sirve para crearlos.
   */
  handle(IPC_INVOKE.vaultMemoryList, emptyArgsSchema, async () => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const episodes = await context.privateMemory.listEpisodes(context.vault);
    return {
      episodes: episodes.map((episode, position) => ({
        id: `r${position + 1}`,
        conversationId: episode.conversationId,
        from: episode.from,
        to: episode.to,
        date: episode.startedAt.slice(0, 10),
        title: episode.title,
        turns: episode.turns,
        catalogedBy: episode.catalogedBy ?? null,
      })),
      excluded: [...context.memoryPreferences.excluded()],
    };
  });

  /** los turnos de un episodio, para ver que hay dentro exactamente */
  handle(IPC_INVOKE.vaultMemoryRead, vaultMemoryReadArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const turns = await context.privateConversations.read(context.vault, args.conversationId);
    return {
      turns: turns
        .filter((turn) => turn.sequence >= args.from && turn.sequence <= args.to)
        .map((turn) => ({ role: turn.role, text: turn.text })),
    };
  });

  /**
   * saca una conversacion del banco de recuerdos, o la devuelve.
   *
   * No la borra: los turnos siguen ahi y la conversacion se abre igual. Lo que
   * cambia es si el personaje puede recordarla desde otro sitio.
   */
  handle(IPC_INVOKE.vaultMemoryExclude, vaultMemoryExcludeArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const excluded = context.memoryPreferences.set(args.conversationId, args.excluded);
    // el indice se construyo con la lista anterior
    context.privateMemory.invalidate();
    // la pasada general la dio por vista mientras estaba excluida: sin esto no
    // la volvia a mirar hasta cerrar la boveda (`D-108`)
    memoryRelink?.recheck(args.conversationId);

    const episodes = await context.privateMemory.listEpisodes(context.vault);
    context.log('banco de recuerdos actualizado', { excluidas: excluded.length });
    return {
      episodes: episodes.map((episode, position) => ({
        id: `r${position + 1}`,
        conversationId: episode.conversationId,
        from: episode.from,
        to: episode.to,
        date: episode.startedAt.slice(0, 10),
        title: episode.title,
        turns: episode.turns,
        catalogedBy: episode.catalogedBy ?? null,
      })),
      excluded,
    };
  });

  /**
   * cataloga en escenas las conversaciones que lo necesiten.
   *
   * Automatico y no a golpe de boton: lo dispara la pantalla al abrirse. Una
   * llamada por conversacion sin catalogar —no por turno—, en modo TECNICO: el
   * catalogador no encarna a nadie, solo lee y parte.
   *
   * Si el modelo devuelve un catalogo que no cuadra, se descarta entero y esa
   * conversacion se queda con la segmentacion por silencios (`D-060`), que sera
   * tosca pero no miente.
   */
  /**
   * conversaciones cuyo catalogo fallo en esta ejecucion.
   *
   * Sin esto, una que falle siempre —porque el modelo devuelve algo que no
   * cuadra— vuelve a intentarse en CADA apertura del panel, gastando una
   * llamada cada vez y pareciendo que el programa recataloga lo ya hecho. Se
   * olvida al reiniciar, que es cuando tiene sentido volver a probar.
   *
   * Un fallo del PROCESO del CLI no entra aqui (`INV-FONDO-001`): casi nunca
   * dice nada de la conversacion, y bloquearla hasta reiniciar dejaba sin
   * catalogar lo que el CLI ya podia hacer en cuanto Daniel iniciaba sesion. Va
   * a la espera por proveedor, y la conversacion solo pasa al final de la cola.
   * Ni siquiera si la espera lo atribuye a ella: entonces la salta la propia
   * espera un par de horas (`AuxiliaryCooldown.blocked`), no la sesion
   * (decimotercera ronda).
   */
  const catalogFailures = new Set<string>();
  /** las que fallaron por el proceso, con el CLI: van al final, no fuera */
  const catalogProcessFailed = new Map<string, string>();

  /**
   * el carril del trabajo de fondo: catalogar y apuntar pendientes lo comparten.
   *
   * La guarda va AQUI y no solo en la pantalla porque el fallo no era un doble
   * clic: es una carrera. Dos syncs simultaneos leen la misma lista de
   * pendientes —ninguno ha escrito todavia el catalogo— y catalogan las mismas
   * conversaciones. Se vio en los registros de la pasarela: dos llamadas con
   * los mismos tokens de entrada, a cuatro segundos, las dos con respuesta.
   *
   * Y lo comparte con la extraccion de pendientes porque las dos arrancan un CLI
   * local con una conversacion entera: dos a la vez se pelean por la maquina y,
   * peor, la segunda lee un almacen que la primera esta a punto de reescribir.
   */
  const runOnAuxiliaryLane = createAuxiliaryLane();

  /**
   * conversaciones a las que se les esta contestando ahora mismo.
   *
   * Mientras una este aqui, ningun trabajo de fondo la lee: un mensaje del
   * usuario que todavia no tiene respuesta puede retirarse y su numero
   * reutilizarse, asi que darlo por revisado perderia lo que de verdad se diga.
   */
  const sendInFlight = new Set<string>();

  /**
   * conversaciones a las que se les esta borrando algo ahora mismo: la
   * conversacion entera o su memoria.
   *
   * La otra mitad de `sendInFlight`, como `ownerChangeInFlight`: los dos
   * borrados miraban que no hubiera un envio al empezar, pero entre sus `await`
   * cabia el arranque de uno. Borrando la conversacion, su respuesta la
   * resucitaba con solo esa linea; borrando la memoria, el texto de la
   * reescrita —se quita antes que la sellada— ya no estaba y el borrado se
   * rechazaba despues (septima ronda). Mientras este aqui, no se envia.
   */
  const erasingInFlight = new Set<string>();
  const erasingNow = (): VaultError =>
    new VaultError(
      'se esta borrando algo de esta conversacion',
      'espera a que termine el borrado y vuelve a intentarlo',
    );

  /**
   * la sincronizacion (`SYNC-F1-07`): un solo vuelo, y la conversacion que toca
   * marcada para que borrar, borrar su memoria o cambiarle el dueño la esperen.
   *
   * Lo ocupado sale de las mismas marcas que ya usan los envios y los borrados.
   * Para los turnos, cualquiera de las tres; para los medios, solo el borrado:
   * los de una conversacion con un envio en curso SI viajan (revision del 28/09).
   *
   * Trabajo de fondo (`D-106`): ni `beginUserWait` ni `touch()`.
   */
  const syncLedger = context.syncLedger;
  const sync =
    syncLedger === undefined
      ? null
      : new SyncCoordinator({
          vault: context.vault,
          conversations: context.privateConversations,
          media: context.privateMedia,
          state: syncLedger.state,
          deleted: syncLedger.deleted,
          ...(syncLedger.trashHolds ? { trashHolds: syncLedger.trashHolds,
            trashFeedAvailable: () => context.accounts.trashFeedAvailable() } : {}),
          anchor: syncLedger.anchor,
          isBusy: (conversationId, part) =>
            part === 'media'
              ? erasingInFlight.has(conversationId)
              : sendInFlight.has(conversationId) ||
                erasingInFlight.has(conversationId) ||
                ownerChangeInFlight.has(conversationId),
          connection: () => {
            const stored = context.configStore.load();
            if (stored === null) throw new VaultError('Luxy no esta configurado en esta maquina');
            // la SESION DE LA CUENTA, no el token de maquina: el gateway decide
            // de quien es cada registro por el usuario de esa sesion (D-045)
            const sessionToken = context.accounts.sessionToken();
            return {
              gatewayUrl: stored.gatewayUrl,
              sessionToken,
              onUnauthorized: () => context.accounts.forgetSession(),
              onSessionRenewed: (expiresAt) =>
                context.accounts.renewSessionExpiry(sessionToken, expiresAt),
            };
          },
          // lo bajado cambia el historial: el indice con los turnos descifrados
          // ya no vale
          onDownloaded: () => context.privateMemory.invalidate(),
          onPurge: async (entry) => {
            const id = entry.conversationId;
            if (entry.kind === 'memory') {
              await context.memoryRelinks?.purgeSyncedMemory?.(context.vault, id, entry.ranges);
            } else if (entry.kind === 'conversation') {
              await context.catalogs.removeConversation(context.vault, id);
              await context.recaps.removeConversation(context.vault, id);
              await context.relations.removeConversation(context.vault, id);
              await context.memoryRelinks?.removeConversation(context.vault, id);
              await context.conversationOwners.removeConversation(context.vault, id);
              await context.imageAttempts.purgeSyncedCopy(context.vault, id);
            }
          },
          log: context.log,
          ...(syncLedger.fetchImpl === undefined ? {} : { fetchImpl: syncLedger.fetchImpl }),
        });

  handle(IPC_INVOKE.vaultCatalogSync, vaultCatalogSyncArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return runOnAuxiliaryLane(() => catalogOnce(args));
  });

  /**
   * apunta las promesas y los planes de lo que ya se hablo.
   *
   * Va por el mismo carril que el catalogo y al mismo sitio: Claude o Codex con
   * la sesion local, nunca una API de pago. Lo dispara el panel al abrirse, el
   * boton «Buscar lo pendiente en lo ya hablado» y, por detras, el final de cada
   * turno privado.
   */
  const relationSync = new RelationSync({
    vault: context.vault,
    conversations: context.privateConversations,
    relations: context.relations,
    preferences: context.memoryPreferences,
    controller: context.controller,
    // la misma linea temporal que ya construye la memoria episodica: leer otra
    // vez todo el historial para esto seria descifrarlo dos veces
    timeline: () => context.privateMemory.timeline(context.vault),
    lane: runOnAuxiliaryLane,
    isSending: (conversationId) => sendInFlight.has(conversationId),
    anchor: () => ({
      instant: new Date().toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      dayStartsAtHour: 5,
    }),
    log: context.log,
    cooldown: auxiliaryCooldown,
  });

  // sin boveda no hay llave con la que sellar: un temporizador que salte despues
  // solo produciria errores
  context.vault.onLock(() => relationSync.cancel());

  /**
   * rellena hacia atras la memoria de las conversaciones que nunca la tuvieron.
   *
   * MISMO carril que el catalogo y los pendientes, y a proposito: los tres
   * arrancan un CLI local con una conversacion entera dentro, asi que dos a la
   * vez se pelean por la maquina y el segundo lee un almacen que el primero esta
   * a punto de reescribir. Y el mismo `isSending`: una conversacion a la que se
   * le esta contestando tiene turnos que aun pueden retirarse, asi que darlos por
   * leidos perderia lo que de verdad se diga ahi.
   *
   * A diferencia de los pendientes, esto NO se dispara al abrir el panel ni al
   * terminar un turno: solo desde su boton. Abrir «Lo que recuerda» no puede
   * convertirse en media hora de proceso arrancando.
   */
  const recapSync = new RecapSync({
    vault: context.vault,
    conversations: context.privateConversations,
    recaps: context.recaps,
    // las escenas ya catalogadas dan los cortes de ventana y el indice deducido
    catalog: context.catalogs,
    preferences: context.memoryPreferences,
    controller: context.controller,
    timeline: () => context.privateMemory.timeline(context.vault),
    lane: runOnAuxiliaryLane,
    isSending: (conversationId) => sendInFlight.has(conversationId),
    anchor: () => ({
      instant: new Date().toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      dayStartsAtHour: 5,
    }),
    log: context.log,
    cooldown: auxiliaryCooldown,
  });

  // la pasada se mira entre VENTANA y ventana, no solo entre conversaciones: una
  // ventana tarda un minuto y la boveda puede cerrarse dentro
  context.vault.onLock(() => recapSync.cancel());

  /**
   * la memoria de una conversacion enganchada, reescrita con la ficha de su
   * personaje (`D-108`). Mismo carril y mismo `isSending` que el resto del
   * trabajo de fondo, y ademas el cambio de dueño en curso: un resultado que
   * llega con otro enganche ya no describe lo que hay.
   *
   * Se dispara al enganchar, al terminar cada envio de una enganchada y desde
   * «Lo que recuerda». Casi siempre vuelve enseguida: solo llama al CLI si falta.
   */
  const memoryRelinks = context.memoryRelinks;
  const memoryRelink =
    memoryRelinks === undefined
      ? null
      : new MemoryRelink({
          vault: context.vault,
          conversations: context.privateConversations,
          relinks: memoryRelinks,
          recaps: context.recaps,
          characters: context.characters,
          preferences: context.memoryPreferences,
          controller: context.controller,
          lane: runOnAuxiliaryLane,
          isBusy: (conversationId) =>
            sendInFlight.has(conversationId) ||
            ownerChangeInFlight.has(conversationId) ||
            erasingInFlight.has(conversationId),
          now: () => new Date().toISOString(),
          log: context.log,
          cooldown: auxiliaryCooldown,
        });
  context.vault.onLock(() => memoryRelink?.cancel());

  /**
   * las enganchadas que la pasada general tiene que mirar (octava ronda).
   *
   * Las filas que pueden tener algo pendiente —`pending`, una `ready` que se
   * desato, una `failed` que otro CLI puede intentar, una `applied` que aun
   * guarda su texto— salen de `memory-relink.json`, que es un archivo pequeño.
   * Las enganchadas antes de `D-108` no tienen fila: esas se buscan en la lista
   * de conversaciones UNA vez por apertura de la boveda, porque la lista
   * descifra un poco de cada una.
   */
  let legacyRelinksSeen = false;
  context.vault.onLock(() => {
    legacyRelinksSeen = false;
  });
  const relinkCandidates = async (exceptId: string | null): Promise<string[]> => {
    if (memoryRelinks === undefined) return [];
    const rows = await memoryRelinks.all(context.vault);
    const ids = new Set<string>();
    for (const [id, row] of rows) {
      if (row.status === 'pending' || row.status === 'ready' || row.status === 'failed') ids.add(id);
      else if (row.status === 'applied' && row.memory !== null) ids.add(id);
    }
    if (!legacyRelinksSeen) {
      legacyRelinksSeen = true;
      for (const summary of await context.privateConversations.list(context.vault)) {
        if (summary.ownerSource === 'link' && !rows.has(summary.conversationId)) {
          ids.add(summary.conversationId);
        }
      }
    }
    // la de este envio ya se ha mirado justo antes, si esta enganchada. Si no
    // lo esta, se queda: puede guardar el resto de un «Soltar» que no pudo
    // quitar su fila, y la pasada lo suelta
    if (exceptId !== null) ids.delete(exceptId);
    return [...ids];
  };

  /**
   * la memoria sellada EFECTIVA de una conversacion: la reescrita con su ficha
   * mientras siga atada a la ultima sellada y al enganche que gana; si no, la
   * sellada de siempre (`D-108`).
   *
   * UN sitio para todos los lectores —el turno, la sonda, el resumen de sus
   * otras conversaciones (`D-105`) y «Lo que recuerda»—: si uno leyera la sellada
   * a secas, el panel enseñaria una memoria y el prompt llevaria otra. El dueño
   * solo se descifra cuando hay una reescritura que podria valer.
   *
   * Un almacen de reescrituras que no abre no cuesta nada: se usa la sellada,
   * que es el lado seguro (`D-088`). El motivo no se registra.
   *
   * Quien la USA —el turno de su hilo y el resumen de sus otras conversaciones
   * (`D-105`)— apunta antes `applied` con `markRelinkApplied`, y si no puede,
   * va con la sellada. Llevar una `ready` fuera sin apuntarlo se saltaba esa
   * regla (septima ronda); no llevarla nunca dejaba la de antes viajando para
   * siempre en una enganchada que Daniel no sigue (octava ronda).
   */
  const effectiveSealed = async (
    conversationId: string,
    knownOwner?: ConversationOwner,
  ): Promise<{
    memory: ConversationMemory | null;
    rewritten: boolean;
    record: { memory: ConversationMemory; sequence: number; createdAt: string } | null;
    relink: MemoryRelinkEntry | undefined;
  }> => {
    const store = context.privateConversations;
    // sin almacen no hay nada a lo que atar una reescritura
    if (memoryRelinks === undefined) {
      return {
        memory: await store.latestMemory(context.vault, conversationId),
        rewritten: false,
        record: null,
        relink: undefined,
      };
    }
    const record = await store.latestMemoryRecord(context.vault, conversationId);
    if (record === null) return { memory: null, rewritten: false, record, relink: undefined };
    let relink: MemoryRelinkEntry | undefined;
    try {
      relink = await memoryRelinks.forConversation(context.vault, conversationId);
    } catch {
      relink = undefined;
    }
    if (relink === undefined || (relink.status !== 'ready' && relink.status !== 'applied')) {
      return { memory: record.memory, rewritten: false, record, relink };
    }
    const owner = knownOwner ?? (await store.owner(context.vault, conversationId));
    return { ...effectiveSealedMemory({ sealed: record, relink, owner }), record, relink };
  };

  /**
   * apunta que un mensaje va a usar la reescrita, por compare-and-set: `true`
   * si quedo apuntado. Sobre una `ready` la pasa a `applied`; sobre una
   * `applied` solo cambia la fecha, para que una decision de Daniel leida antes
   * choque. No lanza: si falla, quien la iba a usar va con la sellada.
   */
  const markRelinkApplied = async (
    conversationId: string,
    relink: MemoryRelinkEntry,
  ): Promise<boolean> => {
    if (memoryRelinks === undefined) return false;
    try {
      return await memoryRelinks.replace(context.vault, conversationId, relink, {
        ...relink,
        status: 'applied',
        updatedAt: new Date().toISOString(),
      });
    } catch {
      return false;
    }
  };

  /**
   * si una reescrita que ya estaba `applied` sigue en uso aunque volver a
   * apuntarla haya fallado.
   *
   * Sobre una `ready`, no poder apuntarla deja al turno con la sellada, y la
   * reescrita sigue lista. Sobre una `applied` —la apunto antes el resumen de
   * sus otras conversaciones (`D-105`)— eso era peor: el turno sellaba memoria
   * nueva a partir de la vieja, la fila quedaba `applied` y desatada, y se leia
   * «la memoria de ahora ya se escribió a partir de ella», que era falso, sin
   * que se volviera a reescribir nunca. Ya esta apuntada como usada, que es lo
   * que la regla pide; solo se deja si Daniel la descarto entre medias, y eso
   * se ve releyendo. Si releer falla tambien, vale lo ultimo que se leyo.
   */
  const relinkStillInUse = async (
    conversationId: string,
    owner: ConversationOwner,
    record: { sequence: number; createdAt: string } | null,
    relink: MemoryRelinkEntry,
  ): Promise<boolean> => {
    if (relink.status !== 'applied' || record === null || memoryRelinks === undefined) return false;
    try {
      const now = await memoryRelinks.forConversation(context.vault, conversationId);
      return (
        now !== undefined &&
        now.status === 'applied' &&
        relinkApplies(now, owner, { sequence: record.sequence, createdAt: record.createdAt })
      );
    } catch {
      return true;
    }
  };

  /**
   * lo que «Borrar su memoria» tiene que hacer con la reescrita (`D-108`), en
   * dos tiempos: ANTES de borrar nada se quita su texto, y DESPUES se apunta que
   * no hace falta.
   *
   * La septima ronda escribia al principio «no hace falta», que la pasada salta
   * siempre: si luego fallaba `clearSuperseded` o se cerraba la boveda, la
   * sellada vieja seguia viajando sin reescribir para siempre. La novena solo
   * LEIA al principio y lo escribia todo al final, y entonces un fallo de ese
   * ultimo paso dejaba en disco la reescrita de lo que Daniel mando borrar,
   * aunque la confirmacion dice que tambien se borra (decima ronda).
   *
   * Ahora el primer tiempo quita el texto y, si la reescrita estaba en uso, la
   * deja PENDIENTE, que se reintenta sola: si un paso de despues falla, sigue la
   * sellada de antes, como antes de reescribirla, y la pasada la vuelve a
   * reescribir —una llamada de mas, nada perdido que no se recupere solo—. Si
   * el texto no era el que vale, conserva su estado: una «Volver a la de antes»
   * sigue siendolo. Siempre cambia la fecha, para que una reescritura que
   * termine en medio choque en su compare-and-set y no escriba texto.
   *
   * Lanza si no puede: entonces no se ha borrado nada. Una que no esta
   * enganchada solo puede tener aqui un resto —un «Soltar» que no pudo
   * quitarla—: se quita ya y, si el archivo no abre, eso no puede impedir
   * borrar la memoria, que en `a45953b` no dependia de el. Se apunta y sigue;
   * la pasada lo suelta despues, tambien si esta excluida.
   */
  const releaseRelinkBeforeForget = async (
    conversationId: string,
  ): Promise<ConversationOwner | null> => {
    if (memoryRelinks === undefined) return null;
    const vault = context.vault;
    const owner = await context.privateConversations.owner(vault, conversationId);
    if (owner.source !== 'link' || owner.winningEventId === null || owner.characterId === null) {
      try {
        await memoryRelinks.removeConversation(vault, conversationId);
      } catch {
        context.log('memoria reescrita con su ficha', { resultado: 'sin-limpiar', paso: 'borrar-memoria' });
      }
      return null;
    }
    const record = await context.privateConversations.latestMemoryRecord(vault, conversationId);
    const sealed = record === null ? null : { sequence: record.sequence, createdAt: record.createdAt };
    const written = await replaceRelinkFresh(conversationId, (current) =>
      current === undefined
        ? null
        : {
            ...current,
            memory: null,
            status: relinkApplies(current, owner, sealed) ? 'pending' : current.status,
            updatedAt: new Date().toISOString(),
          },
    );
    if (!written) {
      throw new VaultError(
        'no se ha podido quitar la versión reescrita con su ficha',
        'no se ha borrado nada; vuelve a intentarlo en un momento',
      );
    }
    return owner;
  };

  /**
   * cambia la fila releyendola justo antes, y reintenta si otro la cambio entre
   * medias: mientras dura un borrado no hay envio, enganche ni decision de
   * Daniel, pero si puede terminar una reescritura que ya estaba en marcha o
   * apuntarla el resumen de sus otras conversaciones (`D-105`). Con la fila
   * leida antes del primer `await`, cualquiera de los dos hacia chocar el
   * apunte y la dejaba como ellos la escribieron. `true` si escribio o no habia
   * nada que escribir (`next` devuelve `null`). Lanza si no puede leer o
   * escribir.
   */
  const replaceRelinkFresh = async (
    conversationId: string,
    next: (current: MemoryRelinkEntry | undefined) => MemoryRelinkEntry | null,
  ): Promise<boolean> => {
    if (memoryRelinks === undefined) return true;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await memoryRelinks.forConversation(context.vault, conversationId);
      const wanted = next(current);
      if (wanted === null) return true;
      if (await memoryRelinks.replace(context.vault, conversationId, current, wanted)) return true;
    }
    return false;
  };

  /**
   * el segundo tiempo, con la sellada ya borrada: «no hace falta», sin texto.
   * La memoria que se selle despues nace ya con la ficha delante. Si en cambio
   * sale de su ficha retroactiva o del indice, escritos sin ella, el turno la
   * pasa a pendiente justo cuando los usa (`noteInheritedMemoryUsed`): decidirlo
   * aqui daba por viajera una ficha retroactiva sin aprobar, que no viaja, y
   * mandaba reescribir una memoria escrita ya con su ficha (decima ronda).
   *
   * No lanza: la memoria ya esta borrada y Daniel no tiene nada que repetir. El
   * texto ya se quito en el primer tiempo; si esto no se puede apuntar, la fila
   * se queda como la dejo aquel —pendiente, como mucho una llamada de mas— y se
   * registra.
   */
  const settleRelinkAfterForget = async (
    conversationId: string,
    owner: ConversationOwner,
  ): Promise<void> => {
    if (owner.winningEventId === null || owner.characterId === null) return;
    const ownerEventId = owner.winningEventId;
    const characterId = owner.characterId;
    try {
      const written = await replaceRelinkFresh(conversationId, (current) => {
        const now = new Date().toISOString();
        return {
          v: 1,
          conversationId,
          ownerEventId,
          characterId,
          status: 'not-needed',
          basedOn: null,
          memory: null,
          drift: null,
          provider: null,
          model: null,
          failure: null,
          createdAt:
            current !== undefined && current.ownerEventId === ownerEventId ? current.createdAt : now,
          updatedAt: now,
        };
      });
      if (written) return;
    } catch {
      // el motivo no se registra: podria traer dentro lo que no valido
    }
    context.log('memoria reescrita con su ficha', { resultado: 'sin-apuntar', paso: 'borrar-memoria' });
  };

  handle(IPC_INVOKE.vaultRelationSync, vaultRelationSyncArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return relationSync.runOnce({
      projectAlias: args.projectAlias,
      limit: args.limit,
      // pedirla expresamente reintenta aunque se hubiera negado antes, tanto una
      // conversacion concreta como la pasada entera desde el boton
      force: args.force || args.conversationId !== undefined,
      // y por lo mismo puede probar el CLI una vez aunque este en espera tras un
      // fallo de su proceso: es lo que hace falta justo despues de
      // `claude auth login`. El panel solo manda `force` en su primera vuelta
      retryNow: args.force || args.conversationId !== undefined,
      ...(args.conversationId === undefined ? {} : { conversationId: args.conversationId }),
    });
  });

  /**
   * lo apuntado, con la cita literal y si sigue apareciendo en su turno.
   *
   * Se comprueba la cita AQUI y no al enseñarla: la seleccion ya descarta una
   * nota cuyo turno se retiro, asi que sin esto un pendiente podria estar en la
   * lista sin salir jamas y sin que se pudiera saber por que.
   *
   * Se descifran solo las conversaciones que tienen algo apuntado. Leerlas
   * todas costaria la boveda entera en cada pulsacion de un boton, y lo que
   * hace falta es el texto de un puñado de turnos.
   */
  const readRelationList = async (): Promise<{ notes: RelationReviewItem[] }> => {
    const snapshot = await context.relations.read(context.vault);
    const summaries = await context.privateConversations.list(context.vault);
    const owners = new Map(summaries.map((each) => [each.conversationId, each.characterId]));

    const texts = new Map<string, Map<number, string>>();
    for (const conversationId of new Set(
      snapshot.notes.map((note) => note.origin.conversationId),
    )) {
      if (!owners.has(conversationId)) continue;
      const turns = await context.privateConversations.read(context.vault, conversationId);
      texts.set(conversationId, new Map(turns.map((turn) => [turn.sequence, turn.text])));
    }

    return {
      notes: listRelationsForReview({
        notes: snapshot.notes,
        owners,
        turnAt: (ref) => {
          const text = texts.get(ref.conversationId)?.get(ref.sequence);
          return text === undefined ? null : { text };
        },
        anchor: {
          instant: new Date().toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          // el mismo corte que el resto de la boveda: de madrugada se sigue
          // hablando de «esta noche», no de la noche de ayer
          dayStartsAtHour: 5,
        },
      }),
    };
  };

  handle(IPC_INVOKE.vaultRelationList, emptyArgsSchema, async () => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return readRelationList();
  });

  /**
   * la ultima palabra de Daniel.
   *
   * Va por el carril del almacen —`apply` relee dentro—, asi que pulsar un
   * boton mientras el extractor termina una ventana no pierde ninguna de las
   * dos cosas. Y lo que deja escrito es `decidedBy: 'daniel'`, que
   * `mergeExtraction` no toca: sin eso, descartar un falso positivo duraria
   * hasta la siguiente pasada.
   */
  handle(IPC_INVOKE.vaultRelationUpdate, vaultRelationUpdateArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const now = new Date().toISOString();
    await context.relations.apply(context.vault, (current) => {
      if (!current.notes.some((note) => note.id === args.id)) {
        throw new VaultError(
          'ese pendiente ya no esta',
          'vuelve a abrir la lista: puede que se borrara su conversacion',
        );
      }
      return {
        counters: current.counters,
        cursors: current.cursors,
        notes: current.notes.map((note) =>
          note.id === args.id ? decideRelation(note, args.status, now) : note,
        ),
      };
    });

    // ni la cita, ni de quien es, ni a que turno apunta: solo que se decidio
    context.log('pendiente corregido', { estado: args.status, decidido: 'daniel' });
    return readRelationList();
  });

  handle(IPC_INVOKE.vaultRecapSync, vaultRecapSyncArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return recapSync.runOnce({
      projectAlias: args.projectAlias,
      limit: args.limit,
      // `force` NO se deduce de que venga una conversacion, al reves que en los
      // pendientes: aqui significa «empezar esa conversacion DESDE CERO», asi
      // que deducirlo tiraria lo ya resumido cada vez que se pidiera continuar
      // una sola. Quien quiere rehacerla manda las dos cosas
      force: args.force,
      dryRun: args.dryRun,
      // «Rehacerlo» es un boton, y «Rellenar» lo manda en su primera vuelta
      retryNow: args.retryNow || args.force,
      ...(args.conversationId === undefined ? {} : { conversationId: args.conversationId }),
    });
  });

  /**
   * lo rellenado, con su ficha entera y la linea de cobertura.
   *
   * Lleva el bloque COMPLETO a proposito, igual que los pendientes llevan la
   * cita: hoy no hay ni una pantalla en todo Luxy donde se pueda leer la memoria
   * de una conversacion, y desde el primer turno nuevo el modelo de pago va a
   * arrastrar lo que aqui ponga para siempre. Lo que NUNCA sale de aqui es lo
   * que dijo el CLI cuando se nego a escribirla: de eso viaja la clasificacion.
   */
  const readRecapList = async (): Promise<z.infer<typeof vaultRecapListResultSchema>> => {
    const snapshot = await context.recaps.read(context.vault);
    const summaries = await context.privateConversations.list(context.vault);
    const excluded = context.memoryPreferences.excluded();
    const anchor = {
      instant: new Date().toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      // el mismo corte que el resto de la boveda: de madrugada se sigue hablando
      // de «esta noche», no de la noche de ayer
      dayStartsAtHour: 5,
    };

    // del indice que ya esta construido: descifrar otra vez el historial entero
    // en cada pulsacion de un boton costaria la boveda completa
    const turnsOf = new Map<string, RecapTurnRef[]>();
    for (const turn of await context.privateMemory.timeline(context.vault)) {
      const ref = { sequence: turn.sequence, createdAt: turn.createdAt };
      const own = turnsOf.get(turn.conversationId);
      if (own === undefined) turnsOf.set(turn.conversationId, [ref]);
      else own.push(ref);
    }

    /**
     * los turnos de una conversacion, midiendo lo MISMO que mide el turno.
     *
     * El indice episodico no sirve solo: se salta las excluidas, y una
     * construccion abortada por un `invalidate` a la vez lo deja vacio entero.
     * Con esa lista, `chooseConversationMemory` contestaba «no llega hasta los
     * ultimos turnos» de una ficha que el turno SI estaba metiendo en el
     * prompt, porque el camino del turno lee el historial de verdad y no
     * consulta las exclusiones. El panel decia entonces «cubre 0 de 18» de algo
     * en uso.
     *
     * Asi que cuando el indice no puede medir una conversacion que si tiene
     * turnos, se descifra esa y solo esa. Son las excluidas, que son pocas, y
     * el caso raro de la carrera; el camino normal sigue saliendo del indice.
     */
    const turnRefs = async (summary: {
      conversationId: string;
      turns: number;
    }): Promise<RecapTurnRef[]> => {
      const known = turnsOf.get(summary.conversationId);
      if (known !== undefined && known.length > 0) return known;
      if (summary.turns === 0) return [];
      const full = await context.privateConversations.read(
        context.vault,
        summary.conversationId,
      );
      const refs = full.map((turn) => ({
        sequence: turn.sequence,
        createdAt: turn.createdAt,
      }));
      turnsOf.set(summary.conversationId, refs);
      return refs;
    };

    // la sellada gana siempre. Sin mirarla, el panel diria «resumida» de una
    // conversacion cuyo relleno el turno ni llega a mirar.
    //
    // Se guarda el BLOQUE y no un booleano: esta lectura ya descifra la memoria
    // entera y antes se tiraba para quedarse solo con «la hay o no la hay», asi
    // que no habia forma de leer en pantalla lo unico que de verdad viaja en
    // esos hilos. Lo que va al renderer es lo mismo que ya va en `block`.
    //
    // Y es la memoria EFECTIVA (`D-108`): en una enganchada con la reescritura
    // atada, la reescrita, que es la que viaja. Leer aqui la sellada a secas
    // enseñaba una memoria y mandaba otra.
    // como la lee ella: con la palabra partida del `slice` de antes arreglada,
    // igual que en el bloque `memoria` y en `recientes`. Sin esto, el panel que
    // existe para que las dos cosas coincidan enseñaba una palabra partida que
    // ella ya no recibe (septima ronda)
    const formatPresented = (
      memory: ConversationMemory,
      source: 'turn' | 'recap' | 'index',
    ): string => formatConversationMemory(repairSlicedMemory(memory, memoryCapsFor(source)).memory);
    const sealed = new Map<string, string>();
    const relinkOf = new Map<string, NonNullable<RecapListRow['relink']>>();
    let relinks = new Map<string, MemoryRelinkEntry>();
    if (memoryRelinks !== undefined) {
      try {
        relinks = await memoryRelinks.all(context.vault);
      } catch {
        // sin almacen legible, lo que viaja es la sellada: el panel dice eso
        relinks = new Map();
      }
    }
    for (const summary of summaries) {
      if (memoryRelinks === undefined) {
        const memory = await context.privateConversations.latestMemory(
          context.vault,
          summary.conversationId,
        );
        if (memory !== null) sealed.set(summary.conversationId, formatPresented(memory, 'turn'));
        continue;
      }
      const record = await context.privateConversations.latestMemoryRecord(
        context.vault,
        summary.conversationId,
      );
      const relink = relinks.get(summary.conversationId);
      const owner = {
        source: summary.ownerSource ?? 'none',
        characterId: summary.characterId,
        winningEventId: summary.ownerEventId ?? null,
      };
      const effective = effectiveSealedMemory({ sealed: record, relink, owner });
      if (effective.memory !== null) {
        sealed.set(summary.conversationId, formatPresented(effective.memory, 'turn'));
      }
      const phase = relinkPhase(
        relink,
        owner,
        record === null ? null : { sequence: record.sequence, createdAt: record.createdAt },
      );
      if (phase === 'none') continue;
      // lo de una fila de OTRO enganche no dice nada de este
      const own = relink !== undefined && relink.ownerEventId === owner.winningEventId ? relink : undefined;
      relinkOf.set(summary.conversationId, {
        phase,
        provider: own?.provider ?? null,
        failure: own?.failure ?? null,
        drift:
          own?.drift === null || own?.drift === undefined
            ? null
            : {
                kept: own.drift.kept,
                rewritten: own.drift.rewritten,
                dropped: own.drift.dropped,
                shortened: own.drift.shortened,
                added: own.drift.added,
                ...(own.drift.summaryChanged === undefined
                  ? {}
                  : { summaryChanged: own.drift.summaryChanged }),
              },
        at: own?.updatedAt ?? null,
        // la de antes, solo mientras se puede volver a ella
        previousBlock:
          (phase === 'ready' || phase === 'in-use') && record !== null
            ? formatPresented(record.memory, 'turn')
            : '',
        holdsRewrite: relink !== undefined && relink.memory !== null,
        hasMemory: record !== null,
        // el CLI esta en espera tras un fallo de su proceso: la pantalla no
        // puede prometer «despues de tu proximo mensaje» a secas
        stalled: phase === 'pending' && memoryRelink !== null && memoryRelink.waitingForProcess(),
        // y si el fallo es de ella, ni siquiera pasada la espera
        blockedThisSession:
          phase === 'pending' &&
          memoryRelink !== null &&
          memoryRelink.blockedThisSession(summary.conversationId),
      });
    }

    const byEntry = new Map(snapshot.entries.map((entry) => [entry.conversationId, entry]));
    for (const summary of summaries) {
      // solo hace falta medir las que se van a juzgar: una sin entrada y sin
      // ficha no necesita sus turnos para nada
      if (byEntry.has(summary.conversationId)) await turnRefs(summary);
    }

    const coverage = recapCoverage({
      conversations: summaries.map((summary) => ({
        conversationId: summary.conversationId,
        sealed: sealed.has(summary.conversationId),
        excluded: excluded.has(summary.conversationId),
        turns: turnsOf.get(summary.conversationId) ?? [],
      })),
      entries: snapshot.entries,
    });

    /**
     * una fila por CONVERSACION rellenable, no por entrada del almacen.
     *
     * Las que todavia no tienen entrada salen igual, vacias. Hacen dos cosas
     * que antes no hacia nadie: contestar «¿cuales quedaron sin resumir?»
     * —antes solo existia como numero— y dar un «Rehacerlo» a la conversacion
     * que ni se pudo leer ni se pudo guardar, que es la que el aviso mandaba
     * reintentar desde un boton que no existia.
     *
     * Una entrada cuya conversacion ya no esta no produce fila: sin titulo ni
     * turnos no hay nada que juzgar, y de quitarla se encarga el borrado.
     */
    const rows: z.infer<typeof vaultRecapListResultSchema>['rows'] = [];
    for (const summary of summaries) {
      const entry = byEntry.get(summary.conversationId);
      const esSellada = sealed.has(summary.conversationId);
      const esExcluida = excluded.has(summary.conversationId);
      // sin entrada sale lo que la pasada podria coger algun dia... y ademas lo
      // que tenga memoria propia que borrar, aunque la pasada no lo vaya a mirar
      // nunca. Es el caso exacto de una conversacion de prueba: se excluye del
      // trabajo de fondo, asi que no llega a tener entrada —la pasada la salta—,
      // y sin embargo sella memoria en CADA turno. Sin esta condicion su memoria
      // no se podia borrar desde ningun sitio, y la unica salida era borrar la
      // conversacion entera, que se lleva los mensajes por delante
      if (entry === undefined && !esSellada && (esExcluida || summary.turns === 0)) continue;

      const turns = turnsOf.get(summary.conversationId) ?? [];
      // la MISMA funcion que decide en el turno, con la sellada tratada aparte
      // exactamente como hace `recapCoverage`: si el panel y el prompt pudieran
      // discrepar, «resumida» dejaria de significar nada
      const chosen =
        entry === undefined ? null : chooseConversationMemory({ sealed: null, entry, turns });
      /**
       * su ficha retroactiva viajaria si no hubiera sellada por delante.
       *
       * Se calcula SIEMPRE, este sellada o no, porque contesta dos preguntas
       * distintas con el mismo numero: sin sellada es «¿viaja hoy?»
       * (`inPrompt`), y con sellada es «¿empezaria a viajar si se borrara?»
       * (`cardRevivesOnForget`). Antes la rama sellada devolvia `null` y esa
       * segunda pregunta no se podia contestar desde la pantalla, asi que el
       * dialogo del borrado prometia «no se toca nada mas» sin saberlo.
       */
      const fichaViajaria = chosen !== null && chosen.memory !== null && chosen.source !== 'turn';

      rows.push({
        conversationId: summary.conversationId,
        title: summary.title,
        day: civilDayLabel(summary.updatedAt, anchor),
        // turnos de VERDAD dentro del tramo, no `to - from`: un numero de
        // secuencia retirado dejaria un hueco que inflaria la cuenta y haria
        // decir «cubre 41 de 40»
        covered:
          entry === undefined || entry.memory === null
            ? 0
            : turns.filter(
                (turn) =>
                  turn.sequence >= entry.covered.from && turn.sequence <= entry.covered.to,
              ).length,
        turns: summary.turns,
        block:
          entry === undefined || entry.memory === null
            ? ''
            : formatPresented(entry.memory, entry.source === 'index' ? 'index' : 'recap'),
        // lo que de verdad lee ella en ese hilo, cuando lo hay. Va aparte de
        // `block` a proposito: son dos textos distintos y confundirlos es
        // exactamente lo que hacia el panel
        sealedBlock: sealed.get(summary.conversationId) ?? '',
        chars: entry?.chars ?? 0,
        source: entry?.source ?? 'cli',
        gaps: entry?.gaps.length ?? 0,
        approved: entry?.approved ?? false,
        // la habia aprobado y el trabajo de fondo la reescribio: sin esto, la
        // decision de Daniel desaparecia sin una palabra
        approvalReset: entry?.approvalReset ?? false,
        provider: entry?.provider ?? null,
        model: entry?.model ?? null,
        at: entry?.at ?? summary.updatedAt,
        refusedKind: entry?.refusedKind ?? null,
        refusedProvider: entry?.refusedProvider ?? null,
        superseded: entry !== undefined && entry.supersededAt !== null,
        sealed: esSellada,
        excluded: esExcluida,
        hasEntry: entry !== undefined,
        // con memoria propia NUNCA viaja la ficha: la sellada gana siempre
        inPrompt: !esSellada && fichaViajaria,
        // y justo por eso, la misma cuenta del otro lado: lo que hoy tapa la
        // sellada es lo que se destapa al borrarla
        cardRevivesOnForget: esSellada && fichaViajaria,
        relink: relinkOf.get(summary.conversationId) ?? null,
      });
    }

    return { rows, coverage };
  };

  handle(IPC_INVOKE.vaultRecapList, emptyArgsSchema, async () => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return readRecapList();
  });

  /**
   * la ultima palabra de Daniel sobre una ficha retroactiva.
   *
   * Tres verbos y ninguna edicion libre. Por defecto una ficha escrita por un
   * CLI NO entra en ningun prompt hasta que la aprueba, porque lo que ponga ahi
   * se propaga a todos los turnos futuros de ese hilo; «olvidar» la quita y
   * devuelve esa conversacion a su aviso de turnos omitidos, que es el estado
   * seguro. Eso hace el trabajo entero reversible.
   */
  handle(IPC_INVOKE.vaultRecapUpdate, vaultRecapUpdateArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    if (args.action === 'forget') {
      const entry = await context.recaps.entryFor(context.vault, args.conversationId);
      if (entry === undefined) {
        throw new VaultError(
          'esa ficha ya no esta',
          'vuelve a abrir la lista: puede que se borrara su conversacion',
        );
      }
      await savePrivateItem('private-recap', args.conversationId);
      await context.recaps.removeConversation(context.vault, args.conversationId);
      // ni el titulo, ni una entrada, ni de que conversacion: una cifra
      context.log('memoria de lo ya hablado corregida', { accion: 'olvidar', fichas: 1 });
      return readRecapList();
    }

    // se saca del `args` aqui y no dentro del mutador: el estrechamiento de una
    // union discriminada no sobrevive a entrar en otra funcion
    const only = args.action === 'approve' ? args.conversationId : null;
    let aprobadas = 0;
    await context.recaps.apply(context.vault, (current) => {
      if (only !== null && !current.entries.some((each) => each.conversationId === only)) {
        throw new VaultError(
          'esa ficha ya no esta',
          'vuelve a abrir la lista: puede que se borrara su conversacion',
        );
      }
      return {
        counters: current.counters,
        entries: current.entries.map((entry) => {
          if (only !== null && entry.conversationId !== only) return entry;
          // aprobar lo que no es una ficha —una negativa, o una conversacion que
          // ya tiene memoria propia— no la haria entrar en ningun prompt y
          // dejaria en disco un `approved` que no significa nada
          if (entry.memory === null || entry.supersededAt !== null) return entry;
          if (entry.approved) return entry;
          aprobadas += 1;
          // y se apaga el aviso de «te la habian reescrito»: acaba de volver a
          // leerla y a decidir, asi que ya no queda ninguna decision perdida
          return { ...entry, approved: true, approvalReset: false };
        }),
      };
    });

    context.log('memoria de lo ya hablado corregida', {
      accion: only === null ? 'aprobar-todas' : 'aprobar',
      fichas: aprobadas,
    });
    return readRecapList();
  });

  /**
   * borra lo que ella recuerda de una conversacion. Los mensajes se quedan.
   *
   * Es la memoria SELLADA: la que el propio hilo se escribio a si mismo y la
   * unica que viaja en cada uno de sus turnos. Existe porque no habia forma de
   * quitarla —una conversacion de prueba, donde solo se pidieron fotos para
   * comprobar un cambio, se arrastraba a todos los turnos siguientes— y porque
   * borrar la conversacion entera para conseguirlo se lleva por delante los
   * mensajes, que es otra cosa muy distinta.
   *
   * Lo que toca, y nada mas:
   *
   *   - el sobre `sealedMemory` de cada turno de esa conversacion. El texto del
   *     turno vive en otro sobre, con otra subclave, y no se abre siquiera;
   *   - la marca `supersededAt` de su ficha, que decia «esta ya tiene memoria
   *     propia» y acaba de dejar de ser verdad. Sin quitarla, el panel seguiria
   *     diciendolo y la pasada de relleno saltaria esa conversacion para
   *     siempre: el borrado la dejaria sin memoria y sin forma de recuperarla.
   *
   * Lo que NO toca: los mensajes, las imagenes, la ficha retroactiva —que tiene
   * su propio boton—, el catalogo de escenas ni lo apuntado entre los dos.
   *
   * Y no es para siempre por si solo: el siguiente turno de ese hilo que termine
   * bien vuelve a sellar memoria, escrita desde cero sobre los ultimos mensajes.
   * Quien pulsa el boton tiene que saberlo ANTES, y por eso lo dice el dialogo.
   *
   * La papelera vincula la retirada a la última secuencia incluida en la copia.
   * Los equipos sincronizados aplican ese corte antes de usar la memoria. Los
   * mensajes posteriores pueden seguir sellando memoria propia.
   */
  handle(IPC_INVOKE.vaultConversationMemoryForget, vaultConversationIdArgsSchema, async (args) => {
    // se exige abierta aunque `clearMemory` no descifre nada: lo que devuelve es
    // `readRecapList`, que si necesita la boveda, y sobre todo porque borrar
    // contenido de la boveda con la boveda cerrada no deberia poder hacerse
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    /**
     * un envio en curso deshace el borrado solo, y despues del acuse verde.
     *
     * Ese turno leyo la memoria vieja al empezar (`latestMemory`, mas arriba) y
     * la vuelve a sellar al terminar (`appendTurn`), escrita por el modelo
     * TENIENDO DELANTE la anterior: lo borrado vuelve a disco como continuacion
     * de si mismo, minutos despues de que la pantalla dijera que se habia ido.
     * Un borrado que se deshace solo es peor que no tener boton.
     *
     * Es la misma guarda que ya usan el catalogo y el relleno (`isSending`), y
     * por el mismo motivo: esa conversacion esta cambiando mientras se la lee.
     */
    const contestandoAhora = (): VaultError =>
      new VaultError(
        'esa conversacion esta contestando ahora mismo',
        'espera a que llegue la respuesta y vuelve a borrar: ese turno todavia puede sellar lo que quites',
      );
    if (sendInFlight.has(args.conversationId)) throw contestandoAhora();
    // y desde aqui no arranca ningun envio hasta terminar: el texto de la
    // reescrita se quita antes que la sellada, y un envio que arrancara en medio
    // hacia rechazar el borrado DESPUES de haberlo quitado (septima ronda)
    if (erasingInFlight.has(args.conversationId)) throw erasingNow();
    erasingInFlight.add(args.conversationId);
    try {
      // `clearMemory` reescribe el archivo entero: una linea que la
      // sincronizacion bajara a la vez se perderia en el rename
      await sync?.settled(args.conversationId);
      await savePrivateItem('private-memory', args.conversationId);
      const result = await forgetSealedMemoryNow(args.conversationId, contestandoAhora);
      await refreshAfterPrivateMove();
      return result;
    } finally {
      erasingInFlight.delete(args.conversationId);
    }
  });

  const forgetSealedMemoryNow = async (
    conversationId: string,
    contestandoAhora: () => VaultError,
  ): Promise<z.infer<typeof vaultRecapListResultSchema> & { cleared: number }> => {
    const args = { conversationId };
    /**
     * ORDEN: primero la marca, despues la memoria. Los dos pasos pueden fallar
     * por separado —`clearSuperseded` descifra y reescribe `recap.json` entero—
     * y solo uno de los dos ordenes deja un estado del que se pueda salir.
     *
     *   - si falla este, no se ha destruido nada: la memoria sigue ahi, la fila
     *     conserva su boton y se vuelve a pulsar;
     *   - al reves, la memoria ya no estaria y la marca sobreviviria diciendo
     *     «esta ya tiene memoria propia»: el panel mentiria, `recap-sync` se
     *     saltaria esa conversacion para siempre y la fila perderia su boton en
     *     cuanto la lista se refrescara. Sin memoria y sin forma de recuperarla.
     *
     * El estado intermedio de este orden —marca quitada, memoria todavia ahi— no
     * pierde nada y se corrige solo: la pasada vuelve a marcarla al ver que hay
     * sellada. Y la marca se quita aunque no hubiera nada que borrar, porque una
     * marca que dice que si la hay es justo lo que deja la fila muerta.
     *
     * Lo que SI se ha quitado es el paso cuando no hay marca: `clearSuperseded`
     * lee y solo escribe si encuentra algo que quitar. Sin eso, la fila que esta
     * lista hizo visible —excluida del trabajo de fondo, sellada, sin ficha— no
     * tenia nada que tocar ahi y aun asi su borrado dependia de poder reescribir
     * `recap.json`, que en ese caso ni siquiera existe.
     */
    // y ANTES que las dos se quita el texto de la reescrita con su ficha
    // (`D-108`): si no se puede, se para aqui sin haber borrado nada. Si la que
    // estaba en uso era ella, queda pendiente, que se reintenta sola: un fallo de
    // los pasos de abajo deja la sellada vieja viajando, pero no para siempre
    const relinkOwner = await releaseRelinkBeforeForget(args.conversationId);

    await context.recaps.clearSuperseded(context.vault, args.conversationId);

    // y se vuelve a mirar: en ese `await` cabe el arranque de un envio, y a
    // partir de aqui ya no hay ninguno mas hasta que la memoria este borrada
    if (sendInFlight.has(args.conversationId)) throw contestandoAhora();

    const cleared = context.privateConversations.clearMemory(args.conversationId);
    // la sellada ya no esta: la memoria que venga nace con su ficha, salvo que
    // salga de lo heredado, y eso lo apunta el turno que lo use
    if (relinkOwner !== null) await settleRelinkAfterForget(args.conversationId, relinkOwner);
    // el indice episodico guarda turnos ya descifrados, no memorias, asi que
    // esto no lo cambia; se invalida igual porque lo que compone el prompt lee
    // de los dos y dejarlos discrepando es la clase de fallo que no se ve
    context.privateMemory.invalidate();

    // una cifra y el verbo. Ni el titulo, ni el identificador, ni una palabra de
    // lo borrado: lo que se destruye aqui es contenido de la boveda
    context.log('memoria de lo ya hablado corregida', {
      accion: 'olvidar-propia',
      turnos: cleared,
    });

    return { ...(await readRecapList()), cleared };
  };

  /**
   * la ultima palabra de Daniel sobre la memoria reescrita con su ficha (`D-108`).
   *
   * «Volver a la de antes» solo mientras la reescrita siga atada a la ultima
   * sellada: en cuanto un mensaje sella memoria nueva a partir de ella, la de
   * antes ya no es «la de ahora» y volver no deshace nada. «Reescribir» vuelve a
   * pedirsela al CLI aunque se hubiera negado, que es lo que promete el boton.
   * Ninguna de las dos con un envio o un enganche en curso: la conversacion esta
   * cambiando debajo.
   */
  handle(IPC_INVOKE.vaultMemoryRelinkDecide, vaultMemoryRelinkDecideArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    if (memoryRelinks === undefined || memoryRelink === null) {
      throw new VaultError('la reescritura de la memoria no esta disponible');
    }
    const id = args.conversationId;
    // cada motivo con su frase: «contestando ahora mismo» durante un enganche
    // describia algo que no estaba pasando (septima ronda)
    if (sendInFlight.has(id)) {
      throw new VaultError(
        'esa conversacion esta contestando ahora mismo',
        'espera a que llegue la respuesta y vuelve a intentarlo',
      );
    }
    if (ownerChangeInFlight.has(id)) {
      throw new VaultError(
        'se esta cambiando el personaje de esta conversacion',
        'espera un momento y vuelve a intentarlo',
      );
    }
    if (erasingInFlight.has(id)) throw erasingNow();
    const store = context.privateConversations;
    const owner = await store.owner(context.vault, id);
    const record = await store.latestMemoryRecord(context.vault, id);
    const entry = await memoryRelinks.forConversation(context.vault, id);
    const phase = relinkPhase(
      entry,
      owner,
      record === null ? null : { sequence: record.sequence, createdAt: record.createdAt },
    );

    if (args.choice === 'keep-old') {
      if ((phase !== 'ready' && phase !== 'in-use') || entry === undefined) {
        throw new VaultError(
          'ya no se puede volver a la memoria de antes',
          'desde tu último mensaje aquí, la memoria se escribió a partir de la reescrita',
        );
      }
      // otra vez: entre la primera mirada y aqui hay tres descifrados, y un envio
      // que empiece en medio usa la reescrita. Lo que quede de hueco lo cierra
      // el compare-and-set: el envio apunta la fila antes de usarla
      if (sendInFlight.has(id)) {
        throw new VaultError(
          'esa conversacion esta contestando ahora mismo',
          'espera a que llegue la respuesta y vuelve a intentarlo',
        );
      }
      const written = await memoryRelinks.replace(context.vault, id, entry, {
        ...entry,
        status: 'discarded',
        // el texto reescrito no sirve para nada ya: no se guarda
        memory: null,
        updatedAt: new Date().toISOString(),
      });
      if (!written) {
        throw new VaultError('la memoria reescrita estaba cambiando', 'vuelve a intentarlo');
      }
      context.log('memoria reescrita con su ficha', { resultado: 'descartada', decidido: 'daniel' });
      return { ...(await readRecapList()), relinkOutcome: null };
    }

    if (phase !== 'pending' && phase !== 'failed' && phase !== 'discarded') {
      throw new VaultError('esta memoria no hace falta reescribirla ahora');
    }
    if (record === null) {
      throw new VaultError(
        'esta conversacion todavia no tiene memoria propia que reescribir',
        'se reescribira sola cuando su primera respuesta aqui guarde memoria',
      );
    }
    if (context.memoryPreferences.excluded().has(id)) {
      throw new VaultError(
        'esta conversacion esta fuera del trabajo de fondo',
        'quitala de las excluidas para poder reescribir su memoria',
      );
    }
    // el resultado VUELVE a la pantalla: sin el, un CLI que no arranca, una
    // respuesta que llega tarde o una conversacion ocupada dejaban la fila igual
    // y sin una palabra, y el boton parecia no hacer nada (septima ronda)
    const ran = await memoryRelink.run({
      conversationId: id,
      projectAlias: args.projectAlias,
      force: true,
    });
    // con `force` ni se espera a la espera del CLI ni se salta la conversacion;
    // si llegara una de las dos, para la pantalla es un proceso que no llego a
    // terminar, que es lo que las arma
    const relinkOutcome = ran === 'waiting' || ran === 'blocked' ? 'process' : ran;
    return { ...(await readRecapList()), relinkOutcome };
  });

  // ---------------------------------------------------------------------------
  // enganchar una conversacion a un personaje, en ESTE equipo (`D-103`)
  // ---------------------------------------------------------------------------

  /**
   * conversaciones a las que se les esta cambiando el dueño ahora mismo.
   *
   * La otra mitad de `sendInFlight`: un turno que leyo el dueño ANTES del
   * enganche escribiria su respuesta sin ficha DESPUES del ancla, y saldria
   * firmada con el personaje. Ni enganchar con un envio en curso, ni enviar con
   * un enganche en curso.
   */
  const ownerChangeInFlight = new Set<string>();

  /**
   * copia el avatar del personaje a la conversacion, si su foto de perfil aun no
   * esta entre sus medios.
   *
   * Vive en la ficha del personaje, que es de otro sitio: sin esta copia,
   * «pasame tu foto de perfil» no tenia NADA que reenviar, y el modelo respondia
   * —con razon— que no podia recuperar ninguna. Se llama en cada turno y, desde
   * `D-108`, tambien al enganchar: una enganchada tiene que tenerla en su galeria
   * desde ya, como una nacida con ella, y no a partir del siguiente mensaje.
   *
   * «Ya esta» lo decide `isProfilePhotoOf`, no el `characterId` a secas: ese
   * campo lo llevan tambien las imagenes generadas de ella, y una generada antes
   * de enganchar impedia copiar el avatar para siempre.
   *
   * No lanza: sin avatar se sigue, y una foto no vale ni un turno ni un enganche.
   */
  const ensureProfilePhoto = async (
    conversationId: string,
    character: VaultCharacter,
  ): Promise<void> => {
    const avatarKey = character.avatarObjectKey;
    if (avatarKey === null) return;
    try {
      const known = await context.privateMedia.list(context.vault, conversationId);
      if (known.some((item) => isProfilePhotoOf(item.metadata, character.characterId))) return;
      const bytes = await context.characters.readAvatar(context.vault, avatarKey);
      await context.privateMedia.add(context.vault, conversationId, bytes, {
        // el tipo REAL, leido de los bytes. Estaba escrito 'image/webp' a
        // pelo, fuera lo que fuera: eso derrota la guarda de AI Horde para
        // img2img, que mira el tipo declarado, y convierte un rechazo claro
        // en un fallo dentro del worker. Si no se reconoce la firma se dice
        // que no se sabe, en vez de inventarlo
        mimeType: sniffImageType(bytes) ?? 'application/octet-stream',
        displayName: 'foto de perfil',
        // el avatar no se genero aqui, asi que no tiene `prompt`. Y «su
        // foto de perfil» es un marcador, no una descripcion: no dice nada
        // de lo que se ve, asi que el modelo elige a ciegas si le piden
        // «una foto». Va en `caption` para que describirla con un modelo
        // con vista lo SUSTITUYA por algo util
        prompt: null,
        caption: PROFILE_PHOTO_LABEL,
        width: null,
        height: null,
        durationMs: null,
        characterId: character.characterId,
        provider: 'xavira',
        model: null,
      });
    } catch {
      // sin avatar se sigue: no vale perder el turno por una foto
    }
  };

  /**
   * lo que decide el enganche o el soltar, calculado en main y nunca en el
   * renderer. Lo usan la vista previa y el cambio de verdad, para que la
   * confirmacion diga exactamente lo que despues se hace.
   */
  const planOwnerChange = async (args: {
    conversationId: string;
    characterId: string | null;
  }): Promise<{
    preview: VaultConversationOwnerPreview;
    owner: ConversationOwner;
    lastSequence: number;
    character: VaultCharacter | undefined;
    eventInstructions: string | null;
  }> => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    const store = context.privateConversations;
    const records = store.rawRecords(args.conversationId);
    const last = records[records.length - 1];
    if (last === undefined) {
      throw new VaultError(
        'esa conversacion no tiene mensajes todavia',
        'en una conversacion nueva, elige el personaje antes del primer mensaje',
      );
    }
    const owner = await store.owner(context.vault, args.conversationId);
    const characters = await context.characters.list(context.vault);
    const excluded = context.memoryPreferences.excluded().has(args.conversationId);

    let character: VaultCharacter | undefined;
    let label: string;
    let instructionsOutcome: VaultConversationOwnerPreview['instructionsOutcome'];
    let eventInstructions: string | null = null;
    let profilePhotoStays = false;

    if (args.characterId !== null) {
      // enganchar: solo una conversacion que no es de nadie. Cambiarla de un
      // personaje a otro queda fuera, a proposito
      if (owner.characterId !== null) {
        throw new VaultError(
          'esta conversacion ya es de un personaje',
          'cambiarla de uno a otro no esta disponible',
        );
      }
      character = characters.find((entry) => entry.characterId === args.characterId);
      if (character === undefined) throw new VaultError('ese personaje no esta en la boveda');
      label = character.label.length > 0 ? character.label : 'este personaje';
      // las suyas solo si la conversacion no tiene propias: las propias las
      // escribio Daniel aqui y no se pisan
      if (owner.instructions !== null && owner.instructions.length > 0) {
        instructionsOutcome = 'own';
      } else {
        eventInstructions = await characterInstructionsFor(character.characterId);
        instructionsOutcome = eventInstructions === null ? 'none' : 'character';
      }
    } else {
      // soltar: solo deshace un enganche propio. Una conversacion que nacio con
      // su personaje no se suelta desde aqui
      // `turn` no siempre es haber nacido con el: el campo del Studio anterior
      // lo fijaba en cualquier mensaje, asi que no se dice «nacio con»
      if (owner.source === 'turn') {
        throw new VaultError(
          'esa conversacion tiene su personaje fijado en sus propios mensajes',
          'soltar solo deshace un enganche hecho con el selector',
        );
      }
      if (owner.source !== 'link' || owner.characterId === null) {
        throw new VaultError('esa conversacion no es de ningun personaje');
      }
      const linkedId = owner.characterId;
      character = characters.find((entry) => entry.characterId === linkedId);
      label =
        character !== undefined && character.label.length > 0
          ? character.label
          : (owner.characterLabel ?? 'su personaje');
      // se quitan solo si las que rigen son las que puso ESTE enganche; si
      // alguien las cambio despues, son de la conversacion y se quedan
      const fromThisLink =
        owner.instructionsSource?.kind === 'event' &&
        owner.instructionsSource.eventId === owner.winningEventId;
      instructionsOutcome = fromThisLink ? 'removed' : 'kept';
      eventInstructions = fromThisLink ? '' : null;
      const media = await context.privateMedia.list(context.vault, args.conversationId);
      // la foto de perfil, no cualquier imagen suya (`D-108`)
      profilePhotoStays = media.some((item) => isProfilePhotoOf(item.metadata, linkedId));
    }

    const target = resolveAuxiliaryTarget(null, context.memoryPreferences.auxiliary());
    const backgroundCli: LocalCliProvider = isLocalCliProvider(target.provider)
      ? target.provider
      : DEFAULT_AUXILIARY_PROVIDER;

    const hasOwnMemory = (await store.latestMemory(context.vault, args.conversationId)) !== null;
    // sin memoria propia viaja su ficha retroactiva o el indice, que tampoco
    // llevaban la ficha: la confirmacion tiene que decirlo (septima ronda)
    const inheritedMemory =
      !hasOwnMemory &&
      memoryRelink !== null &&
      (await memoryRelink.inheritsUnsheetedMemory(args.conversationId));
    // y si viaja en el PROXIMO mensaje, por la misma funcion que el turno: una
    // ficha retroactiva sin aprobar, de otra version o que no llega a la cola no
    // viaja, y la confirmacion decia que si (`D-093`).
    //
    // Con un turno mas al final, el del mensaje que se va a escribir: el turno
    // elige memoria con el historial que YA lo incluye, y la cola que avanza es
    // justo lo que hace caducar la cobertura. Con los de ahora, una ficha que
    // llegaba justo al borde salia «le llega» y en ese mensaje ya no viajaba
    // (decima ronda). Si viaja entonces, tambien viaja ahora: con menos turnos
    // la cola empieza antes. Y con los turnos DESCIFRADOS, como el turno: la
    // fecha que casa con `coveredAt` es la del turno, no la del registro
    let inheritedTravels = false;
    if (inheritedMemory) {
      try {
        const turns = await store.read(context.vault, args.conversationId);
        const last = turns.reduce((max, each) => Math.max(max, each.sequence), -1);
        inheritedTravels =
          chooseConversationMemory({
            sealed: null,
            entry: await context.recaps.entryFor(context.vault, args.conversationId),
            turns: [...turns, { sequence: last + 1, createdAt: '' }],
          }).memory !== null;
      } catch {
        // el motivo no se registra: traeria dentro la ficha que no valido. Y el
        // turno, con el mismo fallo, tampoco la llevaria
        inheritedTravels = false;
      }
    }
    return {
      preview: {
        characterLabel: label,
        turns: records.length,
        instructionsOutcome,
        hasOwnMemory,
        inheritedMemory,
        inheritedTravels,
        recentMemoriesOn: character?.recentMemories === 'recent-two',
        excluded,
        backgroundCli,
        // una tanda lee una ventana de 40; es lo que hay que decir, no «una»
        reviewCalls: excluded ? 0 : Math.ceil(records.length / RELATION_WINDOW_TURNS),
        profilePhotoStays,
      },
      owner,
      lastSequence: last.sequence,
      character,
      eventInstructions,
    };
  };

  handle(
    IPC_INVOKE.vaultConversationOwnerPreview,
    vaultConversationOwnerPreviewArgsSchema,
    async (args) => (await planOwnerChange(args)).preview,
  );

  handle(IPC_INVOKE.vaultConversationOwnerSet, vaultConversationOwnerSetArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    if (sendInFlight.has(args.conversationId)) {
      throw new VaultError(
        'esa conversacion esta contestando ahora mismo',
        'espera a que llegue la respuesta y vuelve a intentarlo',
      );
    }
    if (ownerChangeInFlight.has(args.conversationId)) {
      throw new VaultError(
        'se esta cambiando el personaje de esta conversacion',
        'espera un momento y vuelve a intentarlo',
      );
    }
    // antes del primer `await`: desde aqui ningun envio de esta conversacion
    // puede empezar hasta que el evento este escrito
    ownerChangeInFlight.add(args.conversationId);
    // la reescritura de su memoria se lanza DESPUES de soltar la marca de arriba:
    // con ella puesta, la pasada veria la conversacion ocupada y no haria nada
    let relinkAfter = false;
    try {
      // el enganche se ancla en la ultima secuencia que hay: con la
      // sincronizacion bajando turnos a la vez, el ancla saldria de un archivo
      // a medias
      await sync?.settled(args.conversationId);
      const plan = await planOwnerChange(args);
      const linking = args.characterId !== null;

      await context.conversationOwners.append(context.vault, args.conversationId, {
        lastSequence: plan.lastSequence,
        characterId: linking ? (plan.character?.characterId ?? null) : null,
        characterLabel: linking ? (plan.character?.label ?? null) : null,
        // la ficha la pone main desde la boveda, nunca el renderer
        characterDescription: linking ? (plan.character?.description ?? null) : null,
        instructions: plan.eventInstructions,
        now: new Date().toISOString(),
      });

      // el indice guarda de quien es cada conversacion: sin esto, los recuerdos
      // y los pendientes seguirian viendola con el dueño de antes
      context.privateMemory.invalidate();
      // lo que fallo antes se revisaba con otro personaje
      relationSync.forgetFailure(args.conversationId);
      // el catalogo no lee al dueño: solo se le quita la marca de fallo para
      // que vuelva a ser candidata si la tenia
      catalogFailures.delete(args.conversationId);
      // y lo que la espera le apunto en los cuatro trabajos, incluido lo que
      // saltaba: el prompt con el que fallaba ya no es el que se mandara
      auxiliaryCooldown.forgetConversation(args.conversationId);

      // `D-108`: lo que la deja igual que una conversacion nacida con ella. Su
      // foto de perfil en la galeria desde ya, no desde el siguiente mensaje, y
      // la reescritura de su memoria apuntada. Ninguna de las dos lanza: el
      // enganche ya esta hecho y no se deshace por una foto o una fila
      if (linking && plan.character !== undefined) {
        await ensureProfilePhoto(args.conversationId, plan.character);
      }
      if (linking && memoryRelink !== null) await memoryRelink.noteLink(args.conversationId);
      // soltar se lleva la reescrita: era de ESE enganche. Si falla se queda
      // inerte, porque su enganche ya no gana y solo vale atada a el
      if (!linking && memoryRelinks !== undefined) {
        try {
          await memoryRelinks.removeConversation(context.vault, args.conversationId);
        } catch {
          // el motivo no se registra: podria traer dentro lo que no valido. Pero
          // SI que paso: la fila se queda en disco con su texto y la pantalla ya
          // no la enseña, porque la conversacion deja de estar enganchada. La
          // quitan «Borrar su memoria» y borrar la conversacion (septima ronda),
          // y su texto lo suelta la pasada general tras el siguiente envio en
          // Privado, tambien si esta excluida (decima ronda): desatado de su
          // enganche, ya no lo lee nadie
          context.log('memoria reescrita con su ficha', { resultado: 'sin-limpiar', paso: 'soltar' });
        }
      }

      // la relectura de pendientes, en segundo plano y sin esperar. El cursor ya
      // no vale por si solo —guarda con que dueño se reviso—, asi que esto solo
      // la adelanta. Una conversacion excluida no se revisa nunca
      const revision = !plan.preview.excluded;
      if (revision) {
        void relationSync.reviewConversation({
          conversationId: args.conversationId,
          projectAlias: args.projectAlias,
          rounds: plan.preview.reviewCalls + 1,
        });
      }
      // la memoria, por el mismo carril y detras de los pendientes. Una
      // excluida no se reescribe: esta fuera de todo el trabajo de fondo
      relinkAfter = linking && revision && memoryRelink !== null;

      // el verbo y cifras. Ni la conversacion, ni el personaje, ni su nombre
      context.log('personaje de una conversacion', {
        accion: linking ? 'enganchar' : 'soltar',
        turnos: plan.preview.turns,
        instrucciones: plan.preview.instructionsOutcome,
        revision,
      });

      return readConversation(args.conversationId);
    } finally {
      ownerChangeInFlight.delete(args.conversationId);
      if (relinkAfter) {
        void memoryRelink?.run({
          conversationId: args.conversationId,
          projectAlias: args.projectAlias,
        });
      }
    }
  });

  /**
   * quien hace el trabajo de fondo: lo elegido, o `null` si es automatico.
   *
   * No exige la boveda abierta: es el nombre de un CLI, nada de la boveda.
   */
  handle(IPC_INVOKE.vaultAuxiliaryGet, vaultAuxiliaryGetArgsSchema, async () =>
    context.memoryPreferences.auxiliary(),
  );

  handle(IPC_INVOKE.vaultAuxiliarySet, vaultAuxiliarySetArgsSchema, async (args) => {
    const elegido = context.memoryPreferences.setAuxiliary(args.choice);
    // lo que un CLI nego o no pudo, el otro lo puede intentar: la pasada general
    // lo tenia por visto hasta cerrar la boveda (`D-108`)
    memoryRelink?.recheck();
    context.log('trabajo de fondo elegido', { proveedor: elegido?.provider ?? 'automatico' });
    return elegido;
  });

  /** una tanda de catalogado. La serializacion la pone quien la llama */
  const catalogOnce = async (args: z.infer<typeof vaultCatalogSyncArgsSchema>) => {

    // el trabajo de fondo NUNCA va a la API de pago de la ventana: con DeepSeek
    // elegido, abrir «Lo que recuerda» costaba una llamada por conversacion
    // pendiente. Va a Claude o Codex, con la sesion local
    const destino = resolveAuxiliaryTarget(
      { provider: args.provider, model: args.model, effort: args.effort },
      context.memoryPreferences.auxiliary(),
    );

    // `resolveAuxiliaryTarget` ya solo devuelve Claude o Codex, pero el tipo es
    // el de cualquier proveedor: la espera es solo de los CLI locales
    const cliDestino = isLocalCliProvider(destino.provider) ? destino.provider : null;
    // la espera va por lo que se lanza de verdad, con su modelo y su esfuerzo:
    // con «Automatico» son los de la ventana, y un fallo de ESE modelo no puede
    // frenar a los pendientes, que van con el CLI a secas (duodecima ronda)
    const lanzamiento: Launch | null =
      cliDestino === null
        ? null
        : normalizeLaunch({ provider: cliDestino, model: destino.model, effort: destino.effort });
    /** la espera salta esta conversacion: su proceso falla por su cuenta con este lanzamiento */
    const processBlocked = (conversationId: string): boolean =>
      lanzamiento !== null &&
      auxiliaryCooldown.blocked(lanzamiento, processSubject('catalog', conversationId));

    const existing = await context.catalogs.list(context.vault);
    const conversations = await context.privateConversations.list(context.vault);
    const excluded = context.memoryPreferences.excluded();

    /**
     * lo que la pasada sola acabara catalogando: sin catalogo, o con uno que se
     * quedo corto. Sin mirar lo que la espera salta ahora, que vuelve pasado un
     * rato: es lo que decide si un fallo se puede prometer reintentado solo
     */
    const wantsCatalog = (conversation: (typeof conversations)[number]): boolean => {
      if (excluded.has(conversation.conversationId)) return false;
      if (catalogFailures.has(conversation.conversationId)) return false;
      const own = existing.filter((scene) => scene.conversationId === conversation.conversationId);
      if (own.length === 0) return true;
      // un catalogo se queda corto en cuanto la conversacion crece: hay escenas
      // nuevas que nadie ha leido
      return own.every((scene) => scene.turnsAtCatalog < conversation.turns);
    };
    /** lo que la pasada sola catalogaria AHORA */
    const needsCatalog = (conversation: (typeof conversations)[number]): boolean =>
      // un par de horas, no la sesion: despues se prueba una vez (decimotercera
      // ronda). Pedida a mano, se prueba igual
      wantsCatalog(conversation) && !processBlocked(conversation.conversationId);
    // las que la pasada sola volvera a coger. Un repaso pedido a mano de una ya
    // catalogada no esta: si su proceso falla, nadie la reintenta sola, y el
    // resultado no puede prometerlo (decimotercera ronda)
    const retriedAlone = new Set(
      conversations.filter(wantsCatalog).map((conversation) => conversation.conversationId),
    );
    const pending = conversations.filter((conversation) => {
      if (args.conversationId === undefined) return needsCatalog(conversation);
      if (excluded.has(conversation.conversationId)) return false;
      // pedirla expresamente reintenta aunque haya fallado antes
      return conversation.conversationId === args.conversationId;
    });
    // la cola de la pasada sola, TAMBIEN cuando se pide una: «quedan» habla de
    // lo que falta por ordenar, no de lo que falta de lo pedido. Con una sola,
    // un boton que la ordenaba devolvia «quedan 0» con otras sin tocar, y la
    // pantalla lo enseñaba como si fuera de todas (undecima ronda)
    const queue = args.conversationId === undefined ? pending : conversations.filter(needsCatalog);
    // las que acaban de fallar por el PROCESO con este CLI, al final: no se
    // saltan —con el CLI arreglado tienen que salir solas—, pero una que falla
    // sola no tapa a las demas. Entre si, el orden de siempre (`sort` es estable)
    const lastly = (id: string): number =>
      catalogProcessFailed.get(id) === destino.provider ? 1 : 0;
    pending.sort((a, b) => lastly(a.conversationId) - lastly(b.conversationId));

    let cataloged = 0;
    let scenes = 0;
    // cuales, para que la pantalla quite de su aviso lo que una vuelta anterior
    // dio por fallido y esta ha ordenado
    const catalogedIds: string[] = [];
    const failed: {
      conversationId: string;
      reason: string;
      process?: boolean;
      blocked?: boolean;
    }[] = [];
    const uneven: { conversationId: string; scenes: number }[] = [];
    // leer ya no mantiene viva la boveda (`D-106`), asi que cerrarse a mitad de
    // una tanda pasa a ser lo normal. Y no es culpa de la conversacion: marcarla
    // como fallida la dejaba fuera de las pasadas hasta reiniciar (`D-088`)
    let cortadaPorCierre = false;
    // las de la tanda que no se mandaron porque el CLI espera tras un fallo de
    // su proceso, y el motivo de ese fallo si fue en esta tanda (`INV-FONDO-001`)
    let enEspera = 0;
    let motivoFallo: ProcessFailureLabel | null = null;
    let atribucion: ProcessFailureVerdict | null = null;
    // la apertura del panel respeta la espera; un boton puede probar una vez
    const permit = new LaunchPermit(auxiliaryCooldown, args.retryNow);

    const batch = pending.slice(0, args.limit);
    for (const [index, conversation] of batch.entries()) {
      if (!context.vault.isUnlocked()) {
        cortadaPorCierre = true;
        break;
      }
      // el CLI espera: ni se descifra la conversacion, y las que quedan tampoco
      // irian
      if (lanzamiento !== null && !permit.allows(lanzamiento)) {
        enEspera += batch.length - index;
        break;
      }
      const turns = await context.privateConversations.read(
        context.vault,
        conversation.conversationId,
      );
      if (turns.length === 0) continue;

      const shown = turns.slice(0, CATALOG_MAX_TURNS);
      const range = {
        from: shown[0]!.sequence,
        to: shown[shown.length - 1]!.sequence,
      };

      // la llamada va sola en su `try`: lo que lance aqui es del PROCESO —el
      // agente parado, un tiempo agotado—, y lo de despues, del almacen
      let run: Awaited<ReturnType<typeof context.controller.runLocalTurn>> | null = null;
      let processError: string | null = null;
      permit.spend();
      try {
        run = await context.controller.runLocalTurn({
          localTurnId: randomUUID(),
          provider: destino.provider,
          model: destino.model,
          // se multiplica por la tanda: esto no es una llamada, son `limit`
          ...(destino.effort === null ? {} : { effort: destino.effort }),
          projectAlias: args.projectAlias,
          prompt: buildCatalogPrompt(
            shown.map((turn) => ({
              sequence: turn.sequence,
              role: turn.role,
              text: turn.text,
            })),
          ),
          // catalogar es una tarea sobre un texto: nada de encarnar a nadie
          kind: 'technical',
        });
        // el final manda: con un fallo del proceso, `text` es como mucho el
        // mensaje del error, y leerlo como catalogo lo contaba como «no supo»
        // con un trozo de ese mensaje en el motivo
        if (isProcessFailure(run)) {
          processError = run.error ?? 'el trabajo de fondo no llego a terminar';
        }
      } catch (error) {
        processError = error instanceof Error ? error.message : String(error);
      }

      if (processError !== null) {
        // cerrada a mitad: no es culpa del CLI ni de la conversacion (`D-106`)
        if (!context.vault.isUnlocked()) {
          cortadaPorCierre = true;
          break;
        }
        const reason = run?.failureReason ?? null;
        // de quien es lo decide la espera: del CLI, espera; de la conversacion,
        // va al final de la cola; y si la espera la da por suya, la pasada sola
        // la salta un par de horas —no la sesion— sin rearmar la espera de los
        // cuatro trabajos (undecima y decimotercera ronda)
        const verdict: ProcessFailureVerdict =
          lanzamiento === null
            ? 'cli'
            : auxiliaryCooldown.noteFailure(
                lanzamiento,
                reason,
                processSubject('catalog', conversation.conversationId),
              );
        // pedida a mano, puede ser una que ya estaba fuera. Si se nego antes, la
        // pasada sola la sigue saltando la sesion entera; si su proceso ya
        // fallaba por su cuenta, la sigue saltando la espera
        const refusedBefore = catalogFailures.has(conversation.conversationId);
        const blocked =
          !refusedBefore && (verdict === 'blocked' || processBlocked(conversation.conversationId));
        if (refusedBefore) {
          catalogProcessFailed.delete(conversation.conversationId);
        } else if (cliDestino !== null) {
          // tambien la saltada: cuando vuelva a probarse, al final
          catalogProcessFailed.set(conversation.conversationId, cliDestino);
        }
        motivoFallo = processFailureLabel(reason);
        atribucion = verdict;
        failed.push({
          conversationId: conversation.conversationId,
          // el mensaje de Luxy —el del agente dice que hacer y nunca copia lo que
          // escribio el CLI—, pasado por `redact` como todo lo que sale de ahi
          reason: redact(processError),
          // `process` promete que se reintenta sola en minutos, y la pantalla la
          // retoma por ella; `blocked`, que se salta un par de horas. La que se
          // nego antes, o un repaso a mano de una ya catalogada, no lleva
          // ninguno: la pasada sola no la volvera a coger
          ...(refusedBefore || !retriedAlone.has(conversation.conversationId)
            ? {}
            : blocked
              ? { blocked: true }
              : { process: true }),
        });
        continue;
      }
      // contesto, con lo que sea: el proceso funciona y la espera se acaba
      if (lanzamiento !== null) {
        auxiliaryCooldown.noteSuccess(
          lanzamiento,
          processSubject('catalog', conversation.conversationId),
        );
      }
      catalogProcessFailed.delete(conversation.conversationId);
      if (run === null) continue;
      const reply = run;

      try {
        const parsed = parseCatalogResponse(reply.text, range);
        if (parsed.status !== 'structured') {
          catalogFailures.add(conversation.conversationId);
          failed.push({
            conversationId: conversation.conversationId,
            // con lo que dijo en su lugar: es lo unico que distingue «no supo»
            // de «se nego». Pasa por redact como todo lo que sale de un modelo.
            // Aqui SI es una respuesta: un fallo del proceso ya salio arriba
            reason: redact(describeCatalogFailure(parsed, reply.text)),
          });
          continue;
        }

        await context.catalogs.replaceForConversation(
          context.vault,
          conversation.conversationId,
          parsed.scenes.map((scene) => ({
            ...scene,
            conversationId: conversation.conversationId,
            model: reply.executedModel ?? destino.model,
            catalogedAt: new Date().toISOString(),
            turnsAtCatalog: turns.length,
          })),
        );
        // si venia marcada como fallida, deja de estarlo: se acaba de lograr
        catalogFailures.delete(conversation.conversationId);
        cataloged += 1;
        catalogedIds.push(conversation.conversationId);
        scenes += parsed.scenes.length;

        // todas las escenas del mismo tamaño no es como fue la conversacion:
        // es que no encontro donde cortar y repartio. El catalogo se conserva
        // —uno tosco es mejor que ninguno— y solo se avisa
        const reparto = detectEvenSplit(parsed.scenes);
        if (reparto.even) {
          uneven.push({
            conversationId: conversation.conversationId,
            scenes: reparto.scenes,
          });
        }
      } catch (error) {
        // el guardado fallo porque se cerro, no por la conversacion. El catalogo
        // no se escribio, asi que la siguiente pasada la vuelve a pedir
        if (!context.vault.isUnlocked()) {
          cortadaPorCierre = true;
          break;
        }
        catalogFailures.add(conversation.conversationId);
        failed.push({
          conversationId: conversation.conversationId,
          reason: redact(error instanceof Error ? error.message : String(error)),
        });
      }
    }

    if (cataloged > 0) context.privateMemory.invalidate();
    // ni un titulo, ni una etiqueta, ni de que conversacion: solo cuantas
    context.log('escenas catalogadas', {
      conversaciones: cataloged,
      escenas: scenes,
      fallidas: failed.length,
      // las que no se mandaron porque el CLI espera tras un fallo de su proceso
      enEspera,
      // el enum del agente, nunca su mensaje; `null` sin fallo del proceso
      motivoFallo,
      // de quien era ese fallo: del CLI, de la conversacion o ya repetido
      atribucion,
      // quien lo hizo, y si se sustituyo un proveedor de pago
      proveedor: destino.provider,
      sustituido: destino.replaced,
      cortadaPorCierre,
      // el total de subclaves derivadas desde que se abrio (`INV-LLAVE-001`)
      derivaciones: context.vault.derivationCount,
    });
    // lo que queda: las de la cola que no se han hecho ni descartado. Un fallo
    // del proceso NO descarta —se vuelve a intentar pasada la espera—, y las que
    // esperan tampoco se han tocado
    const resolved = new Set([
      ...catalogedIds,
      ...failed.filter((each) => each.process !== true).map((each) => each.conversationId),
    ]);
    return {
      cataloged,
      scenes,
      catalogedIds,
      failed,
      uneven,
      waiting: enEspera,
      pending: queue.filter((each) => !resolved.has(each.conversationId)).length,
      // con que CLI, modelo y esfuerzo: la pantalla mira SU espera para saber
      // cuando retomarla, no la de otro modelo del mismo CLI (duodecima ronda)
      provider: cliDestino,
      model: lanzamiento?.model ?? null,
      effort: lanzamiento?.effort ?? null,
    };
  };

  /**
   * la ultima imagen de esta conversacion que NO llego a generarse.
   *
   * El personaje no se enteraba de que su imagen habia fallado: el turno
   * guarda el texto y nada mas, asi que en el turno siguiente daba por hecho
   * que la mando. Cuando el usuario decia «no me ha llegado, mandame otra
   * igual», ella copiaba el prompt de la ultima imagen GUARDADA —que era una
   * vieja, porque la fallida nunca se guardo— y devolvia aquella escena.
   *
   * Vive en memoria y no en la boveda: es informacion de un turno para el
   * siguiente, y perderla al reiniciar no rompe nada. Guardar el motivo en el
   * historial cifrado seria escribir un fallo tecnico dentro de una
   * conversacion, que es justo lo que `D-020` separa.
   */
  const ultimaImagenFallida = new Map<string, string>();

  /**
   * las conversaciones en las que el turno anterior de ella LLEVO una imagen.
   *
   * Es lo que hace que «otra porfa» funcione. El turno que queda guardado de
   * ella es solo el texto visible —`parseVaultImageRequest` recorta el bloque
   * antes de guardarlo—, asi que un pie de foto («Toma, para ti 🙈») no nombra
   * ninguna imagen y la puerta no tenia forma de saber que el tema estaba
   * abierto. Sin esto, pedir otra justo despues de recibir una cerraba la
   * puerta, y con la puerta cerrada la unica salida que le queda al modelo es
   * reenviar la que acaba de mandar: el paso de verdad del 2026-09-14.
   *
   * Vive en memoria y no en la boveda, por lo mismo que `ultimaImagenFallida`:
   * es informacion de un turno para el siguiente y perderla al reiniciar no
   * rompe nada —el turno se queda como estaba hoy, decidiendo el prompt—.
   *
   * Guarda el `mediaId` de ESA imagen y no solo que la hubo (F41): un reenvio
   * con la pista de «pide una nueva» se cuenta, y la cuenta dice si ademas era
   * la misma del turno anterior, que es el fallo del 2026-09-14 repetido. Es un
   * identificador, no contenido.
   */
  const ultimaRespuestaConImagen = new Map<string, string>();

  /** la lista tal y como la ve el renderer; la usan el listado y las correcciones */
  const listMediaForRenderer = async (conversationId: string) => {
    const items = await context.privateMedia.list(context.vault, conversationId);
    return items.map((item) => ({
      mediaId: item.mediaId,
      mimeType: item.metadata.mimeType,
      displayName: item.metadata.displayName,
      byteSize: 0,
      hasThumbnail: item.hasThumbnail,
      previewable: true,
      caption: item.metadata.caption ?? null,
      prompt: item.metadata.prompt,
      // QUIEN la dibujo, que no es el primero de la lista de la receta: se
      // mandan varios modelos para que la coja el que este libre, y cada uno
      // da una cara distinta. Estaba guardado y no se veia en ningun sitio,
      // asi que dos imagenes de la misma semilla salian distintas sin que
      // hubiera forma de saber por que
      model: item.metadata.model,
      // el enlace con su intento en el registro cifrado: es de donde salen la
      // semilla que uso de verdad y el worker que la dibujo, que aqui no estan
      attemptId: item.metadata.attemptId ?? null,
    }));
  };

  handle(IPC_INVOKE.vaultMediaList, vaultMediaListArgsSchema, async (args) => ({
    media: await listMediaForRenderer(args.conversationId),
  }));

  handle(IPC_INVOKE.vaultMediaTrash, vaultMediaTrashArgsSchema, async ({ conversationId, mediaId }) => {
    if (sendInFlight.has(conversationId) || erasingInFlight.has(conversationId)) throw erasingNow();
    erasingInFlight.add(conversationId);
    try {
      await sync?.settled(conversationId);
      const record = context.privateMedia.trashRecords(conversationId).find((entry) => entry.mediaId === mediaId);
      if (!record) throw new VaultError('El archivo ya no está en la galería.');
      await savePrivateItem('private-attachment', conversationId, mediaId);
      await context.privateMedia.removeForTrash(conversationId, record);
      await refreshAfterPrivateMove();
      return { media: await listMediaForRenderer(conversationId) };
    } finally {
      erasingInFlight.delete(conversationId);
    }
  });

  /**
   * corrige a mano el pie de foto de un medio.
   *
   * Es lo UNICO que el modelo sabe de una imagen guardada, y con ello decide
   * cual reenviarte en vez de pagar otra generacion. Hasta ahora no se podia ni
   * ver ni corregir: elegia a partir de una linea invisible, y en el avatar
   * copiado esa linea era siempre «su foto de perfil».
   */
  handle(IPC_INVOKE.vaultMediaCaption, vaultMediaCaptionArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    const limpio = args.caption.trim();
    await context.privateMedia.setCaption(
      context.vault,
      args.conversationId,
      args.mediaId,
      // vaciarlo lo deja SIN pie de foto, que es distinto de no tocarlo: es la
      // unica forma de retirar una descripcion equivocada
      limpio.length === 0 ? null : limpio,
    );
    // ni el texto ni de que imagen es
    context.log('pie de foto corregido');
    return { media: await listMediaForRenderer(args.conversationId) };
  });

  /**
   * le pide a un modelo con vista que describa una imagen.
   *
   * Gasta una llamada, asi que lo dispara el usuario. Va en modo TECNICO: es
   * una descripcion de un archivo, no una escena, y pedirsela a quien esta
   * encarnando a alguien mezcla dos cosas distintas (`D-055`).
   *
   * Una negativa NO se guarda como pie de foto. Guardarla seria lo peor de los
   * dos mundos: el modelo creeria que la imagen ES esa frase y la reenviaria
   * describiendola asi.
   */
  handle(IPC_INVOKE.vaultMediaDescribe, vaultMediaDescribeArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const { bytes, mimeType } = await context.privateMedia.read(
      context.vault,
      args.conversationId,
      args.mediaId,
    );
    if (!mimeType.startsWith('image/')) {
      throw new VaultError(
        'solo se pueden describir imagenes',
        'un video no se puede mirar de una sola vez; describelo a mano',
      );
    }
    // y aunque sea una imagen, puede ser de un formato que ningun proveedor
    // sepa leer. Se para aqui, sin gastar la llamada: el mismo caso en el banco
    // costo una peticion para recibir «invalid image data»
    const transporte = imageTransportProblem(mimeType);
    if (transporte !== null) {
      throw new VaultError('ese formato de imagen no se puede mandar', transporte);
    }

    const run = await context.controller.runLocalTurn({
      localTurnId: randomUUID(),
      provider: args.provider,
      model: args.model,
      projectAlias: args.projectAlias,
      prompt: buildDescribePrompt(),
      // su propio presupuesto de salida, no el 8192 de la conexion: se
      // guardan 1.900 caracteres como mucho, y pedir de mas hace que Groq
      // rechace la peticion entera cuando supera el limite del modelo
      maxOutputTokens: DESCRIBE_MAX_OUTPUT_TOKENS,
      // el de VISION, que va con el modelo que mira. Describir bien una foto es
      // justo donde pensar mas puede valer la pena, y donde mas caro sale
      // hacerlo sin querer
      ...(args.effort === null ? {} : { effort: args.effort }),
      kind: 'technical',
      // base64 PURO: el prefijo `data:` lo compone el proveedor, que lo quiere
      // a su manera segun con quien hable
      images: [{ mimeType, base64: Buffer.from(bytes).toString('base64') }],
    });

    // un turno que FALLA no es un modelo que no contesta: contarlo igual pedia
    // repetir algo que no puede funcionar y escondia el motivo
    if (run.outcome !== 'completed') {
      throw new VaultError(
        run.error ?? `la llamada termino como ${run.outcome}`,
        'no es que el modelo no supiera describirla: la llamada no llego a completarse',
      );
    }

    // una negativa llega como un turno normal y parece una descripcion rara
    // se clasifica lo VISIBLE, no el razonamiento: un modelo puede sopesar en
    // voz alta si debe negarse y luego contestar con normalidad, y mirar el
    // texto entero convertiria ese titubeo en un rechazo que nunca ocurrio
    const refused = classifyReply(splitReasoning(run.text).visible).kind === 'refused';
    const described = parseDescribeResponse(run.text, refused);
    if (described.caption === null) {
      return { caption: null, failure: described.failure, reasoning: described.reasoning };
    }

    await context.privateMedia.setCaption(
      context.vault,
      args.conversationId,
      args.mediaId,
      described.caption,
    );
    // ni la descripcion ni de que imagen es: solo que se pudo
    context.log('imagen descrita por un modelo');
    return { caption: described.caption, failure: null, reasoning: described.reasoning };
  });

  /**
   * reescribe un pie de foto en español correcto sin cambiar lo que dice.
   *
   * Existe porque los modelos con vista que hay ven bien y redactan mal:
   * «figura femenina de proporcionadas masculinas adultas». Ese texto es el que
   * despues lee el personaje como un hecho sobre la imagen, y corregirlo a mano
   * carácter a carácter es justo lo que nadie hace.
   *
   * TRES COSAS QUE NO HACE, y las tres a proposito:
   *
   * 1. **no toca la boveda.** Ni lee el medio ni escribe el pie de foto. Entra
   *    texto y sale texto, asi que vale igual para lo que se esta escribiendo
   *    sin guardar, y la reformulacion vuelve al recuadro para aceptarla o
   *    tirarla. Un boton que escribiera directamente cambiaria un texto
   *    verdadero por otro que nadie ha leido;
   * 2. **no manda la imagen.** El modelo solo ve el texto, asi que cualquier
   *    detalle nuevo seria inventado por definicion. De ahi que el prompt
   *    prohiba añadir: un reformulador que «mejora» produce `D-061`, un dato
   *    falso sobre una imagen que nadie va a volver a mirar;
   * 3. **no exige un modelo con vista.** Es texto plano: sirve cualquiera, y
   *    conviene que sea uno que escriba bien en español, no uno que mire bien.
   *
   * En modo TECNICO, como el describidor: es una correccion de estilo sobre un
   * archivo, no una escena (`D-055`).
   */
  handle(IPC_INVOKE.vaultMediaRewriteCaption, vaultMediaRewriteCaptionArgsSchema, async (args) => {
    // el texto es contenido de la boveda aunque llegue por parametro
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const run = await context.controller.runLocalTurn({
      localTurnId: randomUUID(),
      provider: args.provider,
      model: args.model,
      projectAlias: args.projectAlias,
      prompt: buildRewriteCaptionPrompt(args.caption),
      ...(args.effort === null ? {} : { effort: args.effort }),
      // el mismo presupuesto que el describidor y por el mismo motivo: la
      // salida es del mismo tamaño —un pie de foto— y pedir de mas hace que
      // Groq rechace la peticion entera en vez de recortarla
      maxOutputTokens: DESCRIBE_MAX_OUTPUT_TOKENS,
      kind: 'technical',
    });

    if (run.outcome !== 'completed') {
      throw new VaultError(
        run.error ?? `la llamada termino como ${run.outcome}`,
        'no es que el modelo no supiera reescribirlo: la llamada no llego a completarse',
      );
    }

    // un pie de foto explicito puede hacer que un modelo se niegue a tocarlo, y
    // esa negativa parece una reformulacion cortisima. Se clasifica lo VISIBLE,
    // no el razonamiento
    const refused = classifyReply(splitReasoning(run.text).visible).kind === 'refused';
    const rewritten = parseRewriteResponse(run.text, refused);
    // ni el texto de antes ni el de despues: solo que se pudo
    context.log('pie de foto reescrito por un modelo');
    return rewritten;
  });

  /**
   * diagnostico de la memoria sobre TODAS las conversaciones, en cifras.
   *
   * Lo pidio Daniel: que cada mejora incluya lo ya hablado y poder comprobarlo
   * sobre ello, y ver su forma de hablarle. Leerlas desde fuera las sacaria de
   * la boveda —copiarlas a una conversacion con un asistente las dejaria en
   * claro en el disco—, asi que corre AQUI, con la llave abierta, y solo
   * devuelve numeros.
   *
   * Sin llamadas a ningun modelo: todo es local y cuesta lo que leer los
   * turnos, que ya se leen para construir el indice.
   */
  handle(IPC_INVOKE.vaultMemoryDiagnostics, vaultMemoryDiagnosticsArgsSchema, async () => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const store = context.privateConversations;
    const todas = await store.list(context.vault);
    // un turno real solo ve los recuerdos de SU personaje (`D-058`): mezclar los
    // de todos daria cifras de una memoria que no existe. Se mide el personaje
    // con mas conversaciones, que es con quien se habla
    const cuantas = new Map<string | null, number>();
    for (const conversacion of todas) {
      cuantas.set(conversacion.characterId, (cuantas.get(conversacion.characterId) ?? 0) + 1);
    }
    // `null` —sin personaje— solo cuenta si no hay ninguna con personaje: unas
    // pruebas sin personaje podian ser mayoria y dejar fuera a quien importa
    const conPersonaje = [...cuantas.entries()].filter(([id]) => id !== null);
    const principal =
      (conPersonaje.length > 0 ? conPersonaje : [...cuantas.entries()]).sort(
        (a, b) => b[1] - a[1],
      )[0]?.[0] ?? null;
    // para que la pantalla diga a quien ha medido; al registro no va
    const nombre =
      principal === null
        ? null
        : ((await context.characters.list(context.vault)).find(
            (entry) => entry.characterId === principal,
          )?.label ?? null);
    const conversaciones = todas.filter((conversacion) => conversacion.characterId === principal);

    // con su hora, su conversacion y su numero de turno: el diagnostico pasa cada
    // mensaje por la memoria tal y como estaba cuando se escribio, con la misma
    // ventana de historial reciente que un turno real
    const userMessages: DiagnosticMessage[] = [];
    // y las suyas, que son donde se mira si reclama algo que no consta
    const replies: CharacterReply[] = [];
    for (const conversacion of conversaciones) {
      const turnos = await store.read(context.vault, conversacion.conversationId);
      for (const turno of turnos) {
        if (turno.role === 'user') {
          userMessages.push({
            text: turno.text,
            createdAt: turno.createdAt,
            conversationId: conversacion.conversationId,
            sequence: turno.sequence,
          });
        } else {
          replies.push({
            text: turno.text,
            createdAt: turno.createdAt,
            characterId: conversacion.characterId,
          });
        }
      }
    }

    // el mismo ancla que un turno real, o la prueba mediria otra cosa. Se saca
    // fuera para que los dos diagnosticos usen el mismo instante: con dos
    // relojes, «hace 30 dias» podria caer a un lado en uno y al otro en el otro
    const anchor = {
      instant: new Date().toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      dayStartsAtHour: 5,
    };

    const diagnostico = diagnoseMemory({
      episodes: await context.privateMemory.listEpisodes(context.vault, principal),
      userMessages,
      conversationIds: conversaciones.map((conversacion) => conversacion.conversationId),
      otherConversations: todas.length - conversaciones.length,
      characterName: nombre,
      anchor,
    });

    // los pendientes van aparte y NO pueden tumbar el resto: un almacen que no
    // se abre es justo lo que hay que poder ver, y perder tambien las cifras de
    // la memoria por eso dejaria a Daniel sin nada que mirar
    let relations: ReturnType<typeof diagnoseRelations> | undefined;
    try {
      const apuntado = await context.relations.read(context.vault);
      relations = diagnoseRelations({
        notes: apuntado.notes,
        cursors: apuntado.cursors,
        counters: apuntado.counters,
        droppedOnRead: apuntado.droppedOnRead,
        conversations: todas.map((conversacion) => ({
          conversationId: conversacion.conversationId,
          characterId: conversacion.characterId,
          linked: conversacion.ownerLinked === true,
        })),
        excluded: context.memoryPreferences.excluded(),
        // la de TODOS los personajes: las notas se reparten por su conversacion
        // de origen, no por quien se este midiendo
        timeline: await context.privateMemory.timeline(context.vault),
        userMessages,
        replies,
        catalog: await context.catalogs.list(context.vault),
        // del indice que ya esta construido: sin descifrar nada otra vez
        turnAt: (ref) => context.privateMemory.turnAt(ref.conversationId, ref.sequence),
        failedThisSession: relationSync.failedThisSession,
        // las que no se han podido leer no cuentan como desfase: la misma regla
        // que en un turno real, o la simulacion mediria otra cosa
        failedConversations: relationSync.failedConversations,
        // si el CLI espera tras un fallo de su proceso: separa en cifras las que
        // esperan de las negadas, para que «quedan 0» no se lea como al dia
        processWaiting: relationSync.waitingForProcess,
        auxiliaryConfigured: context.memoryPreferences.auxiliary() !== null,
        anchor,
      });
    } catch (error) {
      // el motivo NO se escribe, igual que en el camino del turno. Aqui se
      // descifran el historial, el catalogo y el almacen de pendientes: un error
      // de ruta trae el uuid de la conversacion y uno de validacion trae dentro
      // el dato que no valido, que es una cita. `redact` tapa secretos, no la
      // boveda. Lo unico que hace falta saber es que no se pudo, y eso ya se ve
      // en que el resultado sale sin `relations`
      context.log('diagnostico de pendientes fallido', {
        leido: false,
        // de donde vino, sin decir que decia: una boveda cerrada se arregla de
        // una forma y un archivo roto de otra
        causa: error instanceof VaultError ? 'boveda' : 'otro',
      });
    }

    // cuantas conversaciones tienen memoria de lo ya hablado, y de que clase.
    //
    // Hasta ahora el diagnostico media catalogo, fechas, estilo y disparos y NO
    // media esto: cuantas conversaciones pueden retomarse. Va aparte y en su
    // propio `try` por el mismo motivo que los pendientes, y sus cinco numeros
    // SUMAN —`total − excluded`—; si no cuadran es un fallo, no un redondeo.
    let recaps: RecapCoverage | undefined;
    try {
      const guardado = await context.recaps.read(context.vault);
      const turnosDe = new Map<string, RecapTurnRef[]>();
      for (const turno of await context.privateMemory.timeline(context.vault)) {
        const ref = { sequence: turno.sequence, createdAt: turno.createdAt };
        const propios = turnosDe.get(turno.conversationId);
        if (propios === undefined) turnosDe.set(turno.conversationId, [ref]);
        else propios.push(ref);
      }
      // y las que el indice no puede medir —las excluidas, y todas si una
      // construccion se abortó a medias— se descifran una a una. Sin esto, el
      // diagnostico contaba «sin nada» una conversacion cuya ficha el turno si
      // esta usando, que es justo la cifra por la que existe esta linea
      for (const conversacion of todas) {
        const conEntrada = guardado.entries.some(
          (entrada) => entrada.conversationId === conversacion.conversationId,
        );
        if (!conEntrada) continue;
        const propios = turnosDe.get(conversacion.conversationId);
        if (propios !== undefined && propios.length > 0) continue;
        const completa = await store.read(context.vault, conversacion.conversationId);
        turnosDe.set(
          conversacion.conversationId,
          completa.map((turno) => ({ sequence: turno.sequence, createdAt: turno.createdAt })),
        );
      }
      const conSellada = new Set<string>();
      for (const conversacion of todas) {
        const sellada = await store.latestMemory(context.vault, conversacion.conversationId);
        if (sellada !== null) conSellada.add(conversacion.conversationId);
      }
      const excluidas = context.memoryPreferences.excluded();
      recaps = recapCoverage({
        conversations: todas.map((conversacion) => ({
          conversationId: conversacion.conversationId,
          sealed: conSellada.has(conversacion.conversationId),
          excluded: excluidas.has(conversacion.conversationId),
          turns: turnosDe.get(conversacion.conversationId) ?? [],
        })),
        entries: guardado.entries,
      });
    } catch (error) {
      // el motivo NO se escribe: un error de validacion trae dentro la ficha que
      // no valido, y esa ficha es un resumen de la conversacion
      context.log('diagnostico de memoria retroactiva fallido', {
        leido: false,
        causa: error instanceof VaultError ? 'boveda' : 'otro',
      });
    }

    // CIFRAS, nunca texto. Los dias fallidos son cuando se hablo, no que se
    // dijo, y el registro ya lleva la hora de cada turno
    context.log('diagnostico de memoria', {
      conversaciones: diagnostico.conversations,
      // el nombre del personaje NO: el registro lleva cifras
      alcance: { otrasConversaciones: diagnostico.scope.otherConversations },
      episodios: diagnostico.episodes,
      indice: diagnostico.index,
      busquedaPorFecha: diagnostico.dateRecall,
      principio: diagnostico.origin,
      estilo: diagnostico.style,
      disparos: diagnostico.triggers,
      // enteros y booleanos, como todo lo demas: ni una cita ni un identificador
      ...(relations === undefined ? {} : { relaciones: relations }),
      // cinco cifras que suman: es la linea de cobertura del panel, medida aqui
      ...(recaps === undefined ? {} : { memoriaRetroactiva: recaps }),
    });
    return {
      ...diagnostico,
      ...(relations === undefined ? {} : { relations }),
      ...(recaps === undefined ? {} : { recaps }),
    };
  });

  /**
   * prueba de vision: una imagen del disco, un modelo, y la descripcion.
   *
   * **No escribe NADA.** Ni en la boveda, ni en la conversacion, ni en el pie
   * de foto de nada. Existe por dos motivos concretos:
   *
   * 1. saber si un modelo sabe mirar ANTES de confiarle una imagen privada. Con
   *    46 modelos en el catalogo, averiguarlo gastando llamadas sobre contenido
   *    de la boveda es lo que no se quiere hacer;
   * 2. no obligar a crear una conversacion solo para probarlo: adjuntar exige
   *    una conversacion porque los medios cuelgan de ella, y para una prueba eso
   *    deja basura dentro.
   *
   * El archivo lo elige el usuario en su disco y los bytes NO cruzan el IPC de
   * ida: los lee el proceso principal. Solo vuelve una copia para verla al lado
   * del texto, y solo si es pequeña.
   */
  handle(IPC_INVOKE.vaultVisionProbe, vaultVisionProbeArgsSchema, async (args) => {
    const window = context.getMainWindow();
    if (window === null) throw new VaultError('no hay ventana desde la que elegir un archivo');

    const picked = await dialog.showOpenDialog(window, {
      title: 'Elige una imagen para la prueba',
      properties: ['openFile'],
      filters: [{ name: 'Imagenes', extensions: [...IMAGE_EXTENSIONS] }],
    });
    const filePath = picked.filePaths[0];
    if (picked.canceled || filePath === undefined) {
      return {
        cancelled: true,
        fileName: null,
        mimeType: null,
        byteSize: 0,
        dataUrl: null,
        caption: null,
        failure: null,
        reasoning: null,
        error: null,
        executedModel: null,
      };
    }

    const bytes = new Uint8Array(readFileSync(filePath));
    const mimeType = mimeTypeFor(filePath);

    // un formato que no sabemos nombrar se para AQUI, y no en el limite entre
    // procesos.
    //
    // Sin esta guarda el turno cruzaba el IPC con `application/octet-stream`,
    // el esquema del host lo rechazaba por no casar con `^image/` y
    // `host-entry` lo DESCARTABA EN SILENCIO, sin contestar nada: la ventana se
    // quedaba en «Mirando…» hasta agotar el timeout del turno y entonces decia
    // «el agente no respondio a tiempo», que señala al agente cuando el
    // problema era la extension del archivo. La misma guarda ya existe en
    // `vaultMediaDescribe`; aqui faltaba.
    // dos muros distintos, y el segundo lo aprendimos pagando una llamada:
    // que Luxy sepa NOMBRAR el formato no significa que el proveedor sepa
    // LEERLO. Groq devolvio «invalid image data» con un avif perfectamente
    // etiquetado. Los dos se comprueban aqui, antes de gastar nada
    const problema = !isKnownImage(filePath)
      ? `Luxy no sabe que tipo de imagen es un .${basename(filePath).split('.').pop() ?? ''}, asi que no puede mandarlo. Conviertelo a png, jpg o webp.`
      : imageTransportProblem(mimeType);
    if (problema !== null) {
      return {
        cancelled: false,
        fileName: basename(filePath),
        mimeType,
        byteSize: bytes.length,
        // la vista previa SI se enseña: Chromium sabe pintarla, y verla al lado
        // del motivo es lo que hace evidente que el archivo esta bien y lo que
        // falla es el formato
        dataUrl:
          bytes.length > VAULT_PREVIEW_MAX_BYTES
            ? null
            : `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`,
        caption: null,
        reasoning: null,
        failure: 'fallo' as const,
        error: problema,
        executedModel: null,
      };
    }

    const run = await context.controller.runLocalTurn({
      localTurnId: randomUUID(),
      provider: args.provider,
      model: args.model,
      projectAlias: args.projectAlias,
      prompt: buildDescribePrompt(),
      // su propio presupuesto de salida, no el 8192 de la conexion: se
      // guardan 1.900 caracteres como mucho, y pedir de mas hace que Groq
      // rechace la peticion entera cuando supera el limite del modelo
      maxOutputTokens: DESCRIBE_MAX_OUTPUT_TOKENS,
      // el banco existe para COMPARAR modelos, y el esfuerzo cambia lo que dice
      // uno tanto como cambiarlo de modelo: sin poder fijarlo, la comparacion
      // mezcla dos variables y no dice nada de ninguna
      ...(args.effort === null ? {} : { effort: args.effort }),
      // modo TECNICO: es una descripcion de un archivo, no una escena, y
      // pedirsela a quien esta encarnando a alguien mezcla dos cosas (`D-055`)
      kind: 'technical',
      // la RUTA va con los bytes, y solo aqui: este archivo lo eligio el
      // usuario en un dialogo y ya estaba en su disco, sin cifrar. Es lo que
      // permite que Codex mire —ve imagenes, pero por ruta, no por bytes—.
      //
      // La misma linea de la boveda NO la lleva, y no es un olvido: alli la
      // imagen solo existe descifrada en memoria, y escribir una copia en
      // claro para que Codex pudiera leerla romperia la boveda entera.
      images: [{ mimeType, base64: Buffer.from(bytes).toString('base64'), path: filePath }],
    });

    const preview =
      bytes.length > VAULT_PREVIEW_MAX_BYTES
        ? null
        : `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`;

    // un turno que FALLA no es un modelo que no contesta.
    //
    // Se estaba contando igual, y con eso la pantalla decia «no contesto nada,
    // vuelve a intentarlo» ante un error de la llamada —clave, red, un 400 del
    // proveedor—: pedia repetir algo que no puede funcionar y escondia el
    // motivo, que es lo unico que permite arreglarlo.
    if (run.outcome !== 'completed') {
      context.log('prueba de vision fallida', { outcome: run.outcome });
      return {
        cancelled: false,
        fileName: basename(filePath),
        mimeType,
        byteSize: bytes.length,
        dataUrl: preview,
        caption: null,
        reasoning: null,
        failure: 'fallo' as const,
        // el mensaje del proveedor ya pasa por `redact` aguas arriba
        error: run.error ?? `el turno termino como ${run.outcome}`,
        executedModel: run.executedModel ?? args.model,
      };
    }

    // se clasifica lo VISIBLE, no el razonamiento: un modelo puede sopesar en
    // voz alta si debe negarse y luego contestar con normalidad, y mirar el
    // texto entero convertiria ese titubeo en un rechazo que nunca ocurrio
    const refused = classifyReply(splitReasoning(run.text).visible).kind === 'refused';
    const described = parseDescribeResponse(run.text, refused);

    // ni el nombre del archivo ni lo que se vio: solo que se pudo probar
    context.log('prueba de vision', { pudo: described.caption !== null });
    return {
      cancelled: false,
      fileName: basename(filePath),
      mimeType,
      byteSize: bytes.length,
      dataUrl: preview,
      caption: described.caption,
      failure: described.failure,
      // se enseña, no se guarda: explica la descripcion sin ser la descripcion
      reasoning: described.reasoning,
      error: null,
      executedModel: run.executedModel ?? args.model,
    };
  });

  /**
   * opciones del proveedor de generacion.
   *
   * La clave sale de `SecretStore` y NUNCA pasa por el renderer, igual que las
   * demas. La llamada la hace el proceso principal, que ya tiene red: no hace
   * falta pasar por el agente, cuya razon de ser es lanzar procesos y manejar
   * worktrees, nada de lo cual interviene aqui.
   */
  const mediaProviderOptions = (signal: AbortSignal) => {
    const apiKey = context.secretStore.get(VAULT_MEDIA_API_SECRET);
    if (apiKey === undefined) {
      throw new VaultError(
        'no hay clave del proveedor de imagenes guardada en este equipo',
        'guardala en Conexiones antes de generar',
      );
    }
    return { baseUrl: 'https://api.xavira.ai', apiKey, signal };
  };

  /**
   * opciones de AI Horde.
   *
   * Va aparte y no hereda de la anterior: son dos cuentas distintas y la
   * cabecera tambien lo es (`apikey`, no `Authorization`). La clave anonima
   * FUNCIONA, pero no se pone sola: su documentacion dice que con ella el horde
   * fuerza `shared` y dona las imagenes a un conjunto de datos publico, y el
   * codigo desplegado descarta esa peticion. Las dos fuentes no coinciden, y en
   * una boveda privada eso tiene que ser una decision escrita, no un valor por
   * defecto.
   */
  const hordeOptions = (signal: AbortSignal): { baseUrl: string; apiKey: string; signal: AbortSignal } => {
    const apiKey = context.secretStore.get(VAULT_HORDE_API_SECRET);
    if (apiKey === undefined) {
      throw new VaultError(
        'no hay clave de AI Horde guardada en este equipo',
        `sacala gratis en aihorde.net —no pide tarjeta— y guardala en Privado. La clave anonima ${ANONYMOUS_API_KEY} tambien vale, pero su documentacion dice que comparte lo que generes`,
      );
    }
    return { baseUrl: HORDE_BASE_URL, apiKey, signal };
  };

  /**
   * sincroniza la boveda con el gateway (protocolo v2, `SYNC-F1-06`).
   *
   * Sube ciphertext y baja ciphertext, todo o solo una conversacion. En F1 solo
   * la lanza el boton: no hay disparos automaticos hasta probarla en vivo. El
   * resultado dice conversacion a conversacion que paso, y por que se paro si
   * se paro: nunca «sincronizado» con fallos (`D-093`).
   */
  handle(IPC_INVOKE.vaultSync, vaultSyncArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    if (sync === null) throw new VaultError('la sincronizacion no esta disponible en este equipo');
    return sync.request(args);
  });

  /**
   * el diagnostico local, antes de subir nada: cifras por conversacion, sin
   * descifrar ni una linea. Lo primero de la prueba en vivo.
   */
  handle(IPC_INVOKE.vaultSyncDiagnose, emptyArgsSchema, () => {
    if (sync === null) throw new VaultError('la sincronizacion no esta disponible en este equipo');
    return sync.diagnose();
  });

  /**
   * aparta la boveda local sin cuenta para poder entrar en una (`SYNC-F1-07`).
   *
   * Entrar en una cuenta sobre una boveda local con contenido y otra llave la
   * dejaba ilegible para siempre; ahora se niega, y esto es la salida que
   * ofrece: renombrar, nunca borrar.
   */
  handle(IPC_INVOKE.vaultLocalSetAside, emptyArgsSchema, () => {
    const result = context.vault.setAsideLocalVault();
    // lo que estaba en memoria era de la boveda apartada
    context.memoryPreferences.reload();
    context.privateMemory.invalidate();
    // ni un nombre de carpeta en el registro: solo que se hizo
    context.log('boveda local apartada', { carpeta: result.vaultDirectory !== null });
    return result;
  });

  /**
   * crea un personaje a partir de una combinacion de rasgos.
   *
   * El proveedor NO admite fotos de referencia: las retiro a proposito, y su
   * documentacion explica por que —subir fotos para generar contenido adulto
   * crea una exposicion legal que no aceptan—. Toda la identidad sale de los
   * rasgos y de `scene`, y no hay forma de rodearlo ni se va a buscar.
   */
  handle(IPC_INVOKE.vaultCharacterCreate, vaultCharacterCreateArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const controller = new AbortController();
    try {
      const created = await createCharacter(
        {
          modelId: args.modelId,
          traits: args.traits,
          ...(args.scene.trim().length === 0 ? {} : { scene: args.scene.trim() }),
          sfw: args.sfw,
          ...(args.label.trim().length === 0 ? {} : { name: args.label.trim() }),
        },
        mediaProviderOptions(controller.signal),
      );

      // el avatar se pago con la creacion y es lo unico visual que identifica al
      // personaje. Se descarga y se cifra aqui; si falla, no se pierde el
      // personaje por ello: se guarda igual sin avatar
      let avatarObjectKey: string | null = null;
      if (created.avatarUrl !== null) {
        try {
          const avatar = await downloadOutput(
            created.avatarUrl,
            mediaProviderOptions(controller.signal),
          );
          avatarObjectKey = await context.characters.saveAvatar(context.vault, avatar.bytes);
        } catch {
          // un avatar que no se pudo bajar no vale perder el identificador
        }
      }

      // se guarda AQUI MISMO, antes de devolver nada. Crear un personaje cuesta
      // creditos, su identificador solo llega una vez y la API no sabe
      // listarlos: si no se guarda en este instante, se paga y se pierde
      const characters = await context.characters.add(context.vault, {
        // la clave de la boveda de un personaje nuevo la pone su proveedor
        // porque es la unica que hay; a partir de aqui es NUESTRA y no cambia,
        // aunque despues se le añada un aspecto en el horde
        characterId: created.characterId,
        imageProvider: 'xavira',
        xavira: { characterId: created.characterId, modelId: args.modelId },
        description: args.description,
        label: args.label.trim(),
        avatarObjectKey,
        createdAt: new Date().toISOString(),
      });

      // los rasgos elegidos no se registran: describen a una persona
      context.log('personaje creado', { modelId: args.modelId });
      return { characterId: created.characterId, characters };
    } catch (error) {
      if (error instanceof XaviraError) throw new VaultError(error.message, error.hint);
      throw error;
    }
  });

  /**
   * da de alta un personaje que YA existe en el proveedor.
   *
   * Hace falta porque la API no sabe listarlos: quien tenga un identificador de
   * antes —o lo recupere de la URL de su avatar— no tiene otra via de meterlo
   * en Luxy, y crear otro cuesta creditos.
   *
   * Si se aporta la URL del avatar, se descarga y se cifra aqui. La URL es
   * publica y ya existia; lo que hace Luxy es traerse una copia propia.
   */
  handle(IPC_INVOKE.vaultCharacterImport, vaultCharacterImportArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    let avatarObjectKey: string | null = null;
    if (args.avatarUrl.length > 0) {
      const controller = new AbortController();
      try {
        const avatar = await downloadOutput(
          args.avatarUrl,
          mediaProviderOptions(controller.signal),
        );
        avatarObjectKey = await context.characters.saveAvatar(context.vault, avatar.bytes);
      } catch (error) {
        // se dice, no se traga: el usuario pego una URL y espera saber si valio
        if (error instanceof XaviraError) throw new VaultError(error.message, error.hint);
        throw error;
      }
    }

    // volver a dar de alta a uno que ya esta —para traer otra vez su avatar, por
    // ejemplo— SE PARTE DE LO QUE YA ESTABA, como en la ruta del Horde: `add()`
    // hace `parse()` y cada campo con `.default()` que no se pase renace con su
    // valor por defecto. Apagaba sin avisar el resumen de sus conversaciones,
    // los pendientes esporadicos, las notas de direccion y la revision de
    // imagenes, y tiraba su receta del Horde
    const characterId = args.characterId.trim();
    const existing = (await context.characters.list(context.vault)).find(
      (entry) => entry.characterId === characterId,
    );
    const characters = await context.characters.add(context.vault, {
      ...existing,
      characterId,
      imageProvider: 'xavira',
      xavira: { characterId, modelId: args.modelId },
      description: args.description,
      label: args.label.trim(),
      avatarObjectKey: avatarObjectKey ?? existing?.avatarObjectKey ?? null,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    });
    context.log('personaje dado de alta', { modelId: args.modelId });
    return { characters };
  });

  /**
   * da a un personaje su aspecto en AI Horde, o lo corrige.
   *
   * No llama a ninguna API y no cuesta nada, porque en el horde un personaje NO
   * existe fuera de aqui: es su receta. Eso cambia una cosa importante respecto
   * a Xavira, donde equivocarse cuesta creditos y el aspecto no se puede
   * cambiar: aqui se edita hasta que la cara salga bien.
   *
   * Y sirve para un personaje QUE YA EXISTE, aunque naciera en Xavira. Ese es
   * el punto de `D-068`: darle un aspecto en el horde no crea a nadie nuevo, le
   * añade una segunda forma de hacerle fotos. Conserva su `characterId`, y con
   * el sus conversaciones, sus recuerdos y sus imagenes.
   */
  handle(IPC_INVOKE.vaultHordeCharacterSave, vaultHordeCharacterSaveArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const existing = (await context.characters.list(context.vault)).find(
      (entry) => entry.characterId === args.characterId,
    );
    if (args.characterId.length > 0 && existing === undefined) {
      throw new VaultError('ese personaje ya no esta en la boveda');
    }
    const characterId = existing?.characterId ?? randomUUID();
    const characters = await context.characters.add(context.vault, {
      // SE PARTE DE LO QUE YA ESTABA, igual que los verbos de proveedor y de
      // revision. Reconstruir el personaje campo a campo dejaba fuera todo lo
      // que no estuviera en esta lista, y `add()` hace `parse()`: un campo con
      // `.default()` no se conserva, RENACE con su valor por defecto. Le pasaba
      // a `imageReview`, que volvia a 'siempre' cada vez que se corregia la
      // receta —en silencio, sin error y deshaciendo lo que el usuario acababa
      // de elegir—. Los campos de abajo siguen mandando sobre este reparto.
      ...existing,
      characterId,
      // estrenar el aspecto lo activa; corregirlo despues NO cambia de quien
      // vienen las fotos, que es una decision aparte y del usuario
      imageProvider: existing?.horde == null ? 'horde' : existing.imageProvider,
      // lo que tuviera en Xavira se conserva intacto: es la otra mitad de la
      // misma persona, no algo que este reemplazando
      xavira: existing?.xavira ?? null,
      horde: { recipe: args.recipe },
      description: args.description,
      label: args.label.trim(),
      avatarObjectKey: existing?.avatarObjectKey ?? null,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    });

    // ni el aspecto ni la etiqueta: describen a una persona
    context.log('personaje de AI Horde guardado', { modelos: args.recipe.models.length });
    return { characterId, characters };
  });

  /**
   * cambia quien le hace las fotos a un personaje.
   *
   * Es lo unico que hace: no toca su nombre, ni su descripcion, ni su avatar, y
   * sobre todo no toca su `characterId`, que es a lo que se agarran sus
   * conversaciones, sus recuerdos y las imagenes que ya tiene. Cambiar de
   * proveedor no es cambiar de persona (`D-068`).
   *
   * Se exige que la identidad de destino EXISTA. Poner `horde` sin receta
   * dejaria al personaje sin poder generar nada, y el fallo aparecería un turno
   * despues, con la foto ya prometida.
   */
  handle(
    IPC_INVOKE.vaultCharacterImageProvider,
    vaultCharacterProviderArgsSchema,
    async (args) => {
      if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

      const existing = (await context.characters.list(context.vault)).find(
        (entry) => entry.characterId === args.characterId,
      );
      if (existing === undefined) throw new VaultError('ese personaje no esta en la boveda');

      if (args.provider === 'horde' && existing.horde === null) {
        throw new VaultError(
          'ese personaje todavia no tiene aspecto en AI Horde',
          'creale uno con «Darle aspecto en AI Horde» y podras cambiar cuando quieras',
        );
      }
      if (args.provider === 'xavira' && existing.xavira === null) {
        throw new VaultError(
          'ese personaje no existe en Xavira',
          'nacio en AI Horde; crearlo en Xavira cuesta creditos y le da otra cara',
        );
      }

      const characters = await context.characters.add(context.vault, {
        ...existing,
        imageProvider: args.provider,
      });
      context.log('proveedor de imagen cambiado', { proveedor: args.provider });
      return { characters };
    },
  );

  /**
   * decide si ese personaje enseña el texto de la imagen antes de generarla.
   *
   * Es lo unico que hace, igual que el verbo del proveedor: ni la receta, ni el
   * nombre, ni el avatar, ni el `characterId`. Y aqui NO se exige nada del
   * destino —a diferencia del proveedor, donde poner `horde` sin receta dejaba
   * al personaje sin poder generar—, porque revisar un texto se puede hacer
   * siempre: es una decision sobre cuando se para, no sobre con que se genera.
   *
   * Devuelve la lista entera ya actualizada para que la pantalla no tenga que
   * volver a pedirla y quedarse un instante enseñando el valor viejo.
   */
  handle(
    IPC_INVOKE.vaultCharacterImageReview,
    vaultCharacterImageReviewArgsSchema,
    async (args) => {
      if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

      const existing = (await context.characters.list(context.vault)).find(
        (entry) => entry.characterId === args.characterId,
      );
      if (existing === undefined) throw new VaultError('ese personaje no esta en la boveda');

      const characters = await context.characters.add(context.vault, {
        ...existing,
        imageReview: args.review,
      });
      // la decision, y nada mas: ni quien es el personaje ni que se iba a pedir
      context.log('revision del prompt de imagen cambiada', { revision: args.review });
      return { characters };
    },
  );

  /**
   * decide si una escena donde salen LOS DOS se dibuja entera o solo con el.
   *
   * Igual que los otros dos verbos: parte de lo que ya estaba y cambia un solo
   * campo. Tampoco exige nada del destino —no depende del proveedor ni de que
   * haya receta—, porque es una decision sobre QUE se pide, no sobre con que se
   * genera.
   *
   * Mientras valga `character-only` no cambia absolutamente nada de lo que se
   * manda: ese es el valor por defecto y el comportamiento que ya existia.
   */
  handle(IPC_INVOKE.vaultCharacterImageCast, vaultCharacterImageCastArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const existing = (await context.characters.list(context.vault)).find(
      (entry) => entry.characterId === args.characterId,
    );
    if (existing === undefined) throw new VaultError('ese personaje no esta en la boveda');

    const characters = await context.characters.add(context.vault, {
      ...existing,
      imageCast: args.cast,
    });
    // la decision, y nada mas: ni quien es el personaje ni que escena era
    context.log('reparto de la imagen cambiado', { reparto: args.cast });
    return { characters };
  });

  /**
   * enciende o apaga las notas de direccion contra la autocopia (`D-102`).
   *
   * Igual que los otros verbos: parte de lo que ya estaba y cambia un solo
   * campo. Mientras valga `none` esta casilla no añade ni un byte al prompt: ese
   * es el valor por defecto y lo que se mandaba antes de existir. El prompt
   * entero puede cambiar por otras vias (la ficha editada, `D-104`).
   */
  handle(
    IPC_INVOKE.vaultCharacterReplyGuidance,
    vaultCharacterReplyGuidanceArgsSchema,
    async (args) => {
      if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

      const existing = (await context.characters.list(context.vault)).find(
        (entry) => entry.characterId === args.characterId,
      );
      if (existing === undefined) throw new VaultError('ese personaje no esta en la boveda');

      const characters = await context.characters.add(context.vault, {
        ...existing,
        replyGuidance: args.guidance,
      });
      // la decision, y nada mas: ni quien es el personaje ni de que iba la escena
      context.log('notas de direccion cambiadas', { notas: args.guidance });
      return { characters };
    },
  );

  /**
   * enciende o apaga el resumen de sus dos ultimas conversaciones (`D-105`).
   *
   * El mismo molde que los demas: parte de lo que ya estaba y cambia un solo
   * campo. Con `off`, el valor por defecto, esta casilla no añade ni un byte al
   * prompt.
   */
  handle(
    IPC_INVOKE.vaultCharacterRecentMemories,
    vaultCharacterRecentMemoriesArgsSchema,
    async (args) => {
      if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

      const existing = (await context.characters.list(context.vault)).find(
        (entry) => entry.characterId === args.characterId,
      );
      if (existing === undefined) throw new VaultError('ese personaje no esta en la boveda');

      const characters = await context.characters.add(context.vault, {
        ...existing,
        recentMemories: args.recent,
      });
      // la decision, y nada mas: ni quien es el personaje ni que recuerda
      context.log('resumen de sus conversaciones cambiado', { recientes: args.recent });
      return { characters };
    },
  );

  /**
   * enciende o apaga el modo esporadico de los pendientes (`D-104`).
   *
   * El mismo molde que las notas de direccion: parte de lo que ya estaba y
   * cambia un solo campo. Con `per-note`, que es el valor por defecto, esta
   * casilla no añade ni un byte al prompt.
   */
  handle(
    IPC_INVOKE.vaultCharacterPendingPacing,
    vaultCharacterPendingPacingArgsSchema,
    async (args) => {
      if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

      const existing = (await context.characters.list(context.vault)).find(
        (entry) => entry.characterId === args.characterId,
      );
      if (existing === undefined) throw new VaultError('ese personaje no esta en la boveda');

      const characters = await context.characters.add(context.vault, {
        ...existing,
        pendingPacing: args.pacing,
      });
      // la decision, y nada mas: ni quien es el personaje ni que tiene pendiente
      context.log('pendientes esporadicos cambiado', { pendientes: args.pacing });
      return { characters };
    },
  );

  /**
   * las ultimas instrucciones que se usaron con este personaje.
   *
   * La personalidad es del personaje, no del hilo: escribirla otra vez en cada
   * conversacion nueva es trabajo repetido y ademas produce personajes que se
   * comportan distinto segun donde se hable con ellos.
   *
   * Se busca en la conversacion mas reciente que fuera suya. Devuelve `null` si
   * nunca se le pusieron ningunas, que no es un error.
   */
  handle(IPC_INVOKE.vaultCharacterInstructions, vaultCharacterForgetArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return { instructions: await characterInstructionsFor(args.characterId) };
  });

  /** avatar descifrado, para enseñarlo. Nunca se escribe sin cifrar en disco */
  handle(IPC_INVOKE.vaultCharacterAvatar, vaultCharacterForgetArgsSchema, async (args) => {
    const character = (await context.characters.list(context.vault)).find(
      (entry) => entry.characterId === args.characterId,
    );
    if (character?.avatarObjectKey == null) return { dataUrl: null };

    const bytes = await context.characters.readAvatar(context.vault, character.avatarObjectKey);
    return {
      dataUrl: `data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`,
    };
  });

  handle(IPC_INVOKE.vaultCharacterList, emptyArgsSchema, async () => ({
    characters: await context.characters.list(context.vault),
  }));

  /** olvida un personaje aqui. En el proveedor sigue existiendo */
  handle(IPC_INVOKE.vaultCharacterForget, vaultCharacterForgetArgsSchema, async (args) => {
    await savePrivateItem('private-character', args.characterId);
    return { characters: await context.characters.removeForTrash(context.vault, args.characterId) };
  });

  /**
   * genera un medio y lo guarda cifrado en la conversacion.
   *
   * La usan DOS caminos: el panel manual y la peticion que el modelo hace
   * dentro de una conversacion. Es la misma operacion, y tenerla dos veces
   * garantizaria que una de las dos se olvide de cifrar o de sondear.
   */
  /**
   * genera con AI Horde, que es gratis y no guarda personajes.
   *
   * La diferencia de fondo con el proveedor de pago: alli la identidad vive en
   * su servidor detras de un identificador, y aqui vive en la receta local. Por
   * eso esta rama compone el prompt entero —aspecto, ropa y escena— en vez de
   * mandar solo la escena.
   *
   * No hay video: el horde no genera video. Se dice en vez de intentarlo.
   */
  /**
   * lee una imagen ya guardada de la conversacion para partir de ella.
   *
   * Los bytes se descifran en memoria y viajan en el CUERPO de la peticion:
   * nunca se publica una URL, que es la misma razon por la que se sondea en vez
   * de usar un callback (`D-042`).
   *
   * Solo webp: es lo que documenta la API del horde y es lo que ella misma
   * devuelve, asi que partir de una imagen suya funciona siempre. Un adjunto en
   * PNG se rechaza con su motivo en vez de mandarlo y esperar a ver.
   */
  const readSourceImage = async (conversationId: string, mediaId: string): Promise<string> => {
    const { bytes, mimeType } = await context.privateMedia.read(
      context.vault,
      conversationId,
      mediaId,
    );
    if (mimeType !== 'image/webp') {
      throw new VaultError(
        `AI Horde solo admite webp como imagen de partida, y esa es ${mimeType}`,
        'usa una imagen generada aqui: todas las del horde son webp',
      );
    }
    // base64 PURO: con el prefijo `data:` el servidor lo decodifica igual y
    // falla mucho despues con un error que no explica nada
    return Buffer.from(bytes).toString('base64');
  };

  /**
   * compone el texto exacto que va a salir hacia el proveedor.
   *
   * Se compone UNA vez, aqui, y lo que se enseña, lo que se apunta en el
   * registro y lo que viaja son el mismo valor. Antes esto vivia dentro del
   * envio y moria con la llamada: si la imagen volvia censurada o con el
   * encuadre borrado por el recorte automatico, no habia nada que mirar.
   *
   * Un personaje que no esta en la boveda cae en el camino de Xavira, que es lo
   * que hacia antes: alli el identificador puede ser suyo y la identidad vive en
   * su servidor, asi que no hace falta receta local.
   */
  const composeImagePlan = (
    character: VaultCharacter | undefined,
    scene: string,
  ): VaultImagePlan => {
    // el ajuste del personaje, resuelto AQUI: `@luxy/shared` no lee ajustes de
    // nadie, se le dan ya decididos. Sin personaje se usa el de siempre
    const cast = character?.imageCast ?? 'character-only';
    if (character?.imageProvider === 'horde') {
      const recipe = character.horde?.recipe ?? null;
      if (recipe === null) {
        throw new VaultError(
          'ese personaje no tiene receta guardada',
          'en AI Horde la apariencia vive en la receta: editalo en Privado y elige modelo y aspecto',
        );
      }
      return composeHordeImagePlan({ recipe, scene, extraNegative: VAULT_IMAGE_NEGATIVE, cast });
    }
    return composeXaviraImagePlan({ scene, extraNegative: VAULT_IMAGE_NEGATIVE, cast });
  };

  /**
   * recorta un valor del proveedor al tope que admite el registro.
   *
   * El nombre de un worker o de un modelo lo escribe gente de fuera y no conoce
   * nuestros limites: uno demasiado largo haria que el apunte entero se
   * rechazara, y se perderia justo el diagnostico que este registro existe para
   * dar.
   */
  const cap = (value: string | null | undefined, max: number): string | null =>
    value === null || value === undefined ? null : value.slice(0, max);

  /**
   * el rastro del proveedor —worker, modelo y semilla—, listo para el registro.
   *
   * Lo componen los dos caminos, el que sale bien y el que falla, y por eso vive
   * en un solo sitio: cuando cada uno escribia lo suyo, el del fallo no escribia
   * nada. Un bloqueo con `rc: csam` enseñaba «Worker —, Modelo —, Semilla no
   * llego a saberse», que parecia decir que el rechazo habia sido sobre el texto
   * antes de encolar. No lo era: el dato venia en la respuesta y no se apuntaba.
   *
   * `attribution` es lo que arregla esa lectura. `reported` cuando el proveedor
   * dijo algo, `absent` cuando se miro y no habia nada —el fallo ocurrio antes
   * de que ningun worker tocara la peticion—, y `null` cuando no se sabe cual de
   * las dos cosas paso. Ningun campo se rellena con lo que se PIDIO: lo pedido
   * ya vive en el plan.
   *
   * QUE SIGNIFICA UN RASTRO VACIO NO LO DECIDE ESTA FUNCION, y por eso `silence`
   * es obligatorio. Un rastro vacio tiene tres lecturas distintas y solo quien
   * llama sabe cual es la suya: un proveedor que genero pero no publica nada
   * (`reported`: «no lo dijo»), un envio rechazado antes de entrar en la cola
   * (`absent`: «no lo hubo») y una espera que vence sin respuesta, donde la
   * peticion pudo estar en manos de un worker (`null`: «no se apunto»).
   * Escribirlo todo como `absent` hacia que una imagen que existe dijera en
   * pantalla que ningun modelo la habia dibujado.
   */
  const trace = (
    detail: {
      workerName?: string | null;
      workerId?: string | null;
      model?: string | null;
      seed?: string | null;
    } | null,
    silence: VaultImageAttribution | null,
  ): Pick<ImageAttemptPatch, 'seed' | 'model' | 'worker' | 'workerId' | 'attribution'> => {
    // el transporte del horde escribe `''` donde el servidor callo: vacio y
    // ausente son lo mismo aqui, y guardar `''` seria fingir que contesto
    const take = (value: string | null | undefined, max: number): string | null => {
      const capped = cap(value, max);
      return capped === null || capped === '' ? null : capped;
    };
    const seed = take(detail?.seed, 64);
    const model = take(detail?.model, 128);
    const worker = take(detail?.workerName, 160);
    const workerId = take(detail?.workerId, 128);
    const known = seed !== null || model !== null || worker !== null || workerId !== null;
    return { seed, model, worker, workerId, attribution: known ? 'reported' : silence };
  };

  /**
   * apunta un intento nuevo y devuelve su identificador.
   *
   * El identificador se sortea aqui y no dentro del almacen porque el envio lo
   * necesita aunque el apunte falle: sin el, una generacion correcta no podria
   * enlazar su medio con nada y el fallo de un archivo de disco acabaria
   * decidiendo si se genera o no. Apuntar es contabilidad, no permiso.
   *
   * MENOS CUANDO EL ESTADO ES `pending`, donde es justo lo contrario: ahi el
   * registro ES el permiso, porque `vaultImageCommit` solo puede generar sobre
   * un intento que `loadPendingAttempt` encuentre en disco. Un alta perdida
   * dejaria una tarjeta que promete una imagen que no se puede ni aprobar ni
   * descartar, y ademas borraria del turno siguiente el aviso que impide que
   * ella la de por mandada. Todavia no se ha gastado nada, asi que fallar es el
   * lado seguro: quien llama lo cuenta como el fallo de la imagen y el turno de
   * texto sale entero igual.
   */
  const startAttempt = async (input: {
    conversationId: string;
    characterId: string | null;
    plan: VaultImagePlan | null;
    state: VaultImageAttemptState;
    /** foto o video. Lo pide el modelo y decide por que rama se genera despues */
    kind?: 'image' | 'video';
    source?: VaultImagePlanSource;
    malformedReason?: VaultImageMalformedReason;
  }): Promise<string> => {
    const attemptId = randomUUID();
    try {
      const entry: ImageAttempt = imageAttemptSchema.parse({
        attemptId,
        conversationId: input.conversationId,
        characterId: input.characterId,
        createdAt: new Date().toISOString(),
        state: input.state,
        source: input.source ?? 'compuesto',
        plan: input.plan,
        planId: input.plan?.planId ?? '',
        kind: input.kind ?? 'image',
        malformedReason: input.malformedReason ?? null,
      } satisfies z.input<typeof imageAttemptSchema>);
      await context.imageAttempts.append(context.vault, input.conversationId, entry);
    } catch {
      // ni el motivo ni la ruta: un mensaje de `fs` lleva dentro el nombre del
      // archivo, y el nombre del archivo es la conversacion
      context.log('el registro de intentos de imagen no admitio el alta', {
        attemptId,
        estado: input.state,
      });
      if (input.state === 'pending') {
        throw new VaultError(
          'no se ha podido apuntar la imagen que quedaba por aprobar',
          'vuelve a pedirsela; si sigue fallando, la boveda de este equipo no se deja escribir',
        );
      }
      return attemptId;
    }
    // la poda es limpieza y no decide nada. Va en su propio `try` para que su
    // fallo no pueda tirar un pendiente que SI quedo escrito: ahi el alta ya
    // esta hecha y la decision se puede tomar
    try {
      await context.imageAttempts.prune(context.vault, input.conversationId);
    } catch {
      context.log('el registro de intentos de imagen no admitio la poda', { attemptId });
    }
    return attemptId;
  };

  /**
   * cierra o corrige un intento ya apuntado.
   *
   * NUNCA lanza. Un fallo del registro no puede tirar una generacion que salio
   * bien ni, peor todavia, sustituir el error real del proveedor por uno de
   * disco justo cuando el usuario esta intentando entender por que no le llego
   * la imagen.
   */
  const noteAttempt = async (
    conversationId: string,
    attemptId: string,
    patch: ImageAttemptPatch,
  ): Promise<void> => {
    try {
      await context.imageAttempts.update(context.vault, conversationId, attemptId, patch);
    } catch {
      context.log('el registro de intentos de imagen no admitio el cambio', {
        attemptId,
        estado: patch.state ?? null,
      });
    }
  };

  const generateHordeImage = async (input: {
    conversationId: string;
    /** el texto exacto que sale, ya compuesto. Aqui solo se transporta */
    plan: HordeImagePlan;
    /** el intento que ya esta apuntado: esta funcion lo cierra, no lo crea */
    attemptId: string;
    kind: 'image' | 'video';
    characterId: string;
    /** identificador LOCAL de un medio de esta conversacion, para img2img */
    fromMediaId?: string;
  }): Promise<{
    mediaId: string;
    mimeType: string;
    byteSize: number;
    costCredits: number | null;
    costUnit: "creditos" | "kudos";
  }> => {
    if (input.kind === 'video') {
      throw new VaultError(
        'AI Horde no genera video',
        'para video hace falta el proveedor de pago; este personaje solo hace imagenes',
      );
    }

    const controller = new AbortController();
    const options = hordeOptions(controller.signal);
    const sourceImage =
      input.fromMediaId === undefined
        ? null
        : await readSourceImage(input.conversationId, input.fromMediaId);
    // UNA sola entrada al transporte: `request.prompt` es `plan.joined`, tal
    // cual. No se vuelve a unir, no se vuelve a recortar y no se vuelve a mirar
    // la receta, que es lo unico que garantiza que lo enseñado y lo enviado no
    // puedan separarse. `shared` viaja dentro de los parametros del plan, y lo
    // decide la receta del personaje y no una constante.
    //
    // Lo que se manda es una PETICION, no un hecho: el horde decide por su
    // cuenta y contesta lo que hizo en el estado del trabajo. Por eso lo que se
    // apunta al terminar es su respuesta (`sharedByServer`) y no esta linea
    const request = planToHordeRequest(input.plan, { sourceImage, dryRun: false });

    /**
     * los avisos del envio, recogidos FUERA del `try`.
     *
     * Dentro morirían con la excepcion, y son justo lo que explica un rechazo
     * posterior: incluyen el fabricado `AnonymousKeySharesImage`, que avisa de
     * que con la clave anonima el horde dona la imagen aunque se pida lo
     * contrario. Hasta ahora del envio solo se recogia el identificador.
     */
    let warnings: ImageAttemptWarning[] = [];

    /**
     * si la peticion llego a entrar en la cola.
     *
     * Separa los dos silencios del camino que falla: mientras es `false`, nada
     * salio de aqui y «no lo hubo» es verdad; en cuanto es `true` la peticion
     * esta en manos del horde y lo unico honesto ante un fallo sin datos es
     * decir que no se apunto.
     */
    let submitted = false;

    // como va la cola, hacia la ventana y hacia el log.
    //
    // El sondeo da unas ochenta vueltas en diez minutos y hasta ahora se tiraban
    // todas: la pantalla se quedaba en blanco y al final decia «no estuvo lista
    // a tiempo», que no distingue «estabas el 300º de la cola» de «ningun worker
    // sirve tus modelos». Solo viajan contadores; ni el prompt ni la imagen.
    let ultimo: HordeQueueProgress | null = null;
    const onProgress = (progress: {
      queuePosition: number;
      waitTimeSeconds: number;
      waiting: number;
      processing: number;
      finished: number;
    }): void => {
      const actual: HordeQueueProgress = {
        queuePosition: progress.queuePosition,
        waitTimeSeconds: progress.waitTimeSeconds,
        waiting: progress.waiting,
        processing: progress.processing,
        finished: progress.finished,
      };
      // la ventana recibe TODAS: es un contador en pantalla y tiene que bajar
      const window = context.getMainWindow();
      if (window !== null && !window.isDestroyed()) {
        window.webContents.send(IPC_EVENT.hordeProgress, actual);
      }
      // el log solo las que dicen algo nuevo: ochenta lineas identicas esconden
      // justo el momento en que la peticion avanza
      if (worthReporting(ultimo, actual)) {
        context.log('cola de AI Horde', actual);
      }
      ultimo = actual;
    };

    try {
      const submission = await submitImage(request, options);
      submitted = true;
      // el tope del registro es 20: recortar aqui vale mas que perder el apunte
      // entero por un aviso de sobra
      warnings = submission.warnings
        .slice(0, 20)
        .map((warning) => ({ code: cap(warning.code, 120) ?? '', message: cap(warning.message, 600) ?? '' }));
      // se apuntan ANTES de esperar, que puede tardar diez minutos: si Studio se
      // cierra a mitad, lo que ya se sabe del envio no se pierde
      await noteAttempt(input.conversationId, input.attemptId, { warnings });

      const result = await awaitImage(submission.id, { ...options, onProgress });
      const [generation] = result.generations;
      if (generation === undefined) {
        throw new VaultError('AI Horde termino sin devolver ninguna imagen');
      }

      const { bytes, mimeType } = await downloadImage(generation.img, options);

      // se cifra ANTES de tocar el disco, igual que en el otro proveedor
      const stored = await context.privateMedia.add(context.vault, input.conversationId, bytes, {
        mimeType,
        displayName: null,
        // LO QUE SE MANDO DE VERDAD, no solo la escena.
        //
        // El esquema define este campo como «lo que se PIDIO al generar, tal y
        // como se le mando al proveedor», y se guardaba unicamente el trozo que
        // escribe el modelo de la conversacion. El aspecto fijo del personaje y
        // su ropa —que van DELANTE y son los que deciden si la cara es la
        // suya— no quedaban en ningun sitio.
        //
        // Consecuencia: cuando una imagen no se parecia al personaje no habia
        // forma de saber si la receta habia llegado o no. Se discutio a ciegas
        // dos veces. Esto ya esta cifrado con la imagen, asi que guardarlo
        // entero no expone nada nuevo.
        prompt: request.prompt,
        width: input.plan.params.width,
        height: input.plan.params.height,
        durationMs: null,
        characterId: input.characterId,
        provider: 'horde',
        // el modelo que de verdad la genero, que puede no ser el primero de la
        // lista: se mandan varios justo para que lo coja el que este libre
        model: generation.model,
        // el enlace con el registro de intentos: una REFERENCIA, no una copia.
        // La semilla real, el worker y los avisos viven alli, que es tambien
        // donde quedan los intentos que no llegaron a producir ningun medio
        attemptId: input.attemptId,
      });

      // la semilla REAL y el worker, que hasta ahora solo pasaban por el log.
      //
      // Con `params.seed` a null la sortea el servidor, asi que esta es la
      // unica forma de volver a sacar una imagen que salio bien
      await noteAttempt(input.conversationId, input.attemptId, {
        state: 'ok',
        mediaId: cap(stored.mediaId, 128),
        // aqui hubo generacion: si algun campo viene vacio es que el horde no lo
        // contesto, no que no hubiera worker
        ...trace(generation, 'reported'),
        kudos: result.kudos,
        // LO QUE EL SERVIDOR HIZO con la imagen, al lado de lo que se le pidio.
        //
        // Lo pedido ya estaba guardado en `plan.params.shared`; esto es lo que
        // contesta el horde en el estado del trabajo, y puede no coincidir
        // porque la decision es suya. El campo ya se leia en el adaptador y no
        // llegaba a ningun sitio: sin el, «se compartio» era una suposicion a
        // partir de la casilla, no una observacion
        sharedByServer: result.shared,
        warnings,
      });

      context.log('medio privado generado', {
        proveedor: 'horde',
        kind: input.kind,
        byteSize: stored.byteSize,
        // el modelo que la cogio de verdad. Sin esto, «la misma semilla da
        // caras distintas» no se puede ni empezar a diagnosticar
        modelo: generation.model,
        // y QUIEN lo ejecuto. Dos workers con el mismo modelo pueden dar
        // resultados distintos: version del fichero, backend y retoques son
        // suyos, no del horde. Ya venia en la respuesta y se tiraba
        worker: generation.workerName,
        // el nombre lo cambia el voluntario cuando quiere; esto no
        workerId: generation.workerId,
        // dos huellas y ni una palabra de texto: con ellas se encuentra el
        // intento en el registro cifrado, que es donde SI esta el prompt
        attemptId: input.attemptId,
        planId: input.plan.planId,
        avisos: warnings.length,
        // se pidio / se hizo, los dos al lado. Son dos booleanos y ni una
        // palabra del contenido, y son la unica forma de ver en el log que el
        // servidor no hace siempre lo que se le pide
        compartidaPedida: input.plan.params.shared,
        compartidaSegunElServidor: result.shared,
      });

      return {
        mediaId: stored.mediaId,
        mimeType,
        byteSize: stored.byteSize,
        // kudos, no dinero: no se compran y no se gastan de una cartera. Se
        // enseñan igual porque son lo que decide la espera del proximo turno, y
        // la unidad viaja con el numero para que la pantalla no los llame
        // creditos, que es lo que cobra el OTRO proveedor
        costCredits: result.kudos,
        costUnit: 'kudos',
      };
    } catch (error) {
      // ANTES de aplanar el error, que es donde se perdia lo unico estable que
      // trae: `rc`. 'csam' es el filtro de la red y no se reintenta; 'censored'
      // es el filtro propio del worker que te toco y con otro sale. Al
      // construir el `VaultError` los dos acaban siendo «no salio», y el usuario
      // se queda sin saber cual de las dos cosas le paso.
      //
      // Y `request` es una variable local que muere aqui: si el plan no
      // quedara apuntado, un fallo dejaria una frase y nada que mirar.
      const rc = error instanceof HordeError ? error.rc : null;
      // Y EL RASTRO, que es lo que hacia imposible cerrar un diagnostico.
      //
      // Un bloqueo de la red llega con la imagen ya generada: el worker, el
      // modelo y la semilla vienen dentro de la respuesta y viajan en el error.
      // Apuntarlos aqui es lo unico que separa «el filtro juzgo el texto al
      // encolar» de «el filtro juzgo la imagen ya dibujada», que son dos sitios
      // distintos donde mirar.
      //
      // Cuando el error no trae nada, lo que se escribe depende de si la
      // peticion llego a encolarse. Antes del envio no la tuvo nadie y `absent`
      // es cierto. Despues NO SE PUEDE SABER: el sondeo pudo ver `processing`
      // por encima de cero —un worker dibujando— y aun asi vencer el plazo, asi
      // que ahi va `null` y la pantalla dice «no se apunto». Escribir `absent`
      // en ese caso era afirmar que no hubo generacion, que es justo lo que el
      // vencimiento no permite concluir.
      const attribution = error instanceof HordeError ? error.attribution : null;
      await noteAttempt(input.conversationId, input.attemptId, {
        state: 'failed',
        rc: cap(rc, 64),
        ...trace(attribution, submitted ? null : 'absent'),
        errorMessage: cap(redact(error instanceof Error ? error.message : String(error)), 1000),
        warnings,
        plan: input.plan,
      });

      if (error instanceof HordeError) throw new VaultError(error.message, error.hint);
      throw error;
    }
  };

  const generatePrivateMedia = async (input: {
    conversationId: string;
    characterId: string;
    /** lo que se va a mandar, ya compuesto y ya apuntado. Aqui no se recompone */
    plan: VaultImagePlan;
    attemptId: string;
    kind: 'image' | 'video';
    fromGenerationId?: string;
    /**
     * imagen de ESTA conversacion de la que partir (img2img).
     *
     * Solo la entiende AI Horde. El proveedor de pago mantiene la identidad con
     * su propio personaje y no necesita ninguna imagen de entrada; ademas la
     * retiro a proposito.
     */
    fromMediaId?: string;
  }): Promise<{
    mediaId: string;
    mimeType: string;
    byteSize: number;
    costCredits: number | null;
    costUnit: "creditos" | "kudos";
  }> => {
    const character = (await context.characters.list(context.vault)).find(
      (entry) => entry.characterId === input.characterId,
    );
    // manda el PLAN, no el personaje.
    //
    // El proveedor sigue siendo del personaje —dos personajes de la misma
    // boveda pueden generarse en sitios distintos—, pero el plan ya se compuso
    // para uno de los dos, y entre componerlo y mandarlo puede pasar el tiempo
    // que tarde una persona en decidir. Volver a preguntarselo al personaje
    // ahora significaria mandar un texto compuesto con la receta local a la API
    // del otro proveedor si el interruptor cambio en medio.
    if (input.plan.provider === 'horde') {
      return generateHordeImage({
        ...input,
        plan: input.plan,
        characterId: character?.characterId ?? input.characterId,
      });
    }
    const plan = input.plan;

    const controller = new AbortController();
    const options = mediaProviderOptions(controller.signal);
    // el identificador que entiende SU API vive en `xavira`, no en la clave de
    // la boveda. En un personaje anterior a `D-068` coinciden; en uno nacido en
    // el horde al que se le añade Xavira despues, no
    const args = {
      ...input,
      characterId: character?.xavira?.characterId ?? input.characterId,
    };

    // la misma bandera que el horde, y por el mismo motivo: este `try` envuelve
    // TAMBIEN el arranque, asi que atrapa rechazos que ocurren antes de que se
    // genere nada —sin creditos, clave invalida, la red caida—. Decir
    // «reported» ahi afirmaria que el proveedor genero la imagen y se callo
    // quien la hizo, cuando lo que hizo fue negarse a empezar
    let started = false;

    try {
      const startedGeneration =
        args.kind === 'image'
          ? await generateImage(
              {
                characterId: args.characterId,
                prompt: plan.prompt,
                // lo que NO debe salir. Va aqui y nunca en el prompt: el
                // positivo no tiene el concepto de «no» y nombrar algo para
                // negarlo lo invoca. Viaja dentro del plan para que lo que se
                // enseña y lo que se manda sigan siendo el mismo valor tambien
                // en este lado
                negativePromptAppend: plan.negativeAppend,
              },
              options,
            )
          : await generateVideo(
              {
                characterId: args.characterId,
                prompt: plan.prompt,
                negativePromptAppend: plan.negativeAppend,
                ...(args.fromGenerationId === undefined
                  ? {}
                  : { fromGenerationId: args.fromGenerationId }),
              },
              options,
            );

      // a partir de aqui el proveedor SI ha empezado a generar, asi que un
      // rastro vacio es suyo y no del registro
      started = true;

      // sondeo, nunca callback: un callback exigiria una URL publica y el
      // contenido pasaria por el gateway (D-042)
      const finished = await awaitGeneration(startedGeneration, options);
      if (finished.outputUrl === null) {
        throw new VaultError('el proveedor no devolvio ningun resultado');
      }

      const { bytes, mimeType } = await downloadOutput(finished.outputUrl, options);

      // se cifra ANTES de tocar el disco: los bytes descargados no llegan a
      // existir sin cifrar en el sistema de ficheros en ningun momento
      const stored = await context.privateMedia.add(context.vault, args.conversationId, bytes, {
        mimeType,
        displayName: null,
        prompt: plan.prompt,
        width: null,
        height: null,
        durationMs: null,
        characterId: args.characterId,
        provider: 'xavira',
        model: null,
        attemptId: input.attemptId,
      });

      // el coste de aqui son CREDITOS y el campo del registro son kudos: meter
      // uno en el otro dejaria dentro de un mes un numero que no se puede leer
      await noteAttempt(input.conversationId, input.attemptId, {
        state: 'ok',
        mediaId: cap(stored.mediaId, 128),
        // este proveedor no PUBLICA quien la genero, con que modelo ni con que
        // semilla: no es una red de voluntarios. Pero generarla la genero, y con
        // algun modelo y alguna semilla, asi que el silencio es suyo y no del
        // registro: `reported` con los campos a null, que la pantalla lee como
        // «no lo dijo». Con `absent` una imagen que existe decia «no lo hubo»
        ...trace(null, 'reported'),
        warnings: [],
      });

      // ni el prompt, ni la conversacion, ni la URL del resultado
      context.log('medio privado generado', {
        kind: args.kind,
        byteSize: stored.byteSize,
        attemptId: input.attemptId,
        planId: plan.planId,
      });

      return {
        mediaId: stored.mediaId,
        mimeType,
        byteSize: stored.byteSize,
        costCredits: finished.costCredits,
        costUnit: 'creditos',
      };
    } catch (error) {
      // el mismo tratamiento que en el horde: el codigo del rechazo se apunta
      // ANTES de aplanar el error, porque es lo unico estable que trae —su
      // propia documentacion pide decidir por el codigo y nunca por el mensaje—
      // y al construir el `VaultError` se pierde
      await noteAttempt(input.conversationId, input.attemptId, {
        state: 'failed',
        rc: cap(error instanceof XaviraError ? error.code : null, 64),
        // Xavira no publica nunca el rastro, asi que cuando SI llego a generar
        // el silencio es suyo (`reported`). Pero si fallo antes de empezar —sin
        // creditos, clave invalida— no hubo ninguna generacion de la que callar,
        // y decirlo seria la misma mentira que este arreglo vino a quitar, con
        // el signo cambiado: `absent` es lo unico que se puede afirmar ahi
        ...trace(null, started ? 'reported' : 'absent'),
        errorMessage: cap(redact(error instanceof Error ? error.message : String(error)), 1000),
        plan,
      });

      if (error instanceof XaviraError) throw new VaultError(error.message, error.hint);
      throw error;
    }
  };

  /** generar desde el panel: lo pide el y lo espera, asi que es una espera suya */
  const generateMediaNow = async (args: z.infer<typeof vaultMediaGenerateArgsSchema>) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    const character = (await context.characters.list(context.vault)).find(
      (entry) => entry.characterId === args.characterId,
    );
    // el panel manual no revisa nada: el texto lo acaba de escribir la persona
    // que pulsa el boton. Pero el intento se apunta igual, porque un registro
    // con un agujero justo en el camino que mas se usa para probar cosas no
    // sirve para diagnosticar nada
    const plan = composeImagePlan(character, args.prompt);
    const attemptId = await startAttempt({
      conversationId: args.conversationId,
      characterId: character?.characterId ?? args.characterId,
      plan,
      state: 'sent',
      kind: args.kind,
    });
    return generatePrivateMedia({
      conversationId: args.conversationId,
      characterId: args.characterId,
      plan,
      attemptId,
      kind: args.kind,
      ...(args.fromGenerationId === undefined ? {} : { fromGenerationId: args.fromGenerationId }),
      ...(args.fromMediaId === undefined ? {} : { fromMediaId: args.fromMediaId }),
    });
  };

  handle(IPC_INVOKE.vaultMediaGenerate, vaultMediaGenerateArgsSchema, (args) =>
    whileUserWaits(() => generateMediaNow(args)),
  );

  /**
   * cierra un intento cuando el fallo del registro SI importa.
   *
   * Es lo contrario de `noteAttempt`, y la diferencia es de quien paga: alli se
   * apunta despues de haber gastado y callar es lo correcto, porque un archivo
   * de disco no puede sustituir «te lo censuraron» por «no se pudo escribir».
   * Aqui todavia no se ha gastado nada, y un pendiente que se queda pendiente
   * se puede pulsar dos veces y cobrarse dos veces.
   *
   * El mensaje que sale es fijo a proposito: el de `fs` lleva dentro la ruta
   * del archivo, y el nombre de ese archivo es la conversacion.
   */
  const settleAttempt = async (
    conversationId: string,
    attemptId: string,
    patch: ImageAttemptPatch,
  ): Promise<void> => {
    try {
      const updated = await context.imageAttempts.update(
        context.vault,
        conversationId,
        attemptId,
        patch,
      );
      if (updated === undefined) {
        throw new VaultError('ese intento de imagen ya no esta en el registro');
      }
    } catch (error) {
      if (error instanceof VaultError) throw error;
      throw new VaultError(
        'no se ha podido apuntar la decision sobre esa imagen',
        'vuelve a intentarlo; si sigue fallando, la boveda de este equipo no se deja escribir',
      );
    }
  };

  /**
   * el pendiente sobre el que se decide, ya comprobado.
   *
   * Tres cosas y ninguna es paranoia: que exista —el anillo del registro tiene
   * tope y una tarjeta vieja puede apuntar a algo que ya no esta—, que sea de
   * ESTA conversacion, y que siga esperando. Lo ultimo es lo que impide que una
   * ventana abierta desde ayer mande otra vez una imagen que ya se genero, o
   * una que un mensaje posterior dejo sin sentido.
   */
  const loadPendingAttempt = async (
    conversationId: string,
    attemptId: string,
  ): Promise<{ attempt: ImageAttempt; plan: VaultImagePlan }> => {
    const attempts = await context.imageAttempts.list(context.vault, conversationId);
    const attempt = attempts.find((entry) => entry.attemptId === attemptId);
    if (attempt === undefined) {
      throw new VaultError(
        'ese intento de imagen ya no esta en el registro',
        'pidesela otra vez: el registro guarda los ultimos de cada conversacion',
      );
    }
    // el archivo es por conversacion, asi que esto no deberia poder pasar; se
    // comprueba igual porque es lo unico que ata la decision a su propio hilo
    if (attempt.conversationId !== conversationId) {
      throw new VaultError('ese intento de imagen es de otra conversacion');
    }
    if (attempt.state !== 'pending') {
      const { message, hint } = settledAttemptMessage(attempt.state);
      throw new VaultError(message, hint);
    }
    if (attempt.plan === null) {
      throw new VaultError(
        'ese intento no guardo el texto que se iba a mandar',
        'pidesela otra vez: sin el texto no hay nada que aprobar',
      );
    }
    return { attempt, plan: attempt.plan };
  };

  /**
   * el texto definitivo: el compuesto, o el que escribio Daniel.
   *
   * La correccion llega del renderer y por tanto es entrada externa: se valida
   * en el esquema del canal, se aplica sobre el plan que estaba GUARDADO —no
   * sobre uno que venga de fuera— y la huella se recalcula aqui. Un `planId`
   * que llegue del otro lado no se cree nunca: es una huella de comparacion, no
   * una firma.
   */
  const planForDecision = (
    attempt: ImageAttempt,
    base: VaultImagePlan,
    edit: VaultImagePlanEdit | null,
  ): { plan: VaultImagePlan; source: VaultImagePlanSource } => {
    if (edit === null) return { plan: base, source: attempt.source };

    const edited = planFromEdit(base, edit);
    if (edited === null) {
      throw new VaultError(
        'esa correccion no es del mismo proveedor que el texto que estaba esperando',
        'vuelve a abrir el panel: el personaje cambio de proveedor de imagenes desde que se compuso',
      );
    }
    return { plan: vaultImagePlanSchema.parse(edited.plan), source: edited.source };
  };

  /**
   * la imagen que quedo esperando decision en esa conversacion.
   *
   * Existe para que la tarjeta reaparezca al reabrir Studio. Sin esto, cerrar
   * la ventana equivaldria a descartar en silencio, que es justo lo que el
   * registro cifrado existe para no hacer.
   */
  handle(IPC_INVOKE.vaultImagePending, vaultImagePendingArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    const attempt = await context.imageAttempts.pending(context.vault, args.conversationId);
    return { attempt: attempt ?? null };
  });

  /** lo que se mando de verdad en esa conversacion, del mas antiguo al ultimo */
  handle(IPC_INVOKE.vaultImageAttempts, vaultImageAttemptsArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');
    return { attempts: await context.imageAttempts.list(context.vault, args.conversationId) };
  });

  /**
   * los pendientes que se estan decidiendo AHORA MISMO en este proceso.
   *
   * Lo que impide pagar dos veces la misma imagen era un comprobar-y-escribir
   * con `await` en medio: `loadPendingAttempt` lee el registro y comprueba que
   * el intento siga `pending`, y solo despues `settleAttempt` escribe 'sent'.
   * Dos pulsaciones seguidas caben enteras en ese hueco —el autorepeat del
   * teclado dispara clicks antes de que React repinte y apague el boton—, las
   * dos leen 'pending' y las dos generan. `update` no compara el estado previo,
   * asi que el cerrojo tiene que estar aqui.
   *
   * De memoria y sin caducidad: el registro es local y solo lo escribe este
   * proceso. Se toma ANTES del primer `await`, que es donde cabe la segunda
   * pulsacion, y se suelta en el `finally` pase lo que pase.
   */
  const decidingAttempts = new Set<string>();

  /**
   * la decision sobre el texto que iba a salir: mandarlo o tirarlo.
   *
   * Es el unico camino por el que se genera una imagen que el personaje pidio
   * con la revision puesta. `discard` no llama a nadie y no cuesta nada;
   * `generate` marca el intento como mandado ANTES de tocar al proveedor, para
   * que el mismo pendiente no se pueda pagar dos veces.
   */
  const commitImageNow = async (args: z.infer<typeof vaultImageCommitArgsSchema>) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const lock = `${args.conversationId}:${args.attemptId}`;
    if (decidingAttempts.has(lock)) {
      throw new VaultError(
        'esa imagen ya se esta decidiendo',
        'espera a que termine: pulsar dos veces generaria dos y cobraria las dos',
      );
    }
    decidingAttempts.add(lock);
    try {
      const { attempt, plan: base } = await loadPendingAttempt(args.conversationId, args.attemptId);

      if (args.action === 'discard') {
        await settleAttempt(args.conversationId, attempt.attemptId, { state: 'discarded' });
        // la decision y las dos huellas; ni el texto ni de quien era
        context.log('plan de imagen descartado', {
          attemptId: attempt.attemptId,
          planId: attempt.planId,
        });
        return {
          attemptId: attempt.attemptId,
          state: 'discarded' as const,
          mediaId: null,
          mimeType: null,
          byteSize: null,
          costCredits: null,
          costUnit: null,
        };
      }

      const { plan, source } = planForDecision(attempt, base, args.edit);
      if (attempt.characterId === null) {
        throw new VaultError(
          'ese intento no guarda de quien era la imagen',
          'elige un personaje en la conversacion y pidesela otra vez',
        );
      }

      await settleAttempt(args.conversationId, attempt.attemptId, {
        state: 'sent',
        source,
        plan,
        planId: plan.planId,
      });

      // el texto que se aprobo se manda TAL CUAL: no se vuelve a componer, no se
      // vuelve a recortar y no se vuelve a mirar la receta. Es la misma entrada
      // al transporte que usa el camino automatico
      const generated = await generatePrivateMedia({
        conversationId: args.conversationId,
        characterId: attempt.characterId,
        plan,
        attemptId: attempt.attemptId,
        // lo que se pidio en su dia, no 'image' a secas: con la revision puesta
        // el turno acaba aqui, y suponer la foto fija generaba otra cosa de la
        // pedida y la cobraba igual
        kind: attempt.kind,
      });

      // ESTA es la imagen del turno anterior a partir de ahora.
      //
      // Con la revision puesta el turno termino sin `mediaId`, asi que se borro
      // de la lista; la foto llega despues, aqui. Sin volver a apuntarla, el
      // dato cierto que sostiene «otra porfa» —en tu turno anterior le mandaste
      // una— seria siempre falso justo con el ajuste por defecto, y la puerta
      // quedaria a merced de las heuristicas de texto que ese dato existe para
      // no necesitar
      ultimaRespuestaConImagen.set(args.conversationId, generated.mediaId);

      context.log('plan de imagen aprobado', {
        attemptId: attempt.attemptId,
        planId: plan.planId,
        origen: source,
      });

      return {
        attemptId: attempt.attemptId,
        state: 'ok' as const,
        mediaId: generated.mediaId,
        mimeType: generated.mimeType,
        byteSize: generated.byteSize,
        costCredits: generated.costCredits,
        costUnit: generated.costUnit,
      };
    } finally {
      decidingAttempts.delete(lock);
    }
  };

  handle(IPC_INVOKE.vaultImageCommit, vaultImageCommitArgsSchema, (args) =>
    whileUserWaits(() => commitImageNow(args)),
  );

  /**
   * lo que costaria ese texto, preguntado en seco.
   *
   * `dry_run` recorre la MISMA validacion del servidor que un envio de verdad y
   * devuelve el precio, pero no encola trabajo para ningun worker: no se gasta
   * un kudo y no se genera nada. Por eso el intento sigue `pending` al salir de
   * aqui —preguntar el precio no es decidir— y por eso se pregunta por el texto
   * corregido y no por el compuesto: lo que se estime tiene que ser lo que
   * despues se mande.
   *
   * QUE NO HACE, y la pantalla tiene que decirlo: valida la FORMA —parametros
   * fuera de rango, un modelo que no existe— y da el precio. No predice los dos
   * rechazos que de verdad duelen: `csam` sale de `gen_metadata` DESPUES de
   * generar, y `censored` es el filtro propio del worker que atienda la
   * peticion. Venderlo como «validado» haria que el usuario pulsara Generar y le
   * volviera censurada igual, justo en el caso que motivo todo esto.
   */
  handle(IPC_INVOKE.vaultImageEstimate, vaultImageEstimateArgsSchema, async (args) => {
    if (!context.vault.isUnlocked()) throw new VaultError('la boveda esta bloqueada');

    const { attempt, plan: base } = await loadPendingAttempt(args.conversationId, args.attemptId);
    const { plan } = planForDecision(attempt, base, args.edit);

    if (plan.provider !== 'horde') {
      throw new VaultError(
        'el proveedor de pago no dice lo que cuesta antes de generar',
        'solo AI Horde admite preguntar el precio en seco; aqui el coste se sabe al terminar',
      );
    }

    const controller = new AbortController();
    const options = hordeOptions(controller.signal);

    try {
      // sin imagen de partida a proposito: el camino de la decision genera sin
      // `fromMediaId`, asi que preguntar con una la haria costar otra cosa
      const estimate = await estimateKudos(planToHordeRequest(plan, { dryRun: true }), options);

      // los mismos topes que el registro: un aviso largo no puede hacer que el
      // renderer rechace la respuesta entera y deje la pantalla sin precio
      const warnings: ImageAttemptWarning[] = estimate.warnings.slice(0, 20).map((warning) => ({
        code: cap(warning.code, 120) ?? '',
        message: cap(warning.message, 600) ?? '',
      }));

      // el precio y los contadores; el texto por el que se pregunto se queda
      // donde esta, que es el registro cifrado
      context.log('coste de imagen preguntado en seco', {
        attemptId: attempt.attemptId,
        planId: plan.planId,
        kudos: estimate.kudos,
        avisos: warnings.length,
      });

      return { kudos: estimate.kudos, warnings };
    } catch (error) {
      // un dry run rechazado es informacion util —dice QUE parametro no vale—,
      // asi que el mensaje del horde se conserva tal cual en vez de taparlo con
      // un «no se pudo preguntar el precio»
      if (error instanceof HordeError) throw new VaultError(error.message, error.hint);
      throw error;
    }
  });

  async function chooseAttachmentPath(name: string, title: string): Promise<string | null> {
    const window = context.getMainWindow();
    if (!window) throw new VaultError('No hay ventana para elegir dónde guardar el archivo.');
    const picked = await dialog.showSaveDialog(window, { title, defaultPath: name });
    return picked.canceled || !picked.filePath ? null : picked.filePath;
  }
  handle(IPC_INVOKE.vaultMediaExport, vaultMediaReadArgsSchema, ({ conversationId, mediaId }) =>
    exportVaultAttachment(context.vault, context.privateMedia, conversationId, mediaId,
      (name) => chooseAttachmentPath(name, 'Guardar una copia sin cifrar')));

  handle(IPC_INVOKE.vaultMediaRead, vaultMediaReadArgsSchema, async (args) => {
    const { bytes, mimeType } = await context.privateMedia.read(
      context.vault,
      args.conversationId,
      args.mediaId,
    );

    if (bytes.length > VAULT_PREVIEW_MAX_BYTES || !(mimeType.startsWith('image/') || mimeType.startsWith('video/'))) {
      // se devuelve el tipo pero no el contenido: mandar cientos de megas en
      // base64 por el IPC congela la ventana
      return { mediaId: args.mediaId, mimeType, dataUrl: null };
    }

    return {
      mediaId: args.mediaId,
      mimeType,
      // los bytes descifrados solo viven en memoria: nunca se escribe una copia
      // en claro a disco, ni siquiera temporal
      dataUrl: `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`,
    };
  });

  /**
   * un turno privado de principio a fin.
   *
   * Va aparte del handler para que el envio pueda marcarse en curso ANTES de
   * empezar y borrarse pase lo que pase: mientras dure, el trabajo de fondo no
   * puede leer esta conversacion, porque sus turnos estan cambiando.
   */
  const runPrivateTurn = async (
    args: z.infer<typeof vaultConversationSendArgsSchema>,
    conversationId: string,
    progress: PrivateTurnProgress,
  ) => {
    if (!context.vault.isUnlocked()) {
      throw new VaultError(
        'la boveda esta bloqueada',
        'abrela para poder escribir en una conversacion privada',
      );
    }
    // la guardia de replica y la de lo borrado, ANTES de nada: antes de copiar
    // la foto de perfil a la conversacion y de llamar a ningun modelo. Se repite
    // justo antes de cada escritura, mas abajo
    await sync?.assertMayWrite(conversationId);
    const store = context.privateConversations;

    // el titulo sale del primer mensaje y viaja cifrado con cada turno
    const existing = await store.read(context.vault, conversationId);
    const title =
      existing[0]?.title ??
      args.message.slice(0, 60).replace(/\s+/g, ' ').trim();

    // UNA sola forma de cambiar el dueño de una conversacion que ya existe: el
    // selector Personaje (`D-103`). Se rechaza aqui, antes de guardar nada y de
    // llamar a ningun modelo
    const birth = existing.length === 0;
    if (!birth && (args.characterId !== null || args.characterDescription !== null)) {
      throw new VaultError(
        'el personaje de una conversacion ya empezada se cambia con el selector Personaje',
        'no se ha enviado nada',
      );
    }

    // el dueño, su ficha y las instrucciones, por la UNICA funcion que los
    // resuelve: la misma que la lista, el indice y la pantalla
    const owner = await store.owner(context.vault, conversationId);

    // instrucciones fijas: `null` significa «no las toques» y conserva las que
    // hubiera; una cadena vacia si las borra. Se sellan con el turno del
    // usuario, asi que el historial guarda cuales regian cada respuesta.
    const previousInstructions = owner.instructions;
    let instructions = args.instructions === null ? previousInstructions : args.instructions;
    let changed = args.instructions !== null && args.instructions !== (previousInstructions ?? '');

    // el personaje solo se sella al NACER la conversacion, en su turno 0, y con
    // los tres campos juntos: el id, la ficha de la boveda —nunca la que mande el
    // renderer— y, si no llegan instrucciones, las del personaje. Las cargaba el
    // renderer de forma asincrona y podian llegar tarde
    let characterId = owner.characterId;
    let characterDescription = owner.characterDescription;
    let characterChanged = false;
    let descriptionChanged = false;
    if (birth && args.characterId !== null && args.characterId.length > 0) {
      const born = (await context.characters.list(context.vault)).find(
        (entry) => entry.characterId === args.characterId,
      );
      characterId = args.characterId;
      characterChanged = true;
      // un personaje que no esta en la boveda nace sin ficha: la que mande el
      // renderer no se usa nunca, tampoco como repuesto
      characterDescription = born?.description ?? null;
      descriptionChanged = characterDescription !== null && characterDescription.length > 0;
      if (born !== undefined && args.instructions === null) {
        const inherited = await characterInstructionsFor(born.characterId);
        if (inherited !== null) {
          instructions = inherited;
          changed = true;
        }
      }
    }

    // el avatar del personaje se copia a la conversacion la primera vez que se
    // usa aqui. Vive en la ficha del personaje, que es de otro sitio: sin esta
    // copia, «pasame tu foto de perfil» no tenia NADA que reenviar, y el modelo
    // respondia —con razon— que no podia recuperar ninguna.
    // el personaje tiene que estar EN LA BOVEDA, no solo escrito en el campo.
    // El identificador lo teclea el usuario y nadie lo comprobaba: uno que no
    // esta aqui no tiene avatar que reenviar, no sirve para generar y el
    // proveedor solo lo desmiente al final, cuando ella ya prometio la foto.
    const character =
      characterId === null || characterId.length === 0
        ? undefined
        : (await context.characters.list(context.vault)).find(
            (entry) => entry.characterId === characterId,
          );

    // la ficha EDITADA llega a las conversaciones que ya existen. Antes de
    // `D-103` llegaba al pulsar «Usar» y enviar; con el dueño fijo, sin esto una
    // correccion de su ficha solo se aplicaba abriendo una conversacion nueva.
    // La pone main desde la boveda, nunca el renderer, y se sella con el turno
    // solo cuando cambia. Una ficha vacia en la boveda no borra la sellada: vaciar
    // el campo no es una orden de dejarla sin ficha. Vacia es tambien solo
    // espacios, con el mismo `trim` que el compositor: sin el, una ficha de
    // espacios sustituia a la buena y el prompt se quedaba sin QUIEN ERES
    if (!birth && character !== undefined) {
      const current: unknown = character.description;
      if (
        typeof current === 'string' &&
        current.trim().length > 0 &&
        current !== (characterDescription ?? '')
      ) {
        characterDescription = current;
        descriptionChanged = true;
      }
    }

    if (character !== undefined) await ensureProfilePhoto(conversationId, character);

    // la clave que hace falta es la del proveedor de ESTE personaje. Preguntar
    // siempre por la de pago dejaba sin imagenes a un personaje del horde que
    // estaba perfectamente configurado
    const imageProvider = character?.imageProvider ?? 'xavira';
    const providerSecret =
      imageProvider === 'horde' ? VAULT_HORDE_API_SECRET : VAULT_MEDIA_API_SECRET;

    // solo se le ofrece generar si de verdad se puede: sin personaje conocido o
    // sin clave, ofrecerselo garantiza una promesa incumplida en cada turno
    const imageBlock = imageBlockReason({
      characterId,
      characterInVault: character !== undefined,
      hasApiKey: context.secretStore.get(providerSecret) !== undefined,
    });
    // CAPACIDAD, no oportunidad: dice si en esta maquina y con este personaje
    // se PODRIA generar. Si en este turno TOCA lo decide la puerta, mas abajo,
    // y son dos cosas distintas a proposito: mezclar «no puedo» con «hoy no
    // toca» es el error que este modulo existe para no repetir
    const imageCapable = imageBlock === null;

    // la guardia de replica (`D-110`) y la de lo borrado, justo antes de
    // escribir: una replica sin los hechos sellaria una memoria pobre que
    // ganaria para siempre, y escribir en una conversacion borrada aqui la
    // resucitaria sin que la sincronizacion la llevara a ningun sitio
    await sync?.assertMayWrite(conversationId);
    const userRecord = await store.appendTurn(context.vault, conversationId, {
      role: 'user',
      text: args.message,
      title,
      provider: args.provider,
      model: args.model,
      inputTokens: null,
      outputTokens: null,
      // solo se vuelven a sellar cuando cambian: repetirlas en cada turno
      // engordaria el archivo sin decir nada nuevo
      ...(changed ? { instructions } : {}),
      ...(characterChanged ? { characterId } : {}),
      ...(descriptionChanged ? { characterDescription } : {}),
    });
    // desde aqui, un cierre de la boveda deja un mensaje suyo sin contestar que
    // hay que retirar
    progress.userTurnWritten = true;
    progress.userRecordId = userRecord.recordId;

    // el prompt se arma con la memoria acumulativa mas los ultimos turnos, no
    // con el hilo entero. Si no, cada mensaje de una conversacion larga volveria
    // a enviarlo todo y el coste y la latencia crecerian sin techo hasta chocar
    // con el limite de contexto del modelo.
    const history = await store.read(context.vault, conversationId);
    // la EFECTIVA: en una enganchada, la reescrita con su ficha mientras siga
    // atada (`D-108`). Se usa solo si antes se ha podido apuntar que la usa un
    // mensaje: asi, la memoria que selle este turno sale de ella y la reescritura
    // queda cumplida, y si apuntarlo falla este turno va con la sellada y la
    // reescrita sigue lista para el siguiente. Nada de esto cuesta el turno
    //
    // Tambien sobre una ya `applied`: apuntarlo otra vez cambia su `updatedAt`,
    // y asi un «Volver a la de antes» que la leyo antes de este envio choca en
    // su compare-and-set en vez de dejar la fila en «descartada» con la memoria
    // que selle este turno ya salida de la reescrita (octava ronda). Solo pasa
    // mientras esta atada: en cuanto este turno sella, deja de valer
    const efectiva = await effectiveSealed(conversationId, owner);
    let sealedMemory = efectiva.memory;
    let memoriaReescrita = efectiva.rewritten;
    if (efectiva.rewritten && efectiva.relink !== undefined && memoryRelinks !== undefined) {
      if (
        !(await markRelinkApplied(conversationId, efectiva.relink)) &&
        !(await relinkStillInUse(conversationId, owner, efectiva.record, efectiva.relink))
      ) {
        sealedMemory = efectiva.record?.memory ?? null;
        memoriaReescrita = false;
      }
    }

    // LA PUERTA: si en este turno se le OFRECE generar una imagen nueva.
    //
    // Va aqui, antes de componer el prompt y antes de llamar al modelo, y esa es
    // la parte que no se puede mover. Vetar el bloque despues de que el modelo
    // lo escriba seria peor que el fallo: Lia ya habria dicho «toma, mirame» y
    // la foto no llegaria nunca, que es la promesa rota que el propio bloque
    // prohibe. Si no se le ofrece generar, no promete generar.
    //
    // El 2026-09-15 genero dos imagenes que nadie habia pedido —un cierre de
    // escena con ternura a las 14:11 y una escena de caricias despues—, cada una
    // con hasta 25 minutos de cola en AI Horde. Ninguno de los dos mensajes
    // nombraba una foto.
    //
    // No toca el camino de REENVIAR: con la puerta cerrada el bloque sigue
    // viajando si hay imagenes guardadas, ofreciendo `mediaId`. Reenviar es
    // gratis e inmediato, asi que cerrarlo no ahorraria nada.
    const lastAssistantText =
      [...history].reverse().find((turn) => turn.role === 'assistant')?.text ?? null;
    // el turno anterior DEL USUARIO, que no es el de ahora: el mensaje de este
    // turno ya se ha añadido al historial unas lineas mas arriba, asi que hay
    // que saltarselo y coger el de antes
    const userTurns = history.filter((turn) => turn.role === 'user');
    const previousUserText =
      userTurns.length >= 2 ? (userTurns[userTurns.length - 2]?.text ?? null) : null;
    const imageGate = imageTurnOpensGate({
      message: args.message,
      // hace falta para entender «si, porfa»: el asentimiento no nombra el
      // asunto, lo nombro ella en su turno anterior
      previousAssistantText: lastAssistantText,
      // y esto para entender «sigo esperando eh». Cuando la puerta cierra por
      // error, o cuando ella esquiva la peticion en personaje, su turno no
      // nombra ninguna foto —«Ahora no, tontorron... quedate aqui conmigo»— y
      // el tema parece cerrado aunque el acabe de pedirla. Sin mirar tambien lo
      // que escribio EL, el bucle se cierra sobre si mismo
      previousUserText,
      // dato cierto: si en el turno anterior ella mando una imagen, el tema
      // esta abierto aunque su pie de foto no nombre nada
      previousTurnSentImage: ultimaRespuestaConImagen.has(conversationId),
      // dato cierto, no adivinanza: si la del turno anterior no llego a salir,
      // la puerta se abre diga lo que diga el mensaje
      lastImageFailed: ultimaImagenFallida.get(conversationId) !== undefined,
    });
    const canGenerateImage = imageCapable && imageGate.open;
    // LA PISTA (F41): el mensaje pide una imagen sin señalar ninguna de las
    // guardadas. El 2026-10-14, con la puerta abierta y CUAL DE LAS DOS delante,
    // «¿Me pasas una foto?» reenvio una vieja mientras ella describia una escena
    // nueva. Se decide aqui por lo mismo que la puerta: el programa ya lo sabe
    // antes de llamar. No cierra el reenvio ni veta nada (`D-090`, punto 3); el
    // bloque solo la imprime con lista y sin fallo anterior
    const pideNueva =
      canGenerateImage &&
      asksForNewImage({
        message: args.message,
        previousTurnSentImage: ultimaRespuestaConImagen.has(conversationId),
      });

    // la imagen que quedo esperando una decision, si quedo alguna.
    //
    // Un mensaje nuevo SUSTITUYE la peticion anterior: pedirle a alguien que
    // apruebe la foto de hace tres turnos, con la escena ya en otro sitio, es
    // pedirle que apruebe algo que ya no quiere. Se marca `superseded` en vez de
    // borrarla porque el registro existe justo para poder mirar despues que se
    // pidio y que no llego a salir.
    //
    // Y se apunta que la habia, porque el prompt de ESTE turno tiene que
    // decirselo: ella ya dijo que mandaba la foto y el usuario no ha visto nada.
    //
    // Entero dentro de un `try`: leer el registro descifra un archivo de disco y
    // eso puede fallar. Un fallo suyo no vale un turno de pago (`D-088`).
    let imagenEsperando = false;
    try {
      const esperando = await context.imageAttempts.pending(context.vault, conversationId);
      if (esperando !== undefined) {
        imagenEsperando = true;
        await noteAttempt(conversationId, esperando.attemptId, { state: 'superseded' });
        // el identificador, nunca el plan: lo que se pidio vive cifrado
        context.log('la imagen pendiente la sustituye un mensaje nuevo', {
          attemptId: esperando.attemptId,
        });
      }
    } catch {
      // ni el motivo ni la ruta: el nombre del archivo ES la conversacion
      imagenEsperando = false;
    }

    // de donde sale la memoria de esta conversacion.
    //
    // La SELLADA gana siempre: `chooseConversationMemory` solo mira el relleno
    // retroactivo cuando no hay ninguna, asi que una conversacion con memoria
    // propia sale de aqui exactamente igual que antes de que esto existiera.
    //
    // Y va entero dentro de un `try`, como los pendientes y por lo mismo: leer el
    // almacen descifra un archivo de disco y eso puede fallar. Un fallo del
    // trabajo de fondo NO puede costar un turno de pago (`D-088`); sin relleno
    // el prompt queda con la memoria de siempre —o sin ninguna, con su aviso de
    // turnos omitidos—, que es el lado seguro.
    const recentTurns = args.omitRecentHistory ? 0 : VAULT_RECENT_TURNS;
    let memoriaElegida: ChosenMemory = { memory: sealedMemory, source: 'turn', gaps: 0 };
    try {
      memoriaElegida = chooseConversationMemory({
        sealed: sealedMemory,
        entry: await context.recaps.entryFor(context.vault, conversationId),
        // el historial ENTERO, con el mensaje que se acaba de guardar: la
        // invariante de cobertura se mide contra la cola literal que viaja en
        // este prompt, no contra la que viajaba cuando se escribio la ficha
        turns: history,
        // al quitar el historial solo viaja literal el mensaje nuevo, ya en history.
        recentTurns: Math.max(1, recentTurns),
      });
    } catch {
      // el motivo NO se registra. Un error de validacion trae dentro el dato que
      // no valido, y ese dato es la ficha de la conversacion: contarlo aqui seria
      // sacar al log justo lo que este archivo nunca escribe
      memoriaElegida = { memory: sealedMemory, source: 'turn', gaps: 0 };
    }
    // en una enganchada, partir de la ficha retroactiva o del indice —escritos
    // sin su ficha— deja la memoria que selle este turno por reescribir, aunque
    // al enganchar no los hubiera (`D-108`). No lanza
    if (memoriaElegida.source !== 'turn' && memoriaElegida.memory !== null && memoryRelink !== null) {
      await memoryRelink.noteInheritedMemoryUsed(conversationId, owner);
    }

    // sin esta lista el modelo no puede reenviar nada: no sabe que hay, asi que
    // genera otra —pagando— cada vez que le piden «la de antes»
    const existingImages = (await context.privateMedia.list(context.vault, conversationId))
      .filter((item) => /^(image|video)\//.test(item.metadata.mimeType)).map(
      (item) => {
        // el orden lo decide `imageDescriptionFor`, que vive en shared con sus
        // pruebas: aqui se leia `prompt` y nunca `caption`, asi que describir
        // una imagen era decorativo
        const description = imageDescriptionFor(item.metadata);
        // la foto de perfil se anuncia COMO TAL, y ademas con lo que se ve en
        // ella. El personaje tiene que saber que ese retrato suyo existe aunque
        // ya no se enseñe siempre en pantalla
        // `isProfilePhotoOf` y no el `characterId` a secas: con eso, TODA imagen
        // generada de ella salia anunciada como su foto de perfil (`D-108`)
        const esAvatar =
          character !== undefined && isProfilePhotoOf(item.metadata, character.characterId);
        return {
          mediaId: item.mediaId,
          description: esAvatar ? profilePhotoLine(description) : description,
        };
      },
    );
    // los turnos que ya viajan como historial reciente no se transcriben otra
    // vez: estarian dos veces en el mismo prompt
    const oldestRecent = history.slice(-1 - recentTurns)[0]?.sequence;

    // el reloj y la zona se leen AQUI y se pasan como dato: lo que fecha el
    // turno —los recuerdos y los pendientes— es puro en esa parte, y asi se
    // puede probar «el jueves dicho en jueves» sin esperar a que sea jueves.
    //
    // La zona sale del sistema porque es donde vive quien escribe: una
    // conversacion de las once de la noche tiene que fecharse en SU dia, no en
    // el UTC, que iba un dia por detras a partir de las diez.
    //
    // Y es UNO para todo el turno. Con dos relojes, «hace 7 dias» podria salir
    // en el recuerdo y «hace 8» en la promesa del mismo dia, que es exactamente
    // la clase de contradiccion que delata a una maquina.
    const anchor = {
      instant: new Date().toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      // el dia civil empieza a las cinco: de madrugada se sigue hablando de
      // «esta noche», no de la noche de ayer
      dayStartsAtHour: 5,
    };

    const recall = await buildRecall(context.privateMemory, context.vault, args.message, {
      anchor,
      // los recuerdos son del personaje: un hilo sin personaje no hereda los de
      // nadie, y uno con otro personaje tampoco ve los de este
      characterId,
      // su nombre sale en muchos momentos: no sirve para elegir entre ellos
      ignoreWords: character === undefined ? [] : [character.label],
      ...(oldestRecent === undefined
        ? {}
        : { alreadyInPrompt: { conversationId, fromSequence: oldestRecent } }),
    });

    // la memoria de sus dos ultimas conversaciones (`D-105`), solo con la casilla
    // de su ficha encendida: entera, sin `plan` ni `openQuestions` (quinta
    // ronda). Entero dentro de un `try`: lee memorias selladas y fichas del
    // disco, y un fallo suyo no vale un turno de pago (`D-088`). Sin bloque, el
    // prompt queda como sin la casilla. El motivo NO se registra: un error de
    // validacion trae dentro el texto que no valido
    const recentOn = character?.recentMemories === 'recent-two' && characterId !== null;
    let recentEntries: RecentMemoryEntry[] = [];
    let recentPhrases: RecentPhrase[] = [];
    // la memoria usable de una conversacion de las recientes: la sellada o, si
    // no hay, la ficha retroactiva APROBADA y al dia. El indice deducido del
    // catalogo entra sin que nadie lo apruebe y no vale aqui. Los tramos sin
    // resumir de la ficha viajan con ella: sin ellos, una ficha que se salto
    // escenas se presentaria como si lo contara todo
    const usableRecentMemory = async (
      recentId: string,
      turns: readonly { sequence: number; createdAt: string }[],
      /**
       * `false` para el control de `ecoRecientes`, que se mide y NO viaja: no
       * la usa ningun mensaje, asi que no se apunta nada
       */
      travels = true,
    ): Promise<{ memory: ConversationMemory; source: 'turn' | 'recap'; gaps: number } | null> => {
      // la EFECTIVA, la misma que viaja en su propio hilo (`D-108`): si se leyera
      // la sellada a secas, una enganchada llevaria a sus otras conversaciones
      // la memoria escrita sin su ficha. Una LISTA se apunta como usada antes
      // de llevarla fuera, igual que hace el turno de su hilo: si no, una
      // enganchada que Daniel no sigue se quedaba en «lista» para siempre y sus
      // otras conversaciones recibian la de antes (octava ronda). Si apuntarlo
      // falla, viaja la sellada
      const efectiva = await effectiveSealed(recentId);
      let sellada = efectiva.memory;
      if (
        travels &&
        efectiva.rewritten &&
        efectiva.relink?.status === 'ready' &&
        !(await markRelinkApplied(recentId, efectiva.relink))
      ) {
        sellada = efectiva.record?.memory ?? null;
      }
      if (sellada !== null) return { memory: sellada, source: 'turn', gaps: 0 };
      const elegido = chooseConversationMemory({
        sealed: null,
        entry: await context.recaps.entryFor(context.vault, recentId),
        turns,
      });
      return elegido.source === 'recap' && elegido.memory !== null
        ? { memory: elegido.memory, source: 'recap', gaps: elegido.gaps }
        : null;
    };
    // la tercera mas reciente, que NO viaja: el control de `ecoRecientes`. Se
    // fija AQUI, en la misma eleccion que las dos que viajan, y su memoria se lee
    // al final del turno. Elegirla al final podia dar otra cosa: un turno dura
    // minutos, y un enganche en medio cambia la recencia y convertia en «tercera»
    // una de las que si viajaron. Solo lleva posiciones y fechas, nunca texto
    let recentControl: {
      conversationId: string;
      date: string;
      title: string;
      turns: { sequence: number; createdAt: string }[];
    } | null = null;
    let recientes: {
      formato: number;
      conversaciones: number;
      sinMemoria: number;
      caracteres: number;
      hechos: number;
      decisiones: number;
      lecciones: number;
      recortadas: number;
      fuera: number;
      cortadasAlGuardar: number;
      huecos: number;
      sinIndice: boolean;
    } | null = null;
    let recientesError = false;
    if (recentOn && characterId !== null) {
      try {
        // la linea temporal construye el indice si aun no esta; `recentFor` lee
        // lo construido
        const linea = await context.privateMemory.timeline(context.vault);
        const turnosDe = (recentId: string): { sequence: number; createdAt: string }[] =>
          linea
            .filter((turno) => turno.conversationId === recentId)
            .map((turno) => ({ sequence: turno.sequence, createdAt: turno.createdAt }));
        const candidatas = context.privateMemory.recentFor(
          characterId,
          conversationId,
          RECENT_MEMORIES_COUNT + 1,
        );
        const elegidas = candidatas.slice(0, RECENT_MEMORIES_COUNT);
        const tercera = candidatas[RECENT_MEMORIES_COUNT];
        recentControl =
          tercera === undefined
            ? null
            : {
                conversationId: tercera.conversationId,
                date: civilDayLabel(tercera.updatedAt, anchor),
                title: tercera.title,
                turns: turnosDe(tercera.conversationId),
              };
        const items: RecentMemoryItem[] = [];
        let sinMemoria = 0;
        for (const elegida of elegidas) {
          const usable = await usableRecentMemory(
            elegida.conversationId,
            turnosDe(elegida.conversationId),
          );
          // sin memoria usable se salta y NO se rellena con la tercera: la
          // pantalla dice «sus dos mas recientes»
          if (usable === null) {
            sinMemoria += 1;
            continue;
          }
          items.push({
            date: civilDayLabel(elegida.updatedAt, anchor),
            title: elegida.title,
            memory: usable.memory,
            source: usable.source,
            gaps: usable.gaps,
          });
        }
        const condensado = condenseRecentMemories(items);
        recentEntries = condensado.entries;
        recentPhrases = condensado.phrases;
        recientes = {
          // 1, o sin el campo, es la version corta: separa los turnos de antes y
          // de despues de la quinta ronda en cualquier comparacion
          formato: RECENT_MEMORIES_FORMAT,
          conversaciones: condensado.entries.length,
          sinMemoria,
          caracteres: condensado.stats.caracteres,
          hechos: condensado.stats.hechos,
          decisiones: condensado.stats.decisiones,
          lecciones: condensado.stats.lecciones,
          // la salvaguarda de 6.000 por conversacion: cuantas toco y cuantos
          // caracteres de entradas enteras quito. Con lo medido, cero
          recortadas: condensado.stats.recortadas,
          fuera: condensado.stats.fuera,
          // textos guardados con el `slice` de antes, arreglados al presentarlos
          cortadasAlGuardar: condensado.stats.cortadasAlGuardar,
          // tramos sin resumir de las fichas que viajaron, que van avisados
          huecos: condensado.stats.huecos,
          // el indice se invalido a mitad de construirlo: `conversaciones: 0`
          // no es «no tiene otras», es que este turno no pudo mirar
          sinIndice: !context.privateMemory.isBuilt(),
        };
      } catch {
        recentEntries = [];
        recentPhrases = [];
        recentControl = null;
        recientes = null;
        recientesError = true;
      }
    }

    // lo que quedo pendiente entre los dos y toca sacar HOY, si toca alguno.
    //
    // Va entero dentro de un `try`. El almacen se lee de disco y se abre con la
    // boveda, la linea temporal descifra el historial y la seleccion es
    // aritmetica sobre las dos: cualquiera de esas tres cosas puede fallar, y
    // ninguna vale un turno de pago perdido. Sin pendientes el prompt queda
    // exactamente como estaba, que es el lado seguro.
    let pendientes: PendingSelection | null = null;
    // el ajuste del personaje (`D-104`). Sin personaje, apagado, como las notas
    // de direccion
    const esporadicos = character?.pendingPacing === 'sparse';
    // lo apuntado y su alcance, guardados para MEDIR despues. Se quedan aqui
    // porque solo existen si el almacen se dejo abrir, y la medida no puede
    // volver a leerlo: seria descifrar el mismo archivo dos veces por turno.
    let notasYAlcance: {
      notes: readonly RelationNote[];
      conversations: ReadonlySet<string>;
    } | null = null;
    try {
      const apuntado = await context.relations.read(context.vault);
      // primero la linea temporal, que es la que construye el indice si aun no
      // esta: `conversationsFor` y `turnAt` leen lo ya construido y sin esto
      // devolverian el conjunto vacio y `null`, es decir, ningun pendiente
      const linea = await context.privateMemory.timeline(context.vault, characterId);
      // el alcance es del PERSONAJE: un hilo sin personaje no hereda las
      // promesas de nadie (`D-062`), igual que no hereda sus recuerdos.
      //
      // Se lee UNA vez y se usa en los dos sitios —la seleccion y la medida—
      // porque dos conjuntos distintos harian incomparables sus cifras
      const conversaciones = context.privateMemory.conversationsFor(characterId);
      notasYAlcance = { notes: apuntado.notes, conversations: conversaciones };
      pendientes = selectPendingForTurn({
        notes: apuntado.notes,
        // un cursor escrito con otro dueño no cuenta como revisado (`D-103`): la
        // guarda de desfase lo tiene que ver como pendiente de releer, que es el
        // lado seguro. La seleccion lee `through` en crudo, asi que se hace aqui
        // con la misma comparacion que `effectiveThrough`
        cursors: apuntado.cursors.map((cursor) => {
          const ownerNow = context.privateMemory.ownerOf(cursor.conversationId);
          return ownerNow === undefined || cursorMatchesOwner(cursor, ownerNow)
            ? cursor
            : { ...cursor, through: -1, throughAt: null };
        }),
        // una conversacion que no se ha podido leer en esta sesion deja turnos
        // sin extraer que hoy no se van a extraer. Contarlos como desfase
        // callaba TODAS las promesas del personaje sin mas aviso que un contador
        // en otra pantalla
        failed: relationSync.failedConversations,
        timeline: linea,
        conversations: conversaciones,
        turnAt: (ref) => context.privateMemory.turnAt(ref.conversationId, ref.sequence),
        current: {
          conversationId,
          // el mensaje que se acaba de guardar: es el ultimo del historial
          sequence: history[history.length - 1]?.sequence ?? 0,
          text: args.message,
          oldestRecent: oldestRecent ?? null,
        },
        anchor,
        now: anchor.instant,
        // el tope del bloque entero, solo con el modo esporadico (`D-104`). El
        // numero de orden sale del historial de ESTA conversacion, que ya lleva
        // el mensaje recien guardado; la linea temporal no vale porque excluye
        // conversaciones y en un hilo excluido daria siempre el primero
        ...(esporadicos
          ? { cadence: { every: PENDING_BLOCK_EVERY, userTurn: userTurns.length } }
          : {}),
      });
    } catch {
      // el motivo NO se registra. Un error de validacion trae dentro el dato que
      // no valido, y ese dato es una cita de la boveda: contarlo aqui seria
      // sacar al log justo lo que este archivo nunca escribe
      pendientes = null;
    }

    // cuanto de lo que YA viaja en el prompt repite una promesa viva.
    //
    // La dosificacion decide que promesa sale hoy, pero solo manda sobre SU
    // bloque. Una promesa copiada en la memoria acumulativa —que la escribe el
    // modelo y se le devuelve entera cada turno con la orden de conservarla— o
    // dicha dentro de una de sus ultimas respuestas vuelve LITERAL en todos los
    // turnos sin pasar por ninguna espera. Son los dos canales que la
    // dosificacion no ve, y sin medirlos un «ofrecidas: 0» se lee como que en
    // ese turno no se le recordo nada, que es justo lo contrario.
    //
    // Mismo `matchesNote` y mismas notas vivas que la seleccion: si no, estas
    // cifras y `abiertas` no se podrian comparar.
    //
    // FUERA del `try` de arriba a proposito: esto es medida, y un fallo suyo no
    // puede quitarle al prompt un bloque que ya estaba calculado.
    let ecoMemoria: { entradas: number; enNotas: number } | null = null;
    let ecoHistorial: { respuestas: number; enNotas: number } | null = null;
    let ecoOtras: { frases: number; enNotas: number } | null = null;
    const medibles = notasYAlcance;
    if (medibles !== null) {
      try {
        const raicesVivas = medibles.notes
          .filter((note) => isLiveNote(note, medibles.conversations))
          .map((note) => quoteStems(note.quote));
        const enAlgunaNota = (texto: string): boolean =>
          raicesVivas.some((raices) => matchesNote(texto, raices));
        // `plan` y `openQuestions` son donde el modelo apunta lo que queda por
        // hacer: es ahi donde una promesa deja de ser un turno y pasa a ser
        // texto fijo del prompt
        const entradas = [
          ...(memoriaElegida.memory?.plan ?? []),
          ...(memoriaElegida.memory?.openQuestions ?? []),
        ];
        // TODAS sus respuestas anteriores de la conversacion, no solo las que
        // viajan como historial reciente: el filtro recorre el hilo entero, y
        // por eso `respuestas` crece con la conversacion. La autocopia sobre lo
        // que viaja la mide la linea 'copia de sus respuestas'. El mensaje nuevo
        // no cuenta: es del usuario y va aparte
        const respuestas = history.slice(0, -1).filter((turn) => turn.role === 'assistant');
        ecoMemoria = {
          entradas: entradas.length,
          enNotas: entradas.filter((entrada) => enAlgunaNota(entrada)).length,
        };
        ecoHistorial = {
          respuestas: respuestas.length,
          enNotas: respuestas.filter((turn) => enAlgunaNota(turn.text)).length,
        };
        // la memoria de otras conversaciones (`D-105`) es el tercer canal: sus
        // frases viajan en cada turno, tambien con el tope de `D-104` cerrado.
        // Solo con la casilla y con bloque; sin el, `null`
        if (recientes !== null) {
          ecoOtras = {
            frases: recentPhrases.length,
            enNotas: recentPhrases.filter((frase) => enAlgunaNota(frase.text)).length,
          };
        }
      } catch {
        // el motivo NO se registra, por lo mismo que arriba: un error de
        // validacion trae dentro la cita que no valido
        ecoMemoria = null;
        ecoHistorial = null;
        ecoOtras = null;
      }
    }

    const bloques = composeVaultPrompt({
      memory: memoriaElegida.memory,
      // los tres origenes NO valen lo mismo y el prompt tiene que decirlo: un
      // relleno puede traer tramos que nadie resumio y un indice no sabe QUE se
      // dijo dentro de ninguna escena. Sin esto, la mera presencia del bloque le
      // quitaria la orden de preguntar justo cuando menos sabe
      memorySource: memoriaElegida.source,
      memoryGaps: memoriaElegida.gaps,
      recall,
      // ya elegidos y dosificados: el modelo no decide cual sale, porque
      // preguntarselo costaria otra llamada de pago por turno
      pending: pendientes?.lines ?? [],
      // el ultimo es el que se acaba de guardar: va aparte como mensaje nuevo
      turns: history.slice(0, -1).map((turn) => ({ role: turn.role, text: turn.text, sequence: turn.sequence })),
      recentTurns,
      message: args.message,
      instructions: instructions === null || instructions.length === 0 ? null : instructions,
      character:
        characterDescription === null || characterDescription.length === 0
          ? null
          : characterDescription,
      canGenerateImage,
      // y si la imagen del turno anterior no llego a salir. Se consume aqui:
      // es informacion para ESTE turno, no un estado que se arrastre
      lastImageError: ultimaImagenFallida.get(conversationId) ?? null,
      // dato cierto, no adivinanza: la que ofrecio se quedo esperando una
      // decision y acaba de caducar con este mensaje
      pendingImageReview: imagenEsperando,
      existingImages,
      // F41: decidido antes de llamar, como la puerta
      newImageRequested: pideNueva,
      // los modelos de anime rinden peor con prosa y los realistas peor con
      // etiquetas sueltas: lo dice la documentacion del proveedor
      imagePromptStyle: imagePromptStyleFor(imageProvider, {
        xaviraModelId: character?.xavira?.modelId ?? null,
        recipe: character?.horde?.recipe ?? null,
      }),
      // el ajuste del personaje: decide si el bloque le pide la escena entera o
      // solo a ella. Sin personaje, el de siempre
      imageCast: character?.imageCast ?? 'character-only',
      // las notas de direccion contra la autocopia (`D-102`). El `??` hace falta
      // por lo mismo que en `imageCast`: sin personaje, apagadas
      replyGuidance: character?.replyGuidance ?? 'none',
      // el modo esporadico de los pendientes (`D-104`). La nota de «ya salio»
      // solo se lee con `sparse`; el dato se pasa siempre porque se calcula
      // siempre, y apagado no puede cambiar nada
      pendingPacing: esporadicos ? 'sparse' : 'per-note',
      pendingAlreadyRaised: (pendientes?.counters.raisedByHer ?? 0) > 0,
      // la memoria de otras conversaciones y la guia de campos (`D-105`). Con la
      // casilla apagada, lista vacia y `false`: ningun push
      recentMemories: recentEntries,
      memoryFieldGuide: recentOn,
    });

    // si viajaron las notas de direccion, leido de lo COMPUESTO y no del ajuste:
    // la de la forma no sale sin respuestas suyas en la ventana aunque el ajuste
    // este encendido. Es la misma variable que lee el registro de la copia, para
    // que las dos lineas digan lo mismo de este prompt
    const notaIniciativa = bloques.some((bloque) => bloque.label === 'iniciativa');
    const notaForma = bloques.some((bloque) => bloque.label === 'forma');
    const variedad = notaIniciativa || notaForma;
    // lo mismo con la nota de «ya salio»: el ajuste encendido no basta, hace
    // falta que ella haya sacado una y que haya respuestas suyas en la ventana
    const notaYaSalio = bloques.some((bloque) => bloque.label === 'pendientes-ya-salio');
    // y la pista de F41, tambien leida de lo COMPUESTO: `pideNueva` no basta,
    // porque sin imagenes guardadas o con un fallo anterior no se imprime
    const pistaNueva = bloques.some(
      (bloque) => bloque.label === 'imagen' && bloque.text.includes(VAULT_IMAGE_NEW_REQUEST_NOTICE),
    );

    // el TAMAÑO de cada bloque, nunca su contenido. Sin esto, «el bloque de
    // imagen se lleva 2.050 tokens» era una estimacion de sobremesa; con esto es
    // un dato de cada turno real, y sin sacar una palabra de la boveda al log
    const prompt = bloques.map((bloque) => bloque.text).join('\n\n');
    const medidas = measureVaultPrompt(bloques);
    context.log('prompt privado compuesto', {
      // a que conversacion pertenece este prompt. Sin esto no se puede datar una
      // linea del registro, que es lo que impidio cerrar el diagnostico de por
      // que el personaje repetia la misma promesa.
      //
      // Va el uuid ENTERO y no una huella: es el mismo nombre que el archivo ya
      // tiene en la boveda, asi que no dice nada que un listado del directorio
      // no diga, y es la unica forma de cruzar el registro con una conversacion
      // que se pueda abrir en Studio. Un hash obligaria a calcularlo a mano cada
      // vez y no se podria juntar con nada. Identificador, jamas contenido
      conversacion: conversationId,
      caracteres: prompt.length,
      tokensEstimados: estimateTokens(prompt),
      // de mayor a menor: lo primero de la lista es lo que hay que mirar
      bloques: medidas.map((m) => m.label + ' ' + String(m.chars) + 'c ' + String(m.share) + '%'),
      // que camino trajo un recuerdo, si alguno: es lo que dice en la practica
      // cual dispara y cual no. El camino, nunca lo que se cito
      recuerdo: recall.quoted?.via ?? 'ninguno',
      // posiciones de turno, nunca texto: dice si lo buscado pudo entrar
      recuerdoTrozo:
        recall.quoted == null
          ? null
          : recall.quoted.excerpt === undefined
            ? 'entero'
            : `${recall.quoted.excerpt.first}-${recall.quoted.excerpt.last}/${recall.quoted.excerpt.total}`,
      lineasIndice: recall.episodes.length,
      fueraDelIndice: recall.omitted ?? 0,
      // de donde salio la memoria y cuantos tramos declarados lleva. Es una
      // CLASIFICACION y una cifra: sin esto, «memoria 380c» no distingue una
      // ficha que vivio la conversacion de un indice que solo sabe los titulos
      memoriaOrigen: memoriaElegida.memory === null ? 'ninguna' : memoriaElegida.source,
      memoriaHuecos: memoriaElegida.gaps,
      // la memoria que viajo es la reescrita con su ficha (`D-108`). Sin esto,
      // una enganchada y una nacida salen iguales en el registro y no se puede
      // saber si la reescritura llego a usarse
      memoriaReescrita,
      // textos de esa memoria con la huella del `slice` de antes, que el bloque
      // `memoria` presenta ya arreglados. Un entero: dice si el arreglo actua
      memoriaCortadasAlGuardar:
        memoriaElegida.memory === null
          ? 0
          : repairSlicedMemory(memoriaElegida.memory, memoryCapsFor(memoriaElegida.source))
              .repaired,
      // si en este turno se le ofrecio generar, y por que. Es una CLASIFICACION
      // —una de cuatro— y no contenido: ni el mensaje ni una palabra suya.
      //
      // Sin el motivo, «cerrada» no se puede diagnosticar: un `sin-motivo` en un
      // turno que si pedia una foto es un agujero del lexico y se arregla
      // ampliandolo, y no hay otra forma de enterarse
      imagenPuerta: canGenerateImage ? 'abierta' : 'cerrada',
      imagenPuertaMotivo: imageGate.reason,
      // si viajo la pista de «pide una nueva» (F41). Un booleano: ni el mensaje
      // ni la palabra que la disparo. Siempre presente, en `false` sin ella
      imagenPistaNueva: pistaNueva,
      // por que NO salio ninguna promesa, que es la pregunta que se hace
      // siempre. «Cero ofrecidas» no dice nada; «cuatro abiertas, tres en
      // reposo y una bloqueada por desfase» se arregla en sitios distintos.
      // Enteros, nunca la cita ni de que iba
      pendientes:
        pendientes === null
          ? null
          : {
              abiertas: pendientes.counters.open,
              ofrecidas: pendientes.counters.offered,
              tocadas: pendientes.counters.touched,
              enEscena: pendientes.counters.inScene,
              enReposo: pendientes.counters.cooling,
              enEspera: pendientes.counters.waiting,
              dormidas: pendientes.counters.dormant,
              bloqueadasPorDesfase: pendientes.counters.blockedStale,
              citaRota: pendientes.counters.quoteBroken,
              // el tope del modo esporadico (`D-104`): si estaba cerrado y
              // cuantas se quedaron fuera por el. «El tope actuo» es lo segundo
              // mayor que cero; lo primero solo dice que no tocaba
              topeCerrado: pendientes.cadenceClosed,
              retenidasPorTope: pendientes.counters.heldByCadence,
              // las que saco ella en la ventana y el no retomo. Se cuenta tambien
              // con el modo apagado: es la linea base de la nota de «ya salio»
              sacadasPorElla: pendientes.counters.raisedByHer,
            },
      // y si no salio ninguna porque la seleccion se cayo. Sin distinguirlo,
      // un almacen ilegible se lee igual que «hoy no tocaba»
      pendientesError: pendientes === null,
      // los DOS canales por los que una promesa vuelve al prompt sin pasar por
      // la dosificacion: cuantas entradas hay y cuantas de ellas hablan de una
      // promesa viva. Enteros y nada mas; `null` si no se pudo leer lo apuntado
      ecoMemoria,
      ecoHistorial,
      // el tercero, con `D-105`: frases de la memoria de otras conversaciones que
      // hablan de una promesa viva. Viajan en cada turno, con el tope cerrado
      // tambien. `null` sin la casilla o sin bloque
      ecoOtras,
      // si viajo cada nota de direccion (`D-102`). Siempre presentes, en `false`
      // cuando no viajan: sin eso no se puede separar un turno con y sin
      notaIniciativa,
      notaForma,
      // el modo esporadico de los pendientes y si viajo su nota (`D-104`).
      // Siempre presentes, igual que las dos de arriba
      pendientesEsporadicos: esporadicos,
      notaYaSalio,
      // la memoria de sus ultimas conversaciones (`D-105`): `null` con la casilla
      // apagada; con ella, cuantas viajaron y cuantas se saltaron por no tener
      // memoria. Enteros, nunca de que iban
      recientes,
      recientesError,
    });

    // dicho ya, se olvida: si no, el personaje seguiria disculpandose por una
    // imagen fallida tres turnos despues
    ultimaImagenFallida.delete(conversationId);

    // ni el texto ni los rasgos: solo si el turno pudo ofrecer imagenes y
    // cuantas habia para reenviar. Sin esto habia que adivinar por que el
    // modelo decia que no podia
    context.log('turno privado', {
      conPersonaje: characterId !== null && characterId.length > 0,
      // la diferencia entre estos dos es exactamente el fallo que costo una
      // tarde: un personaje fijado que la boveda no conoce
      personajeEnBoveda: character !== undefined,
      puedeGenerar: canGenerateImage,
      // capacidad y oportunidad, separadas. `puedeGenerar` en falso con
      // `motivoBloqueo` vacio es la puerta, no una configuracion rota: sin esta
      // pareja se irian a mirar la clave del proveedor sin motivo
      capazDeGenerar: imageCapable,
      puertaAbierta: imageGate.open,
      // el MOTIVO, no solo el booleano: los tres se arreglan en sitios
      // distintos —el identificador, la lista de personajes, o la clave— y
      // saber cual era habria ahorrado dos diagnosticos equivocados
      motivoBloqueo: imageBlock,
      // y de quien seria la clave que falta: un personaje del horde sin clave
      // del horde no se distingue de uno de Xavira sin la suya
      proveedorImagen: imageProvider,
      imagenesDisponibles: existingImages.length,
      // si arrastraba una sin decidir. Un numero que sube turno tras turno dice
      // que la revision molesta mas de lo que ayuda, y eso solo se ve contandolo
      imagenEsperando,
    });

    progress.verifySourceSession?.();
    const result = await context.controller.runLocalTurn({
      localTurnId: randomUUID(),
      provider: args.provider,
      model: args.model,
      projectAlias: args.projectAlias,
      prompt,
      // lo que elija el usuario en la ventana. Sin esta linea el selector
      // existiria y no haria nada, que es como se perdio el modelo una vez
      ...(args.effort === null ? {} : { effort: args.effort }),
    });
    progress.verifySourceSession?.();
    // si lo contesto su CLI, el trabajo de fondo lo sabe: la espera de ese
    // lanzamiento —y la de una cuenta sin sesion— se acaba, y una conversacion
    // que falla sola ve al CLI contestar a otra (duodecima ronda). Solo enums
    // y horas: nada del turno sale de aqui
    noteVisibleTurn(
      auxiliaryCooldown,
      { provider: args.provider, model: args.model, effort: args.effort },
      result,
    );

    // lo que el modelo pidio generar, y como acabo. Se devuelve a la interfaz
    // para que pueda decir «no habia clave» o «el proveedor fallo» en vez de
    // callarse: una imagen que no aparece sin explicacion parece un cuelgue
    let image: {
      mediaId: string | null;
      costCredits: number | null;
      costUnit: "creditos" | "kudos" | null;
      error: string | null;
      /** `done` es el camino de siempre; los otros dos antes no llegaban aqui */
      state: VaultImageTurnState;
      /** el intento en el registro cifrado, para poder mirarlo despues */
      attemptId: string | null;
      /**
       * el texto que va a salir, entero, SOLO cuando hay algo que decidir.
       *
       * Viaja en memoria hasta la ventana y no se escribe por este camino. Y no
       * se mete dentro de `error`: la pantalla pinta `error` tal cual, asi que
       * eso seria escribir contenido de la boveda en un mensaje de error.
       */
      plan: VaultImagePlan | null;
    } | null = null;

    // se calculaba y se tiraba. Un modelo que escribe mal el bloque deja de
    // actualizar la memoria sin que nadie lo vea: la conversacion sigue
    // funcionando y solo semanas despues parece que «se le olvidan cosas»
    // `null` cuando la llamada ni siquiera llego a completarse.
    //
    // Antes se quedaba en `absent`, y la pantalla lo enseñaba como «este turno
    // no aporto memoria nueva; si se repite, ese modelo no esta escribiendo
    // bien el bloque». Con un 429 del proveedor eso culpa al modelo de algo que
    // nunca ocurrio, y encima al lado del error de verdad.
    let memoryStatus: ConversationMemoryStatus | null =
      result.outcome === 'failed' ? null : 'absent';

    let wroteReply = false;
    // la memoria que selle este turno, para medir si copia la memoria de otras
    // conversaciones. Nunca va al registro
    let memoriaNueva: ConversationMemory | null = null;
    // lo que de verdad leyo el usuario, sin el bloque de memoria ni la peticion
    // de imagen. Es contra esto —y no contra la respuesta cruda— contra lo que
    // se mira si ella saco alguna de las promesas que se le enseñaron
    let respuestaVisible = '';
    // por que via pidio la imagen, si pidio alguna (F41). Sin esto, en el
    // registro un reenvio y «esa imagen no existe» salian iguales: `done` y sin
    // intento los dos
    let imagenVia: 'reenvio' | 'generar' | null = null;
    if (result.outcome !== 'failed' && result.text.length > 0) {
      wroteReply = true;
      // la memoria viaja DENTRO de la respuesta y se separa aqui: lo que se
      // guarda como turno es solo el texto visible, sin el bloque tecnico
      const parsed = parseConversationMemoryResponse(result.text);
      // la memoria la separa el agente y la manda aparte: el texto ya no lleva el
      // bloque, y buscarlo solo ahi daba `absent` en TODOS los turnos, asi que
      // la memoria acumulativa de Privado no se guardaba nunca
      const memoria = memoryOfTurn(result, parsed);
      memoryStatus = memoria.status;
      memoriaNueva = memoria.memory;
      // y despues la peticion de imagen, sobre lo que quedo. El orden es el
      // inverso al del prompt: la memoria va la ultima, asi que sale la primera
      const imageRequest = parseVaultImageRequest(parsed.visibleText);
      respuestaVisible = imageRequest.visibleText;
      imagenVia =
        imageRequest.request === null
          ? null
          : imageRequest.request.mediaId !== undefined
            ? 'reenvio'
            : 'generar';
      // una imagen que se genera en cuanto su texto este guardado
      let generacionAplazada: {
        characterId: string;
        plan: VaultImagePlan;
        attemptId: string;
        kind: 'image' | 'video';
      } | null = null;

      if (imageRequest.request?.mediaId !== undefined) {
        // reenviar lo que ya existe: gratis e inmediato. Se comprueba que sea
        // de ESTA conversacion, porque el identificador lo escribe el modelo y
        // podria inventarse uno de otra
        const known = await context.privateMedia.list(context.vault, conversationId);
        const found = known.find((item) => item.mediaId === imageRequest.request?.mediaId && /^(image|video)\//.test(item.metadata.mimeType));
        // F41: reenvio en un turno cuyo bloque llevaba la pista de «pide una
        // nueva». No se veta —ella ya dijo «ahi tienes» (`D-090`, punto 1)—: se
        // cuenta, para saber si la pista sirve. Enteros y un booleano, nunca el
        // mensaje ni el pie de foto
        if (found !== undefined && pistaNueva) {
          context.log('reenvio pese a pedir una nueva', {
            imagenesDisponibles: existingImages.length,
            mismaQueLaAnterior: ultimaRespuestaConImagen.get(conversationId) === found.mediaId,
          });
        }
        image =
          found === undefined
            ? {
                mediaId: null,
                costCredits: null,
                costUnit: null,
                error: 'esa imagen no existe en esta conversacion',
                state: 'done',
                attemptId: null,
                plan: null,
              }
            : {
                mediaId: found.mediaId,
                costCredits: null,
                costUnit: null,
                error: null,
                // reenviar no genera nada: no hay intento que apuntar ni texto
                // que revisar, se lee del disco cifrado y ya esta
                state: 'done',
                attemptId: null,
                plan: null,
              };
      } else if (
        imageRequest.request?.prompt !== undefined &&
        canGenerateImage &&
        character !== undefined
      ) {
        // fuera del `try` para que el fallo tambien sepa a que intento pertenece:
        // es lo que despues abre «ver lo que se mando»
        let apunte: string | null = null;
        try {
          // el plan se compone aqui y se apunta ANTES de mandarlo: si el envio
          // revienta —o si Studio se cierra a mitad del sondeo—, lo que se iba
          // a mandar ya esta en el registro en vez de morir con la llamada
          const plan = composeImagePlan(character, imageRequest.request.prompt);

          // EL TURNO TERMINA SIN GENERAR.
          //
          // No se pausa nada ni se mantiene abierta ninguna promesa: el texto de
          // ella se guarda entero en su sitio de siempre, el compositor queda
          // libre y la peticion de imagen se queda esperando en el registro. Lo
          // contrario —esperar a una persona dentro del `ipcMain.handle`—
          // mantendria `sendInFlight` puesto, y con el puesto el trabajo de
          // fondo no puede leer esta conversacion: media hora de escena
          // bloqueada por una tarjeta sin pulsar.
          if (character.imageReview === 'siempre') {
            apunte = await startAttempt({
              conversationId,
              characterId: character.characterId,
              plan,
              state: 'pending',
              // lo que se pidio, no lo que se supone. El intento es lo unico
              // que queda entre componer el plan y aprobarlo: sin esto, un
              // video aprobado se generaria como foto fija
              kind: imageRequest.request.kind,
            });
            image = {
              mediaId: null,
              costCredits: null,
              costUnit: null,
              // no es un error: no ha pasado nada malo, todavia no ha pasado
              // nada. Ponerlo aqui haria que la pantalla lo pintara en rojo
              error: null,
              state: 'pending',
              attemptId: apunte,
              plan,
            };
          } else {
            apunte = await startAttempt({
              conversationId,
              characterId: character.characterId,
              plan,
              state: 'sent',
              kind: imageRequest.request.kind,
            });
            // se genera DESPUES de guardar su texto, no aqui (revision del
            // 28/09). Generar antes dejaba la respuesta —ya recibida y pagada—
            // colgando de la imagen: con AI Horde eso son hasta 23 minutos, mas
            // que el aplazamiento de Win+L (10) y, sumados al turno, mas que la
            // espera maxima (35). Si la boveda se cerraba en medio se perdian el
            // texto de ella y el mensaje de el. Ahora lo unico que se puede
            // perder es la imagen, como cuando se genera desde el panel (`D-106`)
            generacionAplazada = {
              characterId: character.characterId,
              plan,
              attemptId: apunte,
              kind: imageRequest.request.kind,
            };
            image = {
              mediaId: null,
              costCredits: null,
              costUnit: null,
              error: null,
              state: 'done',
              attemptId: apunte,
              plan: null,
            };
          }
        } catch (error) {
          // una generacion fallida NO tira la respuesta de texto: lo escrito
          // sigue valiendo y se guarda igual, con el fallo al lado.
          //
          // Y se apunta para el turno siguiente: sin esto el personaje cree
          // que la mando
          ultimaImagenFallida.set(
            conversationId,
            redact(error instanceof Error ? error.message : String(error)),
          );
          image = {
            mediaId: null,
            costCredits: null,
            costUnit: null,
            error: redact(error instanceof Error ? error.message : String(error)),
            state: 'done',
            attemptId: apunte,
            // el plan NO viaja con un fallo: lo que se mando se lee del registro
            // con `attemptId`, que es donde esta cifrado
            plan: null,
          };
        }
      } else if (imageRequest.request !== null) {
        // escribio un bloque de generar en un turno en el que NO se le ofrecio
        // generar. Es un motivo distinto de los tres de capacidad —aqui la clave
        // esta, el personaje esta— y hay que contarlo: es el numero que dice si
        // la puerta se esta peleando con el modelo. Si sube, o el lexico cierra
        // turnos legitimos o el bloque cerrado no se esta entendiendo
        const puertaCerrada = imageCapable && !imageGate.open;
        if (puertaCerrada) {
          context.log('imagen pedida con la puerta cerrada', {
            motivoPuerta: imageGate.reason,
            imagenesDisponibles: existingImages.length,
          });
        }
        image = {
          mediaId: null,
          costCredits: null,
          costUnit: null,
          // tres motivos distintos con tres arreglos distintos: mezclarlos
          // mandaba a mirar la clave cuando el problema era el identificador.
          // Y el cuarto no es un fallo de configuracion: decir «elige un
          // personaje» cuando el personaje esta elegido manda a arreglar algo
          // que no esta roto
          error: puertaCerrada
            ? 'en este turno no se le ofrecio generar una imagen nueva: nadie habia hablado de fotos'
            : imageBlockMessage(imageBlock ?? 'sin-personaje', imageProvider),
          state: 'done',
          attemptId: null,
          plan: null,
        };
      } else if (
        imageRequest.status === 'truncated_block' ||
        imageRequest.status === 'invalid'
      ) {
        // LA CUARTA RAMA, que hasta ahora no existia.
        //
        // `parseVaultImageRequest` ya distinguia estos dos casos y devolvia el
        // motivo, pero NADIE leia ese `status`: un bloque cortado a mitad o mal
        // escrito salia de aqui exactamente igual que un turno en el que ella no
        // pidio ninguna imagen. Para el usuario eso es la peor version del
        // fallo: ella dice «toma, mirame» y debajo no hay nada ni explicacion.
        //
        // No se genera nada —no hay texto que mandar, que es justo el problema—
        // pero se apunta el intento: sin el, esto no se puede contar, y si le
        // pasa a un modelo en cada tercer turno hay que cambiar de modelo, no
        // de proveedor de imagenes.
        const attemptId = await startAttempt({
          conversationId,
          characterId: character?.characterId ?? null,
          plan: null,
          state: 'malformed',
          malformedReason: imageRequest.status,
        });
        // el motivo tecnico, para ELLA, en el turno siguiente. No es el mismo
        // texto que ve el usuario: «ella intento mandarte una imagen» dicho
        // dentro de su propio prompt no significa nada
        ultimaImagenFallida.set(
          conversationId,
          imageRequest.status === 'truncated_block'
            ? 'el bloque de imagen llego cortado y no se pudo leer lo que pedias'
            : 'el bloque de imagen estaba mal escrito y no se pudo leer lo que pedias',
        );
        image = {
          mediaId: null,
          costCredits: null,
          costUnit: null,
          error:
            imageRequest.status === 'truncated_block'
              ? 'ella intento mandarte una imagen y el bloque se corto'
              : 'ella intento mandarte una imagen y el bloque estaba mal escrito',
          state: 'malformed',
          attemptId,
          plan: null,
        };
      }

      // la misma guardia que para su mensaje: el papel pudo decidirse mientras
      // contestaba, y una replica no sella nada
      await sync?.assertMayWrite(conversationId);
      const savedReply = await store.appendTurn(
        context.vault,
        conversationId,
        {
          role: 'assistant',
          text: imageRequest.visibleText,
          title,
          provider: args.provider,
          model: result.executedModel ?? args.model,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
        },
        // sin memoria valida no se guarda ninguna: se conserva la anterior, que
        // sigue siendo buena. Un turno malo no borra la conversacion (D-019)
        memoria.memory === null ? undefined : { memory: memoria.memory },
      );
      // la respuesta ya esta en disco: un cierre a partir de aqui no la pierde
      progress.reply = {
        outcome: result.outcome,
        model: result.executedModel ?? args.model,
        memoryStatus,
        image,
      };
      if (progress.verifySourceSession) {
        progress.verifySourceSession();
        progress.sourceReceipt = privatePromptReceipt(conversationId, savedReply.sequence, bloques,
          { total: Math.max(0, history.length - 1), limit: recentTurns });
      }

      // y ahora, con su texto a salvo, la imagen. Un cierre de la boveda a mitad
      // tira solo esto: el `catch` lo trata como cualquier generacion fallida y
      // el turno sale con su texto
      const aplazada = generacionAplazada;
      if (aplazada !== null) {
        progress.onReplySaved(aplazada.plan.provider !== 'horde');
        try {
          const generated = await generatePrivateMedia({ conversationId, ...aplazada });
          image = {
            mediaId: generated.mediaId,
            costCredits: generated.costCredits,
            costUnit: generated.costUnit,
            error: null,
            state: 'done',
            attemptId: aplazada.attemptId,
            plan: null,
          };
        } catch (error) {
          // lo mismo que el `catch` de arriba: el fallo, redactado, para la
          // pantalla y para el turno siguiente, que si no cree que la mando.
          //
          // Con la boveda ya cerrada, el error es el de la boveda bloqueada: al
          // turno siguiente le llegaba como motivo un error interno. Se le dice
          // lo que paso, y el aviso del envio lo cuenta (octava ronda)
          const perdidaPorCierre = !context.vault.isUnlocked();
          if (perdidaPorCierre) progress.imageLostToLock = true;
          const motivo = perdidaPorCierre
            ? 'la bóveda se cerró mientras se hacía y la imagen se perdió'
            : redact(error instanceof Error ? error.message : String(error));
          ultimaImagenFallida.set(conversationId, motivo);
          image = {
            mediaId: null,
            costCredits: null,
            costUnit: null,
            error: motivo,
            state: 'done',
            attemptId: aplazada.attemptId,
            plan: null,
          };
        }
        progress.reply = { ...progress.reply, image };
      }

      // si este turno llevo imagen, el siguiente sabe que el tema esta abierto.
      // Se apunta aqui y no dentro de cada rama porque las tres —reenviar,
      // generar y fallar— acaban en el mismo sitio, y lo que importa es si el
      // usuario vio una imagen, no como llego.
      //
      // Un pendiente NO cuenta: no hubo imagen. La condicion mira `mediaId` y
      // por eso ya era correcta, pero es la clase de linea que alguien
      // «arreglaria» a `image !== null` sin ver que eso haria creer al turno
      // siguiente que el usuario vio algo que sigue esperando aprobacion
      if (image !== null && image.mediaId !== null) {
        ultimaRespuestaConImagen.set(conversationId, image.mediaId);
      } else {
        ultimaRespuestaConImagen.delete(conversationId);
      }
    }

    // si no llego a escribirse ninguna respuesta, el mensaje del usuario queda
    // huerfano. Se retira: un turno sin contestacion no es parte de la
    // conversacion, es un intento fallido, y dejarlo hace que el usuario
    // reescriba lo mismo y acabe con su mensaje dos veces —en pantalla y en el
    // proximo prompt—
    const userTurnKept = wroteReply;
    if (!userTurnKept) {
      // sin su `recordId` no se retira nada: `removeLastTurn` sin registro quita
      // «la ultima linea» sin mirar cual es, justo lo que esta guarda prohibe.
      // Hoy no pasa —`appendTurn` lo devuelve antes de llegar aqui—, pero un
      // cambio que lo saltara borraria la respuesta anterior de ella
      const retired =
        progress.userRecordId !== null &&
        store.removeLastTurn(conversationId, progress.userRecordId);
      // ya no hay mensaje suyo que retirar. Sin esto, si la boveda se cerro
      // durante la llamada, lo siguiente que necesita la llave lanza y el
      // envio llama a `turnCutByLock`, que retiraria OTRA linea: la ultima
      // respuesta buena de ella, sin papelera. `removeLastTurn` no puede
      // mirar el rol —no tiene la llave—, asi que esta marca es la guarda, y el
      // `recordId` la segunda: aunque se volviera a llamar, no casaria
      progress.userTurnWritten = false;
      // el registro dice si se retiro de verdad: con otra linea detras no se toca
      progress.userTurnRetired = retired;
    }

    // el historial ha cambiado: el indice de la memoria episodica deja de estar
    // al dia. Se reconstruye solo, y perezosamente, en la siguiente busqueda
    context.privateMemory.invalidate();

    // si de lo que se le enseño acabo saliendo algo. Es la unica medida de que
    // el bloque sirve para algo: se le pueden estar ofreciendo dos promesas en
    // cada turno y no sacar ninguna nunca, y desde fuera eso se ve igual que no
    // haberselas enseñado. Se compara con las mismas raices que usa la
    // seleccion, asi que cuenta tambien si lo dijo con otras palabras.
    //
    // Solo cuando hubo algo que enseñar y algo que leer: un «mostrados: 0» en
    // cada turno seria ruido en el unico sitio donde se mira lo que paso, y un
    // turno que no llego a contestar contaria como que ella lo ignoro, que es
    // exactamente lo contrario de lo que paso
    if (wroteReply && pendientes !== null && pendientes.lines.length > 0) {
      context.log('pendientes en la respuesta', {
        mostrados: pendientes.lines.length,
        aludidos: pendientes.lines.filter((linea) =>
          matchesNote(respuestaVisible, quoteStems(linea.quote)),
        ).length,
      });
    }

    // cuanto de lo que acaba de escribir estaba ya en sus respuestas anteriores.
    //
    // Es la cifra con la que se juzga todo lo que se haga contra la autocopia
    // (temperatura, instrucciones de forma): sin ella, «se repite menos» seria
    // una impresion. La cifra que manda es la de la ventana —lo que tenia
    // delante, literal—: `ventana.copiados / grupos`, sumada por bloques y
    // comparada con el interruptor encendido y apagado.
    //
    // Pero solo ve la copia LITERAL, y la nota de forma pide justo cambiar las
    // palabras: si la obedece a medias y rehace la misma plantilla con otras,
    // `copiados`, `aperturas` y `cierres` salen a cero, igual que sin copia.
    // Con la nota encendida, que bajen es condicion necesaria, no prueba de que
    // la plantilla se haya roto: eso se ve leyendo las respuestas (`D-102`).
    //
    // El control —otras tantas suyas, las de antes, que NO tenia delante— no es
    // una referencia de «cero copia», y ventana menos control NO mide la copia:
    // la autocopia va en cadena, asi que una plantilla asentada esta en los dos
    // lados y la resta da cero justo cuando la copia es maxima. Lo que separa es
    // la edad: `soloVentana` es la copia reciente, y `ventana.copiados` menos
    // eso, la plantilla que ya venia de antes.
    //
    // Linea propia y no dentro de 'turno privado terminado': esa se escribe
    // tambien cuando la llamada falla, y aqui solo tiene sentido con respuesta.
    // Se mide en cualquier final que la haya guardado, cortado incluido: esa
    // respuesta viaja igual en los prompts siguientes.
    //
    // Cifras y nada mas. Ni texto, ni huellas —seis palabras se adivinan por
    // diccionario—, ni en que posicion estaba lo copiado. Y el fallo va mudo
    // (`D-088`): esto es medida y no puede costar el turno, que ya esta guardado.
    if (wroteReply) {
      let copia: SelfCopyMeasure | null = null;
      let copiaExcluidas = 0;
      let copiaError = false;
      try {
        const referencias = selfCopyReferences(
          // lo mismo que recibio el compositor: sin el mensaje nuevo y con la
          // misma cola, para que la ventana sea la que viajo
          history.slice(0, -1),
          recentTurns,
          // sus turnos dentro de un recuerdo citado viajan literales aunque sean
          // anteriores a la ventana: en el control mentirian
          (recall.quoted?.conversation ?? [])
            .filter((turn) => turn.role === 'assistant')
            .map((turn) => turn.text),
        );
        copiaExcluidas = referencias.excluded;
        copia = measureSelfCopy({
          // lo que se guardo como turno, sin el bloque de memoria ni el de
          // imagen: es lo que viajara en los prompts siguientes
          reply: respuestaVisible,
          window: referencias.window,
          control: referencias.control,
        });
      } catch {
        // el motivo NO se registra: un error aqui podria arrastrar un trozo de
        // lo que se estaba midiendo
        copia = null;
        copiaError = true;
      }
      context.log('copia de sus respuestas', {
        conversacion: conversationId,
        proveedor: args.provider,
        modelo: result.executedModel ?? args.model,
        final: result.outcome,
        // si el prompt llevo alguna nota de direccion (`D-102`), de la misma
        // variable que la linea 'prompt privado compuesto'
        variedad,
        // el tamaño de grupo al lado de las cuentas: si un dia cambia, las
        // lineas viejas no se pueden sumar con las nuevas sin saberlo
        palabrasPorGrupo: SELF_COPY_NGRAM,
        // `null` si la respuesta era mas corta que un grupo: no hay que medir
        grupos: copia?.ngrams ?? null,
        ventana:
          copia === null
            ? null
            : {
                respuestas: copia.window.replies,
                copiados: copia.window.copied,
                racha: copia.window.longestRun,
                aperturas: copia.window.openings,
                cierres: copia.window.closings,
              },
        // `null` mientras no haya ninguna respuesta suya anterior a la ventana.
        // Solo es comparable con la ventana cuando las dos tienen las mismas
        // `respuestas`: al principio de una conversacion el control va corto
        control:
          copia?.control == null
            ? null
            : {
                respuestas: copia.control.replies,
                copiados: copia.control.copied,
                racha: copia.control.longestRun,
                aperturas: copia.control.openings,
                cierres: copia.control.closings,
                excluidas: copiaExcluidas,
              },
        // de lo copiado de la ventana, lo que no estaba en el control; `null`
        // cuando no hay control con el que separarlo
        soloVentana: copia?.windowOnly ?? null,
        copiaError,
      });
    }

    // cuanto tardo el turno de pago y si habia una extraccion corriendo por
    // detras. Son las dos cifras con las que se decide si el disparo inmediato
    // se queda o se deja solo el de inactividad: sin medirlo seria una opinion
    // si la memoria nueva copia frases de la memoria de otras conversaciones, y
    // cuantas sin que nada de ESTA conversacion las respalde: el blanqueo
    // (`D-105`). La respuesta nueva no cuenta como respaldo: puede ser justo la
    // que lo copio. Mudo si falla, como toda medida
    let ecoRecientes: RecentEcho | null = null;
    // que paso con el control: una CLASIFICACION, nunca el motivo. Sin esto,
    // `control: null` no distingue «no tiene tercera» de «no se pudo leer»
    let ecoRecientesControl: 'sin-medida' | 'sin-tercera' | 'sin-memoria' | 'medido' | 'error' =
      'sin-medida';
    if (recentOn && memoriaNueva !== null && recentPhrases.length > 0) {
      // la memoria de la tercera, que se eligio al montar el prompt. Se lee
      // despues de la llamada de pago y en su propio `try`: un fallo aqui quita
      // el control, no la medida
      let controlPhrases: RecentPhrase[] | null = null;
      if (recentControl === null) {
        ecoRecientesControl = 'sin-tercera';
      } else {
        try {
          const usable = await usableRecentMemory(
            recentControl.conversationId,
            recentControl.turns,
            false,
          );
          if (usable === null) {
            ecoRecientesControl = 'sin-memoria';
          } else {
            controlPhrases = condenseRecentMemories([
              {
                date: recentControl.date,
                title: recentControl.title,
                memory: usable.memory,
                source: usable.source,
                gaps: usable.gaps,
              },
            ]).phrases;
            ecoRecientesControl = 'medido';
          }
        } catch {
          controlPhrases = null;
          ecoRecientesControl = 'error';
        }
      }
      try {
        ecoRecientes = measureRecentEcho({
          memory: memoriaNueva,
          phrases: recentPhrases,
          turns: history,
          control: controlPhrases,
          // su nombre sale en casi todas las frases y hacia casar cualquier
          // par que la nombrara (octava ronda), como en el recuerdo de arriba
          ignoreWords: character === undefined ? [] : [character.label],
        });
      } catch {
        ecoRecientes = null;
      }
    }

    context.log('turno privado terminado', {
      ecoRecientes,
      // solo con la casilla encendida: con todo apagado la linea queda como
      // estaba, sin un campo nuevo que nadie documento (septima ronda).
      // Encendida, `sin-medida` es que no hubo memoria nueva o frases que medir
      ...(recentOn ? { ecoRecientesControl } : {}),
      duracionMs: result.durationMs,
      extraccionEnCurso: relationSync.busy,
      final: result.outcome,
      // por que fallo el CLI, si lo dijo: el enum del agente, nunca su mensaje
      // (`INV-FONDO-001`). `null` si no fallo o si fallo sin decir por que
      motivoFallo: result.failureReason ?? null,
      // el total de subclaves derivadas desde que se abrio la boveda: restando
      // la de la linea anterior se ve cuanto costo este turno (`INV-LLAVE-001`)
      derivaciones: context.vault.derivationCount,
      // en que quedo la imagen, si pidio alguna. Una CLASIFICACION y un uuid:
      // ni el texto del plan ni el mensaje de error, que puede traer dentro lo
      // que el proveedor rechazo
      imagen: image?.state ?? null,
      imagenIntento: image?.attemptId ?? null,
      // `reenvio`, `generar` o `null` si no escribio ningun bloque legible (F41)
      imagenVia,
    });

    const { owner: ownerAfter, foreignUpTo: foreignAfter } = await ownerForView(conversationId);
    return {
      conversationId,
      outcome: result.outcome,
      failureReason: result.failureReason ?? null,
      turns: await store.read(context.vault, conversationId),
      instructions: ownerAfter.instructions,
      characterId: ownerAfter.characterId,
      characterDescription: ownerAfter.characterDescription,
      owner: await ownerView(ownerAfter, foreignAfter),
      provider: args.provider,
      model: result.executedModel ?? args.model,
      memoryStatus,
      userTurnKept,
      image,
      error: result.error,
    };
  };

  /**
   * retira el mensaje suyo que se quedo sin respuesta, si lo hay, UNA vez.
   *
   * Lo usan el corte por el cierre de la boveda y el fallo con la boveda abierta
   * (`runLocalTurn` lanza con el agente parado, por ejemplo). En los dos, el
   * mensaje sigue en el cuadro de texto: dejarlo en el historial hacia que al
   * reenviarlo saliera dos veces, en pantalla y en el prompt, y corria la cuenta
   * del tope de `D-104`. Retira por `recordId`, nunca «la ultima linea», y marca
   * que ya lo hizo para que nadie mas lo intente.
   */
  const retireUnansweredTurn = (conversationId: string, progress: PrivateTurnProgress): boolean => {
    if (progress.reply !== null || !progress.userTurnWritten || progress.userRecordId === null) {
      return false;
    }
    const retirado = context.privateConversations.removeLastTurn(
      conversationId,
      progress.userRecordId,
    );
    progress.userTurnWritten = false;
    if (retirado) progress.userTurnRetired = true;
    return retirado;
  };

  /**
   * la boveda se cerro con un envio en curso: Win+L sin esperar, suspender, la
   * X, el boton o salir.
   *
   * La conversacion no puede quedar a medio escribir. Con la respuesta ya
   * guardada se devuelve un resultado correcto —el cuadro de texto se vacia y
   * no se reenvia un duplicado— sin nada descifrado. Sin respuesta, el mensaje
   * suyo se retira, que es la regla de siempre para un turno sin contestar, y
   * se le dice donde sigue su texto. `removeLastTurn` no necesita la llave.
   */
  const turnCutByLock = (
    args: z.infer<typeof vaultConversationSendArgsSchema>,
    conversationId: string,
    progress: PrivateTurnProgress,
  ): VaultConversationSendResult => {
    const reply = progress.reply;
    const retirado = retireUnansweredTurn(conversationId, progress);
    // el hecho y nada mas: ni el mensaje, ni la respuesta, ni el error
    context.log('turno privado cortado por el cierre de la boveda', {
      mensajeRetirado: retirado || progress.userTurnRetired,
      respuestaGuardada: reply !== null,
    });
    if (reply === null) {
      throw new VaultError(SEND_CUT_BY_LOCK.lostMessage, SEND_CUT_BY_LOCK.lostHint);
    }
    return {
      conversationId,
      outcome: reply.outcome,
      // cortado por el cierre: el motivo es la boveda, no la sesion de un CLI
      failureReason: null,
      turns: [],
      instructions: null,
      characterId: null,
      characterDescription: null,
      owner: { source: 'none', label: null, signedAfter: null, linkedAt: null },
      provider: args.provider,
      model: reply.model,
      memoryStatus: reply.memoryStatus,
      userTurnKept: true,
      // el plan es el texto que saldria hacia el proveedor: contenido, y la
      // pantalla que lo recibe ya esta cerrada
      image: reply.image === null ? null : { ...reply.image, plan: null },
      error: progress.imageLostToLock === true ? SEND_CUT_BY_LOCK.imageLost : SEND_CUT_BY_LOCK.savedReply,
    };
  };

  handle(IPC_INVOKE.vaultConversationSend, vaultConversationSendArgsSchema, async (args) => {
    const conversationId = args.conversationId ?? randomUUID();
    // con un cambio de dueño a medio escribir, este turno leeria el dueño de
    // antes y firmaria su respuesta con el de despues (`D-103`)
    if (ownerChangeInFlight.has(conversationId)) {
      throw new VaultError(
        'se esta cambiando el personaje de esta conversacion',
        'espera un momento y vuelve a enviar',
      );
    }
    // con un borrado a medias, este turno escribiria en lo que se esta borrando
    if (erasingInFlight.has(conversationId)) throw erasingNow();
    // un envio por conversacion. La pantalla desactiva Enviar mientras contesta,
    // pero si la ventana se recarga a mitad (Ctrl+R, o un cuelgue del renderer)
    // su estado empieza de cero y dejaba mandar otro —salir de Privado y volver
    // no lo reinicia: `useVault` vive en `App`—: los dos turnos se
    // intercalaban, el primero en terminar quitaba la marca de abajo con el
    // segundo aun en vuelo y, si el primero se
    // quedaba sin respuesta, su mensaje ya no era la ultima linea y quedaba
    // huerfano (revision del 28/09)
    if (sendInFlight.has(conversationId)) {
      throw new VaultError(
        'esa conversacion esta contestando ahora mismo',
        'espera a que llegue su respuesta y vuelve a enviar: tu texto sigue en el cuadro',
      );
    }
    // mientras dure el envio, esta conversacion no se le manda a ningun CLI de
    // fondo: sus turnos estan cambiando, y uno del usuario sin respuesta puede
    // retirarse y reutilizar su numero
    sendInFlight.add(conversationId);
    // el espera la respuesta: mientras llegue, la boveda no se cierra por
    // inactividad (`D-106`). DeepSeek tarda minutos y mirar la pantalla sin
    // tocarla no es irse
    const openAtStart = context.vault.isUnlocked();
    const releaseReply = context.vault.beginUserWait('reply');
    let releaseImage: () => void = () => undefined;
    const progress: PrivateTurnProgress = {
      ...(args.requestSources ? { verifySourceSession: context.vault.guardSession() } : {}),
      userTurnWritten: false,
      userRecordId: null,
      userTurnRetired: false,
      reply: null,
      onReplySaved: (paid) => {
        // la nueva antes de soltar la vieja: sin un instante en que no haya
        // ninguna y la inactividad —o un Win+L aplazado— pueda cerrarla
        releaseImage = context.vault.beginUserWait(paid ? 'turn-image' : 'image');
        releaseReply();
      },
    };
    let turn: VaultConversationSendResult;
    try {
      turn = await runPrivateTurn(args, conversationId, progress);
    } catch (error) {
      // con la boveda abierta es un fallo como los de siempre, y si ya estaba
      // cerrada al empezar no la ha cortado nada. Pero un mensaje suyo ya escrito
      // y sin respuesta se retira igual que cuando la llamada vuelve vacia: su
      // texto sigue en el cuadro, y dejarlo aqui lo duplicaba al reenviar
      if (!openAtStart || context.vault.isUnlocked()) {
        retireUnansweredTurn(conversationId, progress);
        throw error;
      }
      return turnCutByLock(args, conversationId, progress);
    } finally {
      // soltar dos veces no hace nada: vale haya o no habido imagen
      releaseReply();
      releaseImage();
      sendInFlight.delete(conversationId);
    }

    // cerrada no hay llave con la que apuntar nada
    if (!context.vault.isUnlocked()) {
      // soltar la espera puede cerrar Privado justo después de leer los turnos.
      return turnCutByLock(args, conversationId, progress);
    }
    // también una respuesta fallida puede devolver historial o datos del personaje.
    progress.verifySourceSession?.();

    // y con el envio ya cerrado se apunta lo que se haya prometido. Sin esperar:
    // la respuesta de Lia no puede depender de que Codex arranque, y un fallo de
    // fondo no puede costar un turno
    void relationSync.afterTurn({
      conversationId,
      projectAlias: args.projectAlias,
      wroteReply: turn.userTurnKept,
      // una conversacion recien empezada tiene exactamente los dos turnos de
      // ahora: el suyo y el de ella
      firstTurn: turn.turns.length <= 2,
    });

    // y la memoria de una enganchada, si aun falta reescribirla con su ficha
    // (`D-108`): la de esta, si es una, y despues las demas que se quedaron a
    // medias —cortadas por un cierre, un reinicio o un fallo local—, que antes
    // solo se reintentaban con un envio EN ELLAS (octava ronda). Casi siempre
    // vuelve sin llamar a nadie
    if (memoryRelink !== null) {
      const relinker = memoryRelink;
      const linkedHere = turn.owner.source === 'link';
      void (async () => {
        try {
          if (linkedHere) await relinker.run({ conversationId, projectAlias: args.projectAlias });
          await relinker.sweep(
            args.projectAlias,
            await relinkCandidates(linkedHere ? conversationId : null),
          );
        } catch {
          // el motivo no se registra: podria traer dentro lo que no valido
          context.log('memoria reescrita con su ficha', { resultado: 'sin-pasada' });
        }
      })();
    }

    if (progress.sourceReceipt) {
      return { ...turn, sourceReceipt: progress.sourceReceipt };
    }
    return turn;
  });
}

/** se llama al cerrar: sin esto, un reinicio de la ventana duplicaria handlers */
export function unregisterIpcHandlers(): void {
  for (const channel of Object.values(IPC_INVOKE)) {
    ipcMain.removeHandler(channel);
  }
  cliAccounts?.dispose();
  cliAccounts = null;
}
