import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import {
  APP_TRASH_MAX_CHUNKS,
  type appTrashChunkSchema,
  appTrashReadResponseSchema,
  appTrashBeginResponseSchema,
  appTrashCommitResponseSchema,
  appTrashListResponseSchema,
} from '@luxy/shared';
import { openBlob, openText, sealBlob, sealText, wipe } from '@luxy/vault-crypto';
import type { PrivateTrashItem } from '../../shared/ipc.js';
import { withTrashSession, type TrashContext } from './trash-session.js';
import { VaultError } from './vault-service.js';

const prefix = '/api/vault/trash/';
const chunkSize = 4 * 1024 * 1024;
const maxChunks = APP_TRASH_MAX_CHUNKS;
const hash = (bytes: Uint8Array | string): string =>
  createHash('sha256').update(bytes).digest('hex');
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const labelSchema = z.object({
  title: z.string().min(1).max(512),
  kind: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
});
const sizesSchema = z
  .array(
    z
      .number()
      .int()
      .nonnegative()
      .max(maxChunks * chunkSize),
  )
  .min(1)
  .max(maxChunks);
const descriptorSchema = z.object({ version: z.literal(1), restoreProof: hex, sizes: sizesSchema });
const labelPurpose = 'app.trash.label';
const manifestPurpose = 'app.trash.manifest';
export type RestoreContent = (
  kind: string,
  manifest: unknown,
  blobs: Buffer[],
  checkLive: () => void,
) => Promise<void>;

function privateSource(
  kind: string,
  manifest: unknown,
): {
  kind: 'conversation' | 'media' | 'memory';
  sourceId: string;
  conversationId: string;
  throughSequence?: number;
} | null {
  if (kind === 'private-memory') {
    const { conversationId, throughSequence } = z
      .object({
        conversationId: z.string().uuid(),
        throughSequence: z.number().int().nonnegative(),
      })
      .parse(manifest);
    return { kind: 'memory', sourceId: conversationId, conversationId, throughSequence };
  }
  if (kind === 'private-conversation') {
    const { conversationId } = z.object({ conversationId: z.string().uuid() }).parse(manifest);
    return { kind: 'conversation', sourceId: conversationId, conversationId };
  }
  if (kind === 'private-attachment') {
    const { record } = z
      .object({
        record: z.object({ conversationId: z.string().uuid(), mediaId: z.string().uuid() }),
      })
      .parse(manifest);
    return { kind: 'media', sourceId: record.mediaId, conversationId: record.conversationId };
  }
  return null;
}

export class ContentTrash {
  constructor(private readonly context: TrashContext) {}

  private key(id: string): Uint8Array {
    return this.context.vault.subkeyFor('identity', JSON.stringify(['app-trash-v1', id]));
  }

  async save(
    kind: string,
    title: string,
    manifest: unknown,
    blobs: readonly Buffer[] = [],
    sourceBinding?: string,
    validateSource?: () => Promise<void>,
  ): Promise<string> {
    return (await this.saveWithReceipt(kind, title, manifest, blobs, sourceBinding, validateSource))
      .itemId;
  }

  async saveWithReceipt(
    kind: string,
    title: string,
    manifest: unknown,
    blobs: readonly Buffer[] = [],
    sourceBinding?: string,
    validateSource?: () => Promise<void>,
  ): Promise<{ itemId: string; expiresAt: string }> {
    const description = labelSchema.parse({ kind, title });
    return withTrashSession(this.context, async (session) => {
      const itemId = randomUUID();
      const source = privateSource(kind, manifest);
      const binding = source ? hash('vault:' + source.kind + ':' + source.sourceId) : sourceBinding;
      const restoreProof = randomBytes(32).toString('hex');
      const metadata = Buffer.from(JSON.stringify(manifest), 'utf8');
      const parts = [metadata, ...blobs];
      const sizes = sizesSchema.parse(parts.map((part) => part.length));
      if (sizes.reduce((n, size) => n + Math.ceil(size / chunkSize), 0) > maxChunks) {
        throw new VaultError('El contenido supera el tamaño admitido por la papelera.');
      }
      const directory = await mkdtemp(join(tmpdir(), 'luxy-trash-'));
      const key = this.key(itemId);
      try {
        const chunks: z.infer<typeof appTrashChunkSchema>[] = [];
        for (const part of parts) {
          for (let offset = 0; offset < part.length; offset += chunkSize) {
            session.check();
            const index = chunks.length;
            const bytes = await sealBlob(
              key,
              'app.trash.chunk.' + index,
              part.subarray(offset, offset + chunkSize),
            );
            // Sólo se preparan en disco los bytes que ya están cifrados.
            await writeFile(join(directory, String(index)), bytes, { flag: 'wx', mode: 0o600 });
            chunks.push({ size: bytes.length, sha256: hash(bytes) });
          }
        }
        const label = await sealText(key, labelPurpose, JSON.stringify(description));
        const descriptor = await sealText(
          key,
          manifestPurpose,
          JSON.stringify({ version: 1, restoreProof, sizes }),
        );
        const started = appTrashBeginResponseSchema.parse(
          await session.post(prefix + 'begin', {
            itemId,
            label,
            manifest: descriptor,
            chunks,
            restoreHash: hash(restoreProof),
            ...(binding ? { sourceBinding: binding } : {}),
          }),
        );
        if (started.itemId !== itemId) throw new VaultError('El servicio confirmó otra copia.');
        let receipt = started;
        if (started.status === 'staging') {
          for (let index = 0; index < chunks.length; index++) {
            await session.upload(
              prefix + 'chunks/' + itemId + '/' + index,
              await readFile(join(directory, String(index))),
            );
          }
          await validateSource?.();
          session.check();
          receipt = appTrashCommitResponseSchema.parse(
            await session.post(prefix + 'commit', { itemId }),
          );
        }
        if (receipt.itemId !== itemId || receipt.status !== 'ready')
          throw new VaultError('El servicio no ha confirmado la copia.');
        if (source) {
          z.object({ status: z.literal('hidden'), itemId: z.literal(itemId) }).parse(
            await session.post(prefix + 'hide-source', { itemId, ...source }),
          );
        }
        return { itemId, expiresAt: receipt.expiresAt };
      } finally {
        wipe(metadata);
        wipe(key);
        await rm(directory, { recursive: true, force: true });
      }
    });
  }

