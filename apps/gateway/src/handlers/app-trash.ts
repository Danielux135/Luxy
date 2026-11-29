import {
  APP_TRASH_MAX_CHUNKS,
  APP_TRASH_MANIFEST_MAX,
  appTrashBeginRequestSchema,
  appTrashBeginResponseSchema,
  appTrashItemRequestSchema,
  appTrashCommitResponseSchema,
  appTrashListRequestSchema,
  appTrashListResponseSchema,
  appTrashReadResponseSchema,
  appTrashRestoredRequestSchema,
  appTrashRestoredResponseSchema,
  appTrashChunkSchema,
  appTrashHideSourceRequestSchema,
  appTrashHideSourceResponseSchema,
  appTrashVaultFeedRequestSchema,
  appTrashVaultFeedResponseSchema,
} from '@luxy/shared';
import { z } from 'zod';
import type { ApiDeps } from './api.js';
import { TrashObjectStore } from '../trash-object-store.js';
import { withVaultAuth } from './vault.js';
import { readCappedBytes } from './vault-sync-v2.js';
import {
  trashOperation,
  trashReply,
  validatedTrashRequest,
  withMachineAndVault,
} from './studio-trash.js';

const smallBody = 4096;
const chunkReply = appTrashChunkSchema.extend({ status: z.literal('ok'), key: z.string() });
const chunkPath = z.object({
  itemId: z.string().uuid(),
  index: z
    .string()
    .regex(/^(0|[1-9][0-9]{0,4})$/)
    .transform(Number)
    .pipe(z.number().max(APP_TRASH_MAX_CHUNKS - 1)),
});

function vaultTrashEndpoint<I, O>(
  action: string,
  input: z.ZodType<I>,
  output: z.ZodType<O>,
  args: (body: I) => Record<string, unknown>,
  maxBytes = smallBody,
) {
  return withVaultAuth((request, deps, owner) =>
    validatedTrashRequest(request, maxBytes, input, async (body) => {
      const result = await trashOperation(
        deps,
        'luxy_trash_' + action,
        { p_owner_id: owner.id, ...args(body) },
        output,
      );
      return result.ok ? trashReply(result.data) : result.response;
    }),
  );
}

export const handleTrashBegin = vaultTrashEndpoint(
  'begin',
  appTrashBeginRequestSchema,
  appTrashBeginResponseSchema,
  (b) => ({
    p_item_id: b.itemId,
    p_label: b.label,
    p_manifest: b.manifest,
    p_chunks: b.chunks,
    p_restore_hash: b.restoreHash,
    p_source_binding: b.sourceBinding ?? null,
  }),
  APP_TRASH_MANIFEST_MAX + APP_TRASH_MAX_CHUNKS * 105 + 32 * 1024,
);
export const handleTrashCommit = vaultTrashEndpoint(
  'commit',
  appTrashItemRequestSchema,
  appTrashCommitResponseSchema,
  (b) => ({ p_item_id: b.itemId }),
);
export const handleTrashList = vaultTrashEndpoint(
  'list',
  appTrashListRequestSchema,
  appTrashListResponseSchema,
  (b) => ({ p_after_id: b.cursor ?? null, p_limit: b.limit ?? 20 }),
);
export const handleTrashRead = vaultTrashEndpoint(
  'read',
  appTrashItemRequestSchema,
  appTrashReadResponseSchema,
  (b) => ({ p_item_id: b.itemId }),
);
export const handleTrashRestored = vaultTrashEndpoint(
  'restored',
  appTrashRestoredRequestSchema,
  appTrashRestoredResponseSchema,
  (b) => ({
    p_item_id: b.itemId,
    p_restore_proof: b.restoreProof,
  }),
);

