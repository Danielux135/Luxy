import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { z } from 'zod';
import {
  memoryRelinkEntrySchema,
  privateMediaSchema,
  privateRecordSchema,
  recapEntrySchema,
  relationCursorSchema,
  relationNoteSchema,
} from '@luxy/shared';
import type { HandlerContext } from '../ipc/handlers.js';
import { vaultCharacterSchema } from './character-store.js';
import { catalogedEpisodeSchema } from './catalog-store.js';
import { openMedia, openMediaMetadata, openTurn } from './private-store.js';
import { saveVaultBytes } from './export-attachment.js';
import { conversationStateSchema } from './sync-state-store.js';
import { VaultError } from './vault-service.js';

const uuid = z.string().uuid();
const index = z.number().int().nonnegative();
const attachment = z.object({
  record: privateMediaSchema.passthrough(),
  data: index,
  thumbnail: index.nullable(),
});
const memory = z.object({
  conversationId: uuid,
  records: z.array(privateRecordSchema),
  relink: memoryRelinkEntrySchema.nullable(),
  recap: recapEntrySchema.nullable(),
});
const conversation = z.object({
  conversationId: uuid,
  turns: index,
  attempts: index.nullable(),
  media: z.array(attachment),
  owners: z.array(z.unknown()),
  relink: memoryRelinkEntrySchema.nullable(),
  recap: recapEntrySchema.nullable(),
  episodes: z.array(catalogedEpisodeSchema),
  notes: z.array(relationNoteSchema),
  cursors: z.array(relationCursorSchema),
  sync: z.object({ deviceId: uuid, state: conversationStateSchema }).nullable().default(null),
});
const character = z.object({ character: vaultCharacterSchema, avatar: index.nullable() });
export type PrivateContentKind =
  | 'private-conversation'
  | 'private-character'
  | 'private-attachment'
  | 'private-memory'
  | 'private-recap';

export function trashConversationId(kind: string, manifest: unknown): string | null {
  if (kind === 'private-character') return null;
  if (kind === 'private-attachment') return attachment.parse(manifest).record.conversationId;
  return z.object({ conversationId: uuid }).parse(manifest).conversationId;
}

export async function savePrivateContent(
  ctx: HandlerContext,
  kind: PrivateContentKind,
  id: string,
  mediaId: string | undefined,
  save: (
    title: string,
    manifest: unknown,
    blobs: Buffer[],
    validate: () => Promise<void>,
  ) => Promise<unknown>,
): Promise<void> {
  const session = ctx.accounts.personalTrashToken();
  const check = (): void => {
    if (session !== ctx.accounts.personalTrashToken())
      throw new VaultError('La sesión de Privado ha cambiado.');
  };
  const saved = await capturePrivateContent(ctx, kind, id, mediaId);
  check();
  await save(saved.title, saved.manifest, saved.blobs, async () => {
    check();
    const current = await capturePrivateContent(ctx, kind, id, mediaId);
    check();
    if (!equal(current, saved)) throw conflict();
  });
  check();
}

