import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  studioTrashListResponseSchema,
  studioTrashMoveResponseSchema,
  studioTrashPrepareResponseSchema,
  studioTrashReadResponseSchema,
  studioTrashRestoreResponseSchema,
  type StudioConversationDeleteRequest,
} from '@luxy/shared';
import { open, openText, seal, sealText, wipe } from '@luxy/vault-crypto';
import type { PrivateTrashItem } from '../../shared/ipc.js';
import { withTrashSession, type TrashContext } from './trash-session.js';
import { ContentTrash } from './content-trash.js';
import {
  studioArtifactEntries,
  readStudioArtifacts,
  removeStudioArtifacts,
  recoverStudioArtifacts,
} from './studio-artifacts-trash.js';
import { VaultError } from './vault-service.js';

const labelSchema = z.object({
  title: z.string().min(1).max(300),
  archived: z.boolean(),
  artifactId: z.string().uuid().optional(),
  artifactExpiresAt: z.string().datetime({ offset: true }).optional(),
});
const jobLabelSchema = z.object({
  created_at: z.string(),
  metadata: z.object({
    conversationId: z.string(),
    conversationTitle: z.string().min(1).max(300),
    conversationArchivedAt: z.string().nullable().optional(),
    conversationLibraryUpdatedAt: z.string().nullable().optional(),
  }),
});
const snapshotIndex = z.object({
  version: z.literal(1),
  conversationId: z.string().uuid(),
  jobs: z.array(jobLabelSchema).nonempty(),
});
const SNAPSHOT_PURPOSE = 'studio.trash.snapshot';
const LABEL_PURPOSE = 'studio.trash.label';

function describeSnapshot(snapshot: string, conversationId: string): z.infer<typeof labelSchema> {
  const index = snapshotIndex.parse(JSON.parse(snapshot));
  if (
    index.conversationId !== conversationId ||
    index.jobs.some(
      (job) => job.metadata.conversationId.toLowerCase() !== conversationId.toLowerCase(),
    )
  ) {
    throw new VaultError('El historial recibido corresponde a otra conversación.');
  }
  const updated = (job: z.infer<typeof jobLabelSchema>): number =>
    Date.parse(job.metadata.conversationLibraryUpdatedAt ?? job.created_at);
  const latest = index.jobs.reduce((previous, job) =>
    updated(job) > updated(previous) ? job : previous,
  );
  return {
    title: latest.metadata.conversationTitle,
    archived: Boolean(latest.metadata.conversationArchivedAt),
  };
}

/** transporte y claves viven en main, incluso cuando el historial se prepara para recuperarlo */
export class StudioTrash {
  constructor(
    private readonly context: TrashContext,
    private readonly artifacts?: string,
  ) {}

  private key(trashId: string, conversationId: string): Uint8Array {
    return this.context.vault.subkeyFor(
      'identity',
      JSON.stringify(['studio-trash-v1', trashId, conversationId]),
    );
  }

