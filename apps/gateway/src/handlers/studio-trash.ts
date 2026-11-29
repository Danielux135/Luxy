import {
  STUDIO_TRASH_CIPHERTEXT_MAX,
  STUDIO_TRASH_SNAPSHOT_BYTES,
  studioTrashPrepareRequestSchema,
  studioTrashPrepareResponseSchema,
  studioTrashMoveRequestSchema,
  studioTrashMoveResponseSchema,
  studioTrashListRequestSchema,
  studioTrashListResponseSchema,
  studioTrashReadRequestSchema,
  studioTrashReadResponseSchema,
  studioTrashRestoreRequestSchema,
  studioTrashRestoreResponseSchema,
} from '@luxy/shared';
import { z } from 'zod';
import { AuthError } from '../auth.js';
import { authenticateVaultUser } from '../vault-auth.js';
import { SupabaseError } from '../supabase.js';
import { json, withMachineAuth, type ApiDeps } from './api.js';
import { withVaultAuth } from './vault.js';
import { readCappedJson } from './vault-sync-v2.js';

const errors = {
  forbidden: [403, 'Esta cuenta o este equipo no tiene acceso a esa conversación.'],
  unconfigured: [503, 'La papelera todavía no tiene un propietario configurado.'],
  missing: [404, 'La conversación no está disponible.'],
  outside_project: [409, 'Abre la conversación desde el historial de todos los proyectos.'],
  busy: [409, 'Espera a que terminen las respuestas en curso o detenlas.'],
  changed: [409, 'La conversación ha cambiado. Vuelve a intentarlo.'],
  expired: [410, 'Ha terminado el plazo de recuperación de siete días.'],
  conflict: [409, 'La conversación ha cambiado o el contenido no coincide con el original.'],
  too_large: [413, 'La conversación supera el tamaño admitido en la papelera.'],
  incomplete: [409, 'Todavía faltan archivos de la copia de recuperación.'],
} as const;
const statusSchema = z.object({ status: z.string() });
const smallBody = 4096;

export function trashReply(data: unknown, status = 200): Response {
  const response = json(data, status);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export async function validatedTrashRequest<T>(
  request: Request,
  maxBytes: number,
  schema: z.ZodType<T>,
  handler: (body: T) => Promise<Response>,
): Promise<Response> {
  const body = await readCappedJson(request, maxBytes);
  if (!body.ok) return body.response;
  const parsed = schema.safeParse(body.value);
  if (!parsed.success)
    return trashReply({ error: 'La petición de papelera no es válida.', code: 'invalid' }, 422);
  return handler(parsed.data);
}

export async function trashOperation<T>(
  deps: ApiDeps,
  procedure: string,
  args: Record<string, unknown>,
  success: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  try {
    const result = await deps.db.rpc<unknown>(procedure, args);
    const parsed = success.safeParse(result);
    if (parsed.success) return { ok: true, data: parsed.data };
    const status = statusSchema.safeParse(result);
    if (status.success && Object.hasOwn(errors, status.data.status)) {
      const code = status.data.status as keyof typeof errors;
      return { ok: false, response: trashReply({ code, error: errors[code][1] }, errors[code][0]) };
    }
  } catch (error) {
    if (error instanceof SupabaseError && error.code === 'PGRST202') {
      return {
        ok: false,
        response: trashReply(
          {
            code: 'needs_update',
            error: 'La base de datos de Luxy necesita la actualización de la papelera.',
          },
          503,
        ),
      };
    }
  }
  // Un error de Postgres puede contener datos de la instantánea. Solo se registra la operación.
  deps.logger.error('falló la operación de la papelera', { procedure });
  return {
    ok: false,
    response: trashReply(
      { code: 'upstream', error: 'No se pudo completar la operación de la papelera.' },
      502,
    ),
  };
}

async function operation<T>(
  deps: ApiDeps,
  action: string,
  args: Record<string, unknown>,
  success: z.ZodType<T>,
): Promise<Response> {
  const result = await trashOperation(deps, 'luxy_studio_trash_' + action, args, success);
  return result.ok ? trashReply(result.data) : result.response;
}

const reply = trashReply;
const validated = validatedTrashRequest;

export function withMachineAndVault(
  handler: (
    request: Request,
    deps: ApiDeps,
    machineId: string,
    ownerId: string,
    params: Record<string, string>,
  ) => Promise<Response>,
) {
  return withMachineAuth(async (request, deps, machine, params) => {
    const token = request.headers.get('X-Luxy-Vault-Session');
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return reply({ code: 'vault_session', error: 'Inicia sesión en tu cuenta de Privado.' }, 401);
    }
    let owner;
    try {
      const accountRequest = new Request(request.url, {
        headers: { Authorization: 'Bearer ' + token },
      });
      owner = await authenticateVaultUser(accountRequest, deps.db);
    } catch (error) {
      if (error instanceof AuthError)
        return reply({ code: 'vault_session', error: error.message }, error.status);
      return reply({ code: 'upstream', error: 'No se pudo comprobar la cuenta de Privado.' }, 502);
    }
    return handler(request, deps, machine.id, owner.id, params);
  });
}