export const handleTrashHideSource = vaultTrashEndpoint(
  'hide_vault_source',
  appTrashHideSourceRequestSchema,
  appTrashHideSourceResponseSchema,
  (b) => ({
    p_item_id: b.itemId,
    p_kind: b.kind,
    p_source_id: b.sourceId,
    p_conversation_id: b.conversationId,
    ...(b.kind === 'memory' ? { p_through_sequence: b.throughSequence } : {}),
  }),
);
export const handleTrashVaultFeed = vaultTrashEndpoint(
  'vault_feed',
  appTrashVaultFeedRequestSchema,
  appTrashVaultFeedResponseSchema,
  (b) => ({
    p_after: b.after ?? 0,
    p_limit: b.limit ?? 100,
    ...(b.includeMemory ? {p_include_memory:true} : {}),
  }),
);
const backedDiscardRequest = appTrashItemRequestSchema.extend({ confirmed: z.literal(true) });
export const handleBackedDiscard = withMachineAndVault(
  (request, deps, machineId, ownerId, params) =>
    validatedTrashRequest(request, smallBody, backedDiscardRequest, async ({ itemId }) => {
      const parsedId = z.string().uuid().safeParse(params.jobId);
      if (!parsedId.success)
        return trashReply({ code: 'invalid', error: 'Identificador de trabajo no válido.' }, 422);
      const job = await deps.repo.getJobById(parsedId.data);
      if (!job || job.claimedBy !== machineId)
        return trashReply({ code: 'missing', error: 'El trabajo no está en este equipo.' }, 404);
      const binding = trashHex(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode('worktree:' + job.id)),
      );
      const receipt = await trashOperation(
        deps,
        'luxy_trash_has_source',
        {
          p_owner_id: ownerId,
          p_item_id: itemId,
          p_source_binding: binding,
        },
        z.object({ status: z.literal('ok') }),
      );
      if (!receipt.ok) return receipt.response;
      const decision = z
        .object({ action: z.string(), state: z.string(), itemId: z.string().optional() })
        .safeParse(job.metadata.studioDecision);
      if (
        decision.success &&
        decision.data.action === 'discard' &&
        decision.data.state === 'discarded' &&
        decision.data.itemId === itemId
      )
        return trashReply({ status: 'discarded', jobId: job.id });
      if (
        !['completed', 'waiting_for_approval'].includes(job.status) ||
        typeof job.metadata.worktreePath !== 'string' ||
        (decision.success &&
          decision.data.action !== 'discard' &&
          ['pending', 'applied'].includes(decision.data.state))
      )
        return trashReply(
          { code: 'conflict', error: 'Hay otra decisión en curso para este trabajo.' },
          409,
        );
      const completedAt = new Date().toISOString();
      await deps.repo.mergeJobMetadata(job.id, {
        studioDecision: {
          action: 'discard',
          state: 'discarded',
          itemId,
          requestedAt: completedAt,
          completedAt,
          message: null,
        },
      });
      if (job.status === 'waiting_for_approval')
        await deps.repo.updateJob(job.id, { status: 'completed' });
      return trashReply({ status: 'discarded', jobId: job.id });
    }),
);

function trashHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, '0')).join('');
}

export const handleTrashChunk = withVaultAuth(async (request, deps, owner, params) => {
  const path = chunkPath.safeParse(params);
  if (!path.success)
    return trashReply(
      { code: 'invalid', error: 'El identificador del fragmento no es válido.' },
      422,
    );
  const write = request.method === 'PUT';
  const { itemId, index } = path.data;
  const result = await trashOperation(
    deps,
    'luxy_trash_chunk',
    {
      p_owner_id: owner.id,
      p_item_id: itemId,
      p_index: index,
      p_write: write,
    },
    chunkReply,
  );
  if (!result.ok) return result.response;
  const { key, size, sha256 } = result.data;
  if (key !== owner.id + '/' + itemId + '/' + index + '-' + sha256)
    return trashReply({ code: 'upstream', error: 'Referencia de archivo no válida.' }, 502);
  const store = new TrashObjectStore(deps.config);
  try {
    if (write) {
      const bytes = await readCappedBytes(request, size);
      if (!bytes.ok) return bytes.response;
      if (
        bytes.value.byteLength !== size ||
        trashHex(await crypto.subtle.digest('SHA-256', bytes.value)) !== sha256
      )
        return trashReply(
          { code: 'conflict', error: 'El fragmento recibido no coincide con la copia.' },
          409,
        );
      await store.put(key, bytes.value.buffer);
      return trashReply({ status: 'ok' });
    }
    const upstream = await store.get(key);
    const length = upstream.headers.get('Content-Length');
    if (length !== null && Number(length) !== size) {
      await upstream.body?.cancel();
      throw new Error('Longitud distinta de la registrada');
    }
    return new Response(upstream.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(size),
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return trashReply(
      {
        code: 'upstream',
        error: 'El almacén de la papelera no ha podido completar la transferencia.',
      },
      502,
    );
  }
});

export async function purgeExpiredAppTrash(deps: ApiDeps): Promise<void> {
  const store = new TrashObjectStore(deps.config);
  try {
    const garbage = z
      .array(z.object({ key: z.string() }))
      .max(20)
      .parse(await deps.db.rpc('luxy_trash_garbage', { p_limit: 20 }));
    const deleted = await Promise.allSettled(garbage.map(({ key }) => store.remove(key)));
    if (deleted.some((result) => result.status === 'rejected'))
      deps.logger.error('Hay fragmentos de papelera pendientes de limpieza');
    await deps.db.rpc('luxy_trash_reap');
  } catch {
    deps.logger.error('No se pudo limpiar la papelera de archivos');
  }
}

export async function purgeExpiredVaultSources(deps: ApiDeps): Promise<void> {
  try {
    const garbage = z
      .array(
        z.object({ ownerId: z.string().uuid(), objectKey: z.string().regex(/^[0-9a-f]{32}$/) }),
      )
      .max(12)
      .parse(await deps.db.rpc('luxy_trash_vault_garbage', { p_limit: 12 }));
    const removed = await Promise.allSettled(
      garbage.map(({ ownerId, objectKey }) => deps.objects.delete(ownerId, objectKey)),
    );
    if (removed.some((result) => result.status === 'rejected'))
      deps.logger.error('Hay medios caducados pendientes de limpieza');
    await deps.db.rpc('luxy_trash_vault_reap');
  } catch {
    deps.logger.error('No se pudo limpiar el contenido de Privado caducado');
  }
}