function conflict(): VaultError {
  return new VaultError(
    'El contenido original ha cambiado.',
    'La copia sigue en la papelera. Revisa su destino antes de reintentar.',
  );
}
function requireParent(ctx: HandlerContext, id: string): void {
  if (!existsSync(ctx.privateConversations.trashFile(id)) || ctx.syncLedger?.deleted.has(id) || ctx.syncLedger?.trashHolds?.hidesConversation(id)) {
    throw new VaultError('Recupera primero la conversación a la que pertenece este contenido.');
  }
}
function appendMissing<T>(current: T[], saved: T[], id: (row: T) => string): T[] {
  const next = [...current];
  for (const row of saved) {
    const existing = next.find((item) => id(item) === id(row));
    if (existing !== undefined && !equal(existing, row)) throw conflict();
    if (existing === undefined) next.push(row);
  }
  return next;
}
function restoreFile(file: string, bytes: Buffer): void {
  if (existsSync(file)) {
    if (!bytes.equals(readFileSync(file))) throw conflict();
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.restore.tmp', bytes, { flush: true });
  renameSync(file + '.restore.tmp', file);
}

export async function capturePrivateContent(
  ctx: HandlerContext,
  kind: PrivateContentKind,
  id: string,
  mediaId?: string,
): Promise<{ title: string; manifest: unknown; blobs: Buffer[] }> {
  const vault = ctx.vault;
  const blobs: Buffer[] = [];
  const add = (bytes: Uint8Array): number => blobs.push(Buffer.from(bytes)) - 1;
  if (kind === 'private-character') {
    const item = (await ctx.characters.list(vault)).find((entry) => entry.characterId === id);
    if (!item) throw new VaultError('El personaje ya no está en esta bóveda.');
    const avatar = item.avatarObjectKey
      ? add(await ctx.characters.snapshotAvatar(item.avatarObjectKey))
      : null;
    return { title: item.label || 'Personaje', manifest: { character: item, avatar }, blobs };
  }
  const records = ctx.privateConversations.visibleRecords(id);
  const last = records.at(-1);
  if (!last) throw new VaultError('No se encuentra la conversación en este equipo.');
  const title = (await openTurn(vault, last)).turn.title || 'Conversación privada';
  const captureMedia = async (record: z.infer<typeof privateMediaSchema>) => ({
    record,
    data: add(await ctx.privateMedia.rawBlob(record.objectKey)),
    thumbnail: record.thumbnailObjectKey
      ? add(await ctx.privateMedia.rawBlob(record.thumbnailObjectKey))
      : null,
  });
  if (kind === 'private-attachment') {
    const record = ctx.privateMedia.trashRecords(id).find((item) => item.mediaId === mediaId);
    if (!record) throw new VaultError('El archivo ya no está en la galería.');
    const meta = await openMediaMetadata(vault, record);
    return {
      title: meta.displayName || 'Archivo de ' + title,
      manifest: await captureMedia(record),
      blobs,
    };
  }
  const recapState = await ctx.recaps.read(vault);
  if (
    recapState.unreadable.entries.some(
      (row) => (row as { conversationId?: string } | null)?.conversationId === id,
    )
  ) {
    throw new VaultError('La ficha contiene datos que esta versión no puede recuperar.');
  }
  const recap = recapState.entries.find((entry) => entry.conversationId === id) ?? null;
  if (kind === 'private-recap') {
    if (!recap) throw new VaultError('La ficha ya no existe.');
    return { title, manifest: recap, blobs };
  }
  const linked = (await ctx.memoryRelinks?.trashRow(vault, id)) ?? null;
  const relink = linked?.basedOn && ctx.syncLedger?.trashHolds?.hidesMemory(id, linked.basedOn.sequence) ? null : linked;
  if (kind === 'private-memory') {
    return {
      title,
      manifest: {
        conversationId: id,
        throughSequence: records.reduce((highest, row) => Math.max(highest, row.sequence), -1),
        records: records.filter((row) => row.sealedMemory),
        recap,
        relink,
      },
      blobs,
    };
  }
  const relations = await ctx.relations.read(vault);
  const belongs = (row: unknown): boolean => {
    const value = row as { conversationId?: string; origin?: { conversationId?: string } } | null;
    return value?.conversationId === id || value?.origin?.conversationId === id;
  };
  if (relations.unreadable.notes.some(belongs) || relations.unreadable.cursors.some(belongs)) {
    throw new VaultError('Hay relaciones que esta versión no puede recuperar.');
  }
  const attachments = [];
  for (const record of ctx.privateMedia.trashRecords(id)) {
    if (!ctx.syncLedger?.trashHolds?.hidesMedia(id, record.mediaId)) attachments.push(await captureMedia(record));
  }
  const attemptsFile = ctx.imageAttempts.fileFor(id);
  const sync = await ctx.syncLedger?.state.read(vault);
  const marker = sync?.conversations[id];
  return {
    title,
    blobs,
    manifest: {
      conversationId: id,
      turns: add(ctx.privateConversations.snapshotTurns(id)),
      attempts: existsSync(attemptsFile) ? add(readFileSync(attemptsFile)) : null,
      media: attachments,
      relink,
      recap,
      owners: await ctx.conversationOwners.trashRows(vault, id),
      sync: sync && marker ? { deviceId: sync.deviceId, state: marker } : null,
      episodes: (await ctx.catalogs.list(vault)).filter((entry) => entry.conversationId === id),
      notes: relations.notes.filter(
        (row) => row.origin.conversationId === id || row.closure?.ref?.conversationId === id,
      ),
      cursors: relations.cursors.filter((row) => row.conversationId === id),
    },
  };
}

export async function restorePrivateContent(
  ctx: HandlerContext,
  kind: string,
  manifest: unknown,
  blobs: Buffer[],
  missingParent?: { checkOnline?: () => Promise<void>; choosePath?: (name: string) => Promise<string | null>; checkLive?: () => void },
): Promise<void | 'savedAs'> {
  const vault = ctx.vault;
  const session = ctx.accounts.personalTrashToken();
  const check = (): void => {
    missingParent?.checkLive?.();
    if (ctx.accounts.personalTrashToken() !== session)
      throw new VaultError('Ha cambiado la sesión de Privado.');
  };
  const get = (i: number): Buffer => {
    const bytes = blobs[i];
    if (!bytes) throw new VaultError('La copia del archivo está incompleta.');
    return bytes;
  };
  const restoreMedia = async (item: z.infer<typeof attachment>): Promise<void> => {
    check();
    if (Boolean(item.record.thumbnailObjectKey) !== (item.thumbnail !== null))
      throw new VaultError('Falta la miniatura en la copia.');
    await ctx.privateMedia.restoreFromTrash(
      vault,
      item.record,
      get(item.data),
      item.thumbnail === null ? null : get(item.thumbnail),
    );
  };
  const restoreRecap = async (
    entry: z.infer<typeof recapEntrySchema> | null,
    sealed = false,
  ): Promise<void> => {
    if (!entry) return;
    check();
    await ctx.recaps.apply(vault, (current) => {
      const existing = current.entries.find((each) => each.conversationId === entry.conversationId);
      if (sealed) {
        if (!existing || entry.supersededAt === null || existing.supersededAt !== null)
          return current;
        return {
          ...current,
          entries: current.entries.map((each) =>
            each === existing ? { ...each, supersededAt: entry.supersededAt } : each,
          ),
        };
      }
      return {
        ...current,
        entries: appendMissing(current.entries, [entry], (each) => each.conversationId),
      };
    });
  };
  const restoreRelink = async (
    row: z.infer<typeof memoryRelinkEntrySchema> | null,
    sealed = false,
  ): Promise<void> => {
    if (!row || !ctx.memoryRelinks) return;
    check();
    const current = (await ctx.memoryRelinks.trashRow(vault, row.conversationId)) ?? undefined;
    if (equal(row, current)) return;
    if (
      current &&
      !(sealed && current.ownerEventId === row.ownerEventId && current.memory === null)
    )
      throw conflict();
    if (!(await ctx.memoryRelinks.replace(vault, row.conversationId, current, row)))
      throw conflict();
  };
  check();
  if (kind === 'private-character') {
    const { character: item, avatar } = character.parse(manifest);
    const current = (await ctx.characters.list(vault)).find(
      (entry) => entry.characterId === item.characterId,
    );
    if (current && !equal(current, item)) throw conflict();
    check();
    if (avatar !== null && item.avatarObjectKey)
      await ctx.characters.restoreAvatar(item.avatarObjectKey, get(avatar));
    if (!current) await ctx.characters.add(vault, item);
  } else if (kind === 'private-recap') {
    const recap = recapEntrySchema.parse(manifest);
    requireParent(ctx, recap.conversationId);
    await restoreRecap(recap);
  } else if (kind === 'private-attachment') {
    const item = attachment.parse(manifest);
    const id = item.record.conversationId;
    const { checkOnline, choosePath } = missingParent ?? {};
    if (!existsSync(ctx.privateConversations.trashFile(id)) && checkOnline && choosePath) {
      await checkOnline();
      check();
      if (ctx.syncLedger?.deleted.has(id) || ctx.syncLedger?.trashHolds?.hidesConversation(id)) {
        throw new VaultError('Recupera primero la conversación a la que pertenece este archivo.');
      }
      const saved = await saveVaultBytes(vault, choosePath,
        async () => (await openMediaMetadata(vault, item.record)).displayName || 'archivo',
        async () => {
          await checkOnline();
          check();
          if (ctx.syncLedger?.trashHolds?.hidesConversation(id)) throw new VaultError('Recupera primero la conversación a la que pertenece este archivo.');
          return openMedia(vault, item.record, get(item.data));
        }, check);
      if (!saved.saved) throw new VaultError('Recuperación cancelada. El archivo sigue en la papelera.');
      return 'savedAs';
    }
    requireParent(ctx, id);
    await restoreMedia(item);
  } else if (kind === 'private-memory') {
    const item = memory.parse(manifest);
    requireParent(ctx, item.conversationId);
    ctx.privateConversations.restoreMemory(item.conversationId, item.records);
    await restoreRelink(item.relink, true);
    await restoreRecap(item.recap, true);
  } else if (kind === 'private-conversation') {
    const item = conversation.parse(manifest);
    const id = item.conversationId;
    const file = ctx.privateConversations.trashFile(id);
    if (!existsSync(file) || !ctx.privateConversations.snapshotTurns(id).equals(get(item.turns))) {
      restoreFile(file, get(item.turns));
    }
    if (item.attempts !== null) restoreFile(ctx.imageAttempts.fileFor(id), get(item.attempts));
    for (const media of item.media) {
      if (media.record.conversationId !== id) throw conflict();
      await restoreMedia(media);
    }
    await restoreRecap(item.recap);
    await restoreRelink(item.relink);
    check();
    await ctx.conversationOwners.restoreRows(vault, id, item.owners);
    const current = (await ctx.catalogs.physicalEpisodes(vault, true)).filter((entry) => entry.conversationId === id);
    if (current.length && !equal(current, item.episodes)) throw conflict();
    if (!current.length && item.episodes.length)
      await ctx.catalogs.replaceForConversation(vault, id, item.episodes);
    check();
    await ctx.relations.apply(vault, (state) => {
      const notes = state.notes.map((row) => {
        const saved = item.notes.find((each) => each.id === row.id);
        if (
          !saved ||
          saved.origin.conversationId === id ||
          !saved.closure ||
          !row.closure ||
          row.closure.ref !== null
        )
          return row;
        if (!equal({ ...saved.closure, ref: null }, row.closure)) throw conflict();
        return { ...row, closure: { ...row.closure, ref: saved.closure.ref } };
      });
      return {
        ...state,
        notes: appendMissing(
          notes,
          item.notes.filter((row) => row.origin.conversationId === id),
          (row) => row.id,
        ),
        cursors: appendMissing(state.cursors, item.cursors, (row) => row.conversationId),
      };
    });
    check();
    const marker = item.sync;
    if (marker && ctx.syncLedger) {
      await ctx.syncLedger.state.update(vault, (current) => {
        if (current.deviceId !== marker.deviceId) return current;
        if (current.conversations[id] && !equal(current.conversations[id], marker.state))
          throw conflict();
        return { ...current, conversations: { ...current.conversations, [id]: marker.state } };
      });
    }
    check();
    ctx.syncLedger?.deleted.restore(id);
  } else throw new VaultError('Esta versión de Luxy no reconoce el tipo de elemento.');
  check();
  ctx.privateMemory.invalidate();
}