export const handleStudioTrashPrepare = withMachineAndVault((request, deps, machine, owner) =>
  validated(request, smallBody, studioTrashPrepareRequestSchema, (body) =>
    operation(
      deps,
      'prepare',
      {
        p_owner_id: owner,
        p_machine_id: machine,
        p_conversation_id: body.conversationId,
        p_project_alias: body.projectAlias,
      },
      studioTrashPrepareResponseSchema,
    ),
  ),
);

export const handleStudioTrashMove = withMachineAndVault((request, deps, machine, owner) =>
  validated(
    request,
    STUDIO_TRASH_CIPHERTEXT_MAX + 32 * 1024,
    studioTrashMoveRequestSchema,
    (body) =>
      operation(
        deps,
        'move',
        {
          p_owner_id: owner,
          p_machine_id: machine,
          p_conversation_id: body.conversationId,
          p_project_alias: body.projectAlias,
          p_trash_id: body.trashId,
          p_digest: body.digest,
          p_envelope: body.envelope,
          p_label: body.label,
        },
        studioTrashMoveResponseSchema,
      ),
  ),
);

export const handleStudioTrashList = withVaultAuth((request, deps, owner) =>
  validated(request, smallBody, studioTrashListRequestSchema, (body) =>
    operation(
      deps,
      'list',
      { p_owner_id: owner.id, p_after_id: body.cursor ?? null, p_limit: body.limit ?? 20 },
      studioTrashListResponseSchema,
    ),
  ),
);

export const handleStudioTrashRead = withVaultAuth((request, deps, owner) =>
  validated(request, smallBody, studioTrashReadRequestSchema, (body) =>
    operation(
      deps,
      'read',
      { p_owner_id: owner.id, p_trash_id: body.trashId },
      studioTrashReadResponseSchema,
    ),
  ),
);

export const handleStudioTrashRestore = withVaultAuth((request, deps, owner) =>
  validated(
    request,
    2 * STUDIO_TRASH_SNAPSHOT_BYTES + smallBody,
    studioTrashRestoreRequestSchema,
    (body) =>
      operation(
        deps,
        'restore',
        { p_owner_id: owner.id, p_trash_id: body.trashId, p_snapshot: body.snapshot },
        studioTrashRestoreResponseSchema,
      ),
  ),
);

export async function closedPermanentDelete(): Promise<Response> {
  return reply(
    {
      code: 'needs_update',
      error: 'Actualiza Luxy Studio para mover conversaciones a la papelera de siete días.',
    },
    410,
  );
}

export async function purgeExpiredStudioTrash(deps: ApiDeps): Promise<void> {
  try {
    await deps.db.rpc('luxy_studio_trash_purge');
  } catch {
    deps.logger.error('no se pudo vaciar la papelera caducada');
  }
}