  async list(
    cursor: string | null,
  ): Promise<{ items: PrivateTrashItem[]; nextCursor: string | null }> {
    return withTrashSession(this.context, async (session) => {
      const page = appTrashListResponseSchema.parse(
        await session.post(prefix + 'list', { cursor, limit: 30 }),
      );
      const items: PrivateTrashItem[] = [];
      for (const row of page.items) {
        session.check();
        const key = this.key(row.itemId);
        try {
          const description = labelSchema.parse(
            JSON.parse(await openText(key, labelPurpose, row.label)),
          );
          items.push({
            ...description,
            id: row.itemId,
            archived: false,
            deletedAt: row.deletedAt,
            expiresAt: row.expiresAt,
          });
        } finally {
          wipe(key);
        }
      }
      return { items, nextCursor: page.nextCursor };
    });
  }

  async restore(itemId: string, apply: RestoreContent): Promise<void> {
    await withTrashSession(this.context, async (session) => {
      const row = appTrashReadResponseSchema.parse(await session.post(prefix + 'read', { itemId }));
      if (row.itemId !== itemId)
        throw new VaultError('El elemento devuelto pertenece a otra copia.');
      const checkLive = (): void => {
        session.check();
        if (Date.now() >= Date.parse(row.expiresAt))
          throw new VaultError('El plazo de recuperación ha terminado.');
      };
      checkLive();
      const key = this.key(itemId);
      const parts: Buffer[] = [];
      try {
        const { kind } = labelSchema.parse(
          JSON.parse(await openText(key, labelPurpose, row.label)),
        );
        const descriptor = descriptorSchema.parse(
          JSON.parse(await openText(key, manifestPurpose, row.manifest)),
        );
        const count = descriptor.sizes.reduce((n, size) => n + Math.ceil(size / chunkSize), 0);
        if (count !== row.chunks.length) throw new VaultError('Faltan fragmentos en la papelera.');
        let index = 0;
        for (const size of descriptor.sizes) {
          const part = Buffer.alloc(size);
          parts.push(part);
          for (let offset = 0; offset < size; offset += chunkSize) {
            checkLive();
            const info = row.chunks[index]!;
            const bytes = await session.download(
              prefix + 'chunks/' + itemId + '/' + index,
              info.size,
            );
            if (hash(bytes) !== info.sha256)
              throw new VaultError('Un fragmento del archivo está dañado.');
            const plain = await openBlob(key, 'app.trash.chunk.' + index, bytes);
            try {
              if (plain.length !== Math.min(chunkSize, size - offset))
                throw new VaultError('El archivo está incompleto.');
              part.set(plain, offset);
            } finally {
              wipe(plain);
            }
            index++;
          }
        }
        checkLive();
        await apply(kind, JSON.parse(parts[0]!.toString('utf8')), parts.slice(1), checkLive);
        checkLive();
        z.object({ status: z.literal('restored'), itemId: z.literal(itemId) }).parse(
          await session.post(prefix + 'restored', {
            itemId,
            restoreProof: descriptor.restoreProof,
          }),
        );
      } finally {
        wipe(key);
        for (const bytes of parts) wipe(bytes);
      }
    });
  }
}
