// punto de entrada del worker: pasarela publica de Luxy
import { loadConfig, EnvError, type Env } from './env.js';
import { Logger, describeError } from './logger.js';
import { SupabaseClient, SupabaseError } from './supabase.js';
import { Repository } from './repository.js';
import { TelegramClient } from './telegram.js';
import { Router } from './router.js';
import { handleWebhook, type WebhookDeps } from './handlers/webhook.js';
import {
  handlePairStart,
  handlePairClaim,
  handlePairConfirm,
  handlePairState,
  handleListDevices,
  handleUpdateAccess,
  handleRevokeDevice,
} from './handlers/remote.js';
import { RemoteRepository } from './remote-repository.js';
import { handleSignalingSocket, handleSignalingTicket } from './handlers/remote-signaling.js';
export { RemoteSignalRoom } from './remote-signal-room.js';
export { RemoteEnrollmentMailbox } from './remote-enrollment-mailbox.js';
import { handleEnrollmentMailbox } from './handlers/remote-enrollment.js';
import { VaultObjectStore } from './object-store.js';
import {
  handleRegister,
  handleHeartbeat,
  handleClaim,
  handleJobControl,
  handleJobEvents,
  handleJobComplete,
  handleJobFail,
  handleJobCancelled,
  handleApprovalComplete,
  handleApprovalResolve,
  handleApprovalsPending,
  handleJobAttachment,
  json,
  errorResponse,
  type ApiDeps,
} from './handlers/api.js';
import {
  handleStudioJobCancel,
  handleStudioConversationUpdate,
  handleStudioJobAction,
  handleStudioJobCreate,
  handleStudioJobDetail,
  handleStudioJobFeedback,
  handleStudioJobs,
  handleStudioOptions,
} from './handlers/studio.js';
import {
  closedPermanentDelete, handleStudioTrashPrepare, handleStudioTrashMove, handleStudioTrashList,
  handleStudioTrashRead, handleStudioTrashRestore, purgeExpiredStudioTrash,
} from './handlers/studio-trash.js';
import {
  handleTrashBegin, handleTrashChunk, handleTrashCommit, handleTrashList, handleTrashRead,
  handleTrashRestored, purgeExpiredAppTrash, handleBackedDiscard, handleTrashHideSource,
  handleTrashVaultFeed, purgeExpiredVaultSources,
} from './handlers/app-trash.js';
import {
  handleVaultChangePassword,
  handleVaultLoginFinish,
  handleVaultLoginStart,
  handleVaultLogout,
  handleVaultMediaDownload,
  handleVaultMediaUpload,
  handleVaultRegister,
  handleVaultV1Closed,
} from './handlers/vault.js';
import {
  handleVaultV2Capabilities,
  handleVaultV2ConversationList,
  handleVaultV2Manifest,
  handleVaultV2MediaList,
  handleVaultV2MediaPush,
  handleVaultV2Purge,
  handleVaultV2RecordsFetch,
  handleVaultV2RecordsPush,
} from './handlers/vault-sync-v2.js';
import { VAULT_SYNC_V2_PATHS, redact } from '@luxy/shared';

type Deps = ApiDeps & WebhookDeps & { signalRooms?: DurableObjectNamespace; enrollmentMailboxes?: DurableObjectNamespace };

/** host del proyecto de Supabase, para saber contra cual se hablo de verdad */
function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'url invalida';
  }
}