  async move({
    conversationId,
    projectAlias,
    confirmed,
  }: StudioConversationDeleteRequest): Promise<{ deleted: true }> {
    if (confirmed !== true)
      throw new VaultError('Confirma que quieres mover esta conversación a Privado.');
    return withTrashSession(this.context, async ({ post, check }) => {
      const target = { conversationId, projectAlias };
      const result = studioTrashPrepareResponseSchema.parse(
        await post('/api/studio/trash/prepare', target),
      );
      if (result.status === 'moved') {
        if (result.conversationId !== conversationId)
          throw new VaultError('El servicio confirmó otro hilo.');
        return { deleted: true };
      }
      const description = describeSnapshot(result.snapshot, conversationId);
      const bytes = new TextEncoder().encode(result.snapshot);
      const trashId = randomUUID();
      const key = this.key(trashId, conversationId);
      try {
        if (createHash('sha256').update(bytes).digest('hex') !== result.digest) {
          throw new VaultError('El historial recibido está incompleto. Vuelve a intentarlo.');
        }
        const entries = studioArtifactEntries(result.snapshot);
        if (entries.length) {
          if (!this.artifacts)
            throw new VaultError('No se encuentra la carpeta de documentos de Studio.');
          const blobs = await readStudioArtifacts(this.artifacts, entries);
          const documents = await new ContentTrash(this.context).saveWithReceipt(
            'studio-artifacts',
            description.title,
            entries,
            blobs,
          );
          description.artifactId = documents.itemId;
          description.artifactExpiresAt = documents.expiresAt;
        }
        const envelope = await seal(key, SNAPSHOT_PURPOSE, bytes);
        const label = await sealText(key, LABEL_PURPOSE, JSON.stringify(description));
        check();
        const moved = studioTrashMoveResponseSchema.parse(
          await post('/api/studio/trash/move', {
            ...target,
            confirmed,
            trashId,
            digest: result.digest,
            envelope,
            label,
          }),
        );
        if (moved.trashId !== trashId || moved.conversationId !== conversationId) {
          throw new VaultError('El servicio no confirmó este movimiento a la papelera.');
        }
        if (entries.length && this.artifacts) await removeStudioArtifacts(this.artifacts, entries);
        return { deleted: true };
      } finally {
        wipe(key);
        wipe(bytes);
      }
    });
  }

  async list(
    cursor: string | null,
  ): Promise<{ items: PrivateTrashItem[]; nextCursor: string | null }> {
    return withTrashSession(this.context, async ({ post, check }) => {
      const page = studioTrashListResponseSchema.parse(
        await post('/api/vault/studio-trash/list', { cursor, limit: 30 }),
      );
      const items: PrivateTrashItem[] = [];
      for (const row of page.items) {
        check();
        const key = this.key(row.trashId, row.conversationId);
        try {
          const label = labelSchema.parse(
            JSON.parse(await openText(key, LABEL_PURPOSE, row.label)),
          );
          items.push({
            title: label.title,
            archived: label.archived,
            id: row.trashId,
            deletedAt: row.deletedAt,
            expiresAt:
              label.artifactExpiresAt &&
              Date.parse(label.artifactExpiresAt) < Date.parse(row.expiresAt)
                ? label.artifactExpiresAt
                : row.expiresAt,
          });
        } finally {
          wipe(key);
        }
      }
      return { items, nextCursor: page.nextCursor };
    });
  }

  async restore(trashId: string): Promise<{ restored: true }> {
    return withTrashSession(this.context, async ({ post, check }) => {
      const row = studioTrashReadResponseSchema.parse(
        await post('/api/vault/studio-trash/read', { trashId }),
      );
      if (row.trashId !== trashId)
        throw new VaultError('La respuesta corresponde a otra conversación.');
      const key = this.key(trashId, row.conversationId);
      let bytes: Uint8Array | undefined;
      try {
        bytes = await open(key, SNAPSHOT_PURPOSE, row.envelope);
        const snapshot = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        describeSnapshot(snapshot, row.conversationId);
        check();
        const commit = async (): Promise<void> => {
          const result = studioTrashRestoreResponseSchema.parse(
            await post('/api/vault/studio-trash/restore', { trashId, snapshot }),
          );
          if (result.conversationId !== row.conversationId)
            throw new VaultError('El servicio confirmó otro hilo.');
        };
        const label = labelSchema.parse(JSON.parse(await openText(key, LABEL_PURPOSE, row.label)));
        if (label.artifactId) {
          const root = this.artifacts;
          if (!root) throw new VaultError('No se encuentra la carpeta de documentos.');
          await new ContentTrash(this.context).restore(
            label.artifactId,
            async (kind, manifest, blobs) => {
              if (kind !== 'studio-artifacts')
                throw new VaultError('La copia no corresponde a estos documentos.');
              await recoverStudioArtifacts(root, studioArtifactEntries(snapshot), manifest, blobs);
              await commit();
            },
          );
        } else await commit();
        return { restored: true };
      } finally {
        wipe(key);
        if (bytes) wipe(bytes);
      }
    });
  }
}