// las rutas se declaran una sola vez y se reutilizan entre peticiones
const router = new Router<Deps>()
  .post('/telegram/webhook', (request, deps) => handleWebhook(request, deps))
  .post('/api/machines/register', (request, deps) => handleRegister(request, deps))
  .post('/api/machines/heartbeat', (request, deps, params) =>
    handleHeartbeat(request, deps, params),
  )
  .post('/api/jobs/claim', (request, deps, params) => handleClaim(request, deps, params))
  .get('/api/jobs/:jobId/control', (request, deps, params) =>
    handleJobControl(request, deps, params),
  )
  .post('/api/jobs/:jobId/events', (request, deps, params) =>
    handleJobEvents(request, deps, params),
  )
  .post('/api/jobs/:jobId/complete', (request, deps, params) =>
    handleJobComplete(request, deps, params),
  )
  .post('/api/jobs/:jobId/fail', (request, deps, params) => handleJobFail(request, deps, params))
  .post('/api/jobs/:jobId/cancelled', (request, deps, params) =>
    handleJobCancelled(request, deps, params),
  )
  .get('/api/jobs/:jobId/attachment', (request, deps, params) =>
    handleJobAttachment(request, deps, params),
  )
  .get('/api/studio/options', (request, deps, params) => handleStudioOptions(request, deps, params))
  .post('/api/studio/jobs', (request, deps, params) => handleStudioJobCreate(request, deps, params))
  .get('/api/studio/jobs', (request, deps, params) => handleStudioJobs(request, deps, params))
  .get('/api/studio/jobs/:jobId', (request, deps, params) =>
    handleStudioJobDetail(request, deps, params),
  )
  .post('/api/studio/jobs/:jobId/cancel', (request, deps, params) =>
    handleStudioJobCancel(request, deps, params),
  )
  .post('/api/studio/jobs/:jobId/feedback', (request, deps, params) =>
    handleStudioJobFeedback(request, deps, params),
  )
  .post('/api/studio/jobs/:jobId/conversation', (request, deps, params) =>
    handleStudioConversationUpdate(request, deps, params),
  )
  .post('/api/studio/conversations/delete', closedPermanentDelete)
  .post('/api/studio/trash/prepare', handleStudioTrashPrepare)
  .post('/api/studio/trash/move', handleStudioTrashMove)
  .post('/api/vault/studio-trash/list', handleStudioTrashList)
  .post('/api/vault/studio-trash/read', handleStudioTrashRead)
  .post('/api/vault/studio-trash/restore', handleStudioTrashRestore)
  .post('/api/vault/trash/begin', handleTrashBegin)
  .put('/api/vault/trash/chunks/:itemId/:index', handleTrashChunk)
  .get('/api/vault/trash/chunks/:itemId/:index', handleTrashChunk)
  .post('/api/vault/trash/commit', handleTrashCommit)
  .post('/api/vault/trash/list', handleTrashList)
  .post('/api/vault/trash/read', handleTrashRead)
  .post('/api/vault/trash/restored', handleTrashRestored)
  .post('/api/vault/trash/hide-source', handleTrashHideSource)
  .post('/api/vault/trash/vault-feed', handleTrashVaultFeed)
  .post('/api/studio/jobs/:jobId/discard-backed', handleBackedDiscard)
  // cuentas de boveda: registro y login no exigen sesion previa
  .post('/api/vault/register', (request, deps) => handleVaultRegister(request, deps))
  .post('/api/vault/login/start', (request, deps) => handleVaultLoginStart(request, deps))
  .post('/api/vault/login/finish', (request, deps) => handleVaultLoginFinish(request, deps))
  .post('/api/vault/logout', (request, deps, params) => handleVaultLogout(request, deps, params))
  .post('/api/vault/password', (request, deps, params) =>
    handleVaultChangePassword(request, deps, params),
  )
  // sincronizacion v1: cerrada con 426 ANTES de autenticar (D-110). Ningun
  // Studio viejo puede escribir ni resucitar lo borrado con aquellas reglas
  .post('/api/vault/records', () => handleVaultV1Closed())
  .get('/api/vault/conversations', () => handleVaultV1Closed())
  .get('/api/vault/conversations/:conversationId', () => handleVaultV1Closed())
  .get('/api/vault/media', () => handleVaultV1Closed())
  .post('/api/vault/media', () => handleVaultV1Closed())
  .post('/api/vault/conversations/:conversationId/delete', () => handleVaultV1Closed())
  // sincronizacion v2: autorizada por sesion de usuario. Los ids van en el
  // cuerpo, nunca en la URL, para que no queden en registros de acceso
  .get(VAULT_SYNC_V2_PATHS.capabilities, (request, deps, params) =>
    handleVaultV2Capabilities(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.conversationsList, (request, deps, params) =>
    handleVaultV2ConversationList(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.manifest, (request, deps, params) =>
    handleVaultV2Manifest(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.recordsFetch, (request, deps, params) =>
    handleVaultV2RecordsFetch(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.recordsPush, (request, deps, params) =>
    handleVaultV2RecordsPush(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.mediaList, (request, deps, params) =>
    handleVaultV2MediaList(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.mediaPush, (request, deps, params) =>
    handleVaultV2MediaPush(request, deps, params),
  )
  .post(VAULT_SYNC_V2_PATHS.purge, (request, deps, params) =>
    handleVaultV2Purge(request, deps, params),
  )
  // los bytes de los medios: siguen igual. La descarga autoriza el original
  // y la miniatura
  .put('/api/vault/media/objects/:objectKey', (request, deps, params) =>
    handleVaultMediaUpload(request, deps, params),
  )
  .get('/api/vault/media/objects/:objectKey', (request, deps, params) =>
    handleVaultMediaDownload(request, deps, params),
  )
  .post('/api/studio/jobs/:jobId/action', (request, deps, params) =>
    handleStudioJobAction(request, deps, params),
  )
  // -------------------------------------------------------------------------
  // control remoto
  //
  // pair/start y pair/claim NO llevan autenticacion de dispositivo: son los
  // pasos en los que todavia no hay emparejamiento. Su proteccion es el codigo,
  // que caduca en tres minutos, es de un solo uso y hay que firmar para
  // reclamarlo.
  // -------------------------------------------------------------------------
  .post('/api/remote/pair/start', (request, deps) => handlePairStart(request, deps))
  .post('/api/remote/admin/requests', (request, deps) => handleEnrollmentMailbox(request, deps))
  .post('/api/remote/enrollment/mailbox', (request, deps) => handleEnrollmentMailbox(request, deps))
  .post('/api/remote/signaling/ticket', (request, deps) =>
    handleSignalingTicket(request, deps),
  )
  .get('/api/remote/signaling/socket/:room', (request, deps, params) =>
    handleSignalingSocket(request, deps, params.room ?? ''),
  )
  .post('/api/remote/pair/claim', (request, deps) => handlePairClaim(request, deps))
  .post('/api/remote/pair/confirm', (request, deps) => handlePairConfirm(request, deps))
  .get('/api/remote/pair/:code/state', (request, deps, params) =>
    handlePairState(request, deps, params),
  )
  .get('/api/remote/devices', (request, deps, params) => handleListDevices(request, deps, params))
  .post('/api/remote/devices/:deviceId/access', (request, deps, params) =>
    handleUpdateAccess(request, deps, params),
  )
  .post('/api/remote/devices/:deviceId/revoke', (request, deps, params) =>
    handleRevokeDevice(request, deps, params),
  )
  .get('/api/approvals/pending', (request, deps) => handleApprovalsPending(request, deps, {}))
  .post('/api/approvals/:approvalId/resolve', (request, deps, params) =>
    handleApprovalResolve(request, deps, params),
  )
  .post('/api/approvals/:approvalId/complete', (request, deps, params) =>
    handleApprovalComplete(request, deps, params),
  );

/** construye las dependencias de una peticion */
function buildDeps(env: Env, requestId: string): Deps {
  const config = loadConfig(env);
  const logger = new Logger(config.LOG_LEVEL, { requestId });
  const db = new SupabaseClient(config);
  return {
    config,
    db,
    repo: new Repository(db),
    remote: new RemoteRepository(db),
    signalRooms: env.REMOTE_SIGNAL_ROOMS,
    enrollmentMailboxes: env.REMOTE_ENROLLMENT_MAILBOXES,
    objects: new VaultObjectStore(config),
    telegram: new TelegramClient(config.TELEGRAM_BOT_TOKEN),
    logger,
  };
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // /health no necesita configuracion completa: sirve para comprobar el despliegue
    if (url.pathname === '/health' && request.method === 'GET') {
      const configured = Boolean(env.SUPABASE_URL && env.TELEGRAM_BOT_TOKEN);
      return json({
        service: 'luxy-gateway',
        status: 'ok',
        configured,
        remote: {
          signaling: Boolean(env.REMOTE_SIGNAL_ROOMS),
          enrollment: Boolean(env.REMOTE_ENROLLMENT_MAILBOXES),
          rememberedAccess: Boolean(env.REMOTE_SIGNAL_ROOMS),
        },
        time: new Date().toISOString(),
      });
    }

    const requestId = crypto.randomUUID();
    let deps: Deps;
    try {
      deps = buildDeps(env, requestId);
    } catch (error) {
      if (error instanceof EnvError) {
        // el mensaje explica que secreto falta, sin revelar ningun valor
        console.log(JSON.stringify({ level: 'error', msg: error.message, requestId }));
        return errorResponse(error.message, 500);
      }
      return errorResponse('error interno de configuracion', 500);
    }

    try {
      const response = await router.handle(request, deps);
      if (response) return response;
      return errorResponse('ruta no encontrada', 404);
    } catch (error) {
      if (error instanceof SupabaseError && error.code === 'PT410') {
        return errorResponse('Esta conversación se ha eliminado. Abre una conversación nueva.', 410);
      }
      const described = describeError(error);
      // el detalle de Supabase dice QUE columna o filtro sobra; sin el, un 400
      // solo decia «supabase respondio 400» y habia que adivinar. Va al log del
      // Worker, redactado, y NUNCA al cliente.
      const detalle =
        error instanceof SupabaseError
          ? {
              supabaseStatus: error.status,
              supabaseDetails: redact(error.details).slice(0, 500),
              // CONTRA QUE proyecto se hablo. Es el host, no la clave: sin esto
              // no habia forma de distinguir «la columna no existe» de «no es
              // la base que yo creia».
              supabaseHost: safeHost(deps.config.SUPABASE_URL),
            }
          : {};
      deps.logger.error('error no controlado', { ...described, ...detalle });
      // nunca se devuelve la traza al cliente
      return errorResponse('error interno', 500);
    }
  },

  /**
   * cron: barrido de leases caducados.
   * los trabajos que ya habian empezado se marcan como interrumpidos y NO se
   * reasignan solos, porque la maquina pudo dejar cambios sin guardar.
   */
  async scheduled(_event: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    let deps: Deps;
    try {
      deps = buildDeps(env, crypto.randomUUID());
    } catch (error) {
      console.log(JSON.stringify({ level: 'error', msg: 'cron sin configuracion valida' }));
      void error;
      return;
    }

    const purge = Promise.all([purgeExpiredStudioTrash(deps), purgeExpiredAppTrash(deps), purgeExpiredVaultSources(deps)]);
    try {
      const result = await deps.repo.expireLeases();
      if (result.requeued > 0 || result.interrupted > 0) {
        deps.logger.info('barrido de leases', result);
      }
    } catch (error) {
      deps.logger.error('fallo el barrido de leases', describeError(error));
    }
    await purge;
  },
};
