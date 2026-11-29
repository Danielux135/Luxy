import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RECAP_VERSION, recapEntrySchema } from '@luxy/shared';
import type { HandlerContext } from '../ipc/handlers.js';
import {
  capturePrivateContent,
  restorePrivateContent,
  savePrivateContent,
} from './private-trash-content.js';
import { VaultService } from './vault-service.js';
import { vaultFilePathFor } from './key-file.js';
import { LocalBlobStore } from './blob-store.js';
import { PrivateConversationStore } from './conversation-store.js';
import { ConversationOwnerStore } from './conversation-owner-store.js';
import { VaultCharacterStore } from './character-store.js';
import { PrivateMediaStore } from './media-store.js';
import { RecapStore } from './recap-store.js';
import { CatalogStore } from './catalog-store.js';
import { RelationStore } from './relation-store.js';
import { ImageAttemptStore } from './image-attempt-store.js';
import { SyncDeletedStore } from './sync-deleted-store.js';
import { SyncStateStore } from './sync-state-store.js';
import { exportVaultAttachment } from './export-attachment.js';
import { attachmentMimeTypeFor } from '../../shared/media-types.js';

const id = 'aaaaaaaa-1111-4111-8111-111111111111';
const other = 'bbbbbbbb-2222-4222-8222-222222222222';
const turn = {
  title: 'Conversación sintética',
  role: 'user' as const,
  text: 'Prueba',
  provider: 'codex',
  model: null,
  inputTokens: null,
  outputTokens: null,
};
const memory = {
  version: 1 as const,
  summary: 'Memoria de prueba',
  facts: [],
  decisions: [],
  plan: [],
  openQuestions: [],
  lessons: [],
};
const meta = {
  mimeType: 'video/mp4',
  displayName: 'Prueba.mp4',
  prompt: null,
  width: null,
  height: null,
  durationMs: 1000,
  characterId: null,
  provider: null,
  model: null,
};
let directory: string;
let ctx: HandlerContext;
let token: string;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'luxy-private-trash-test-'));
  const path = (name: string): string => join(directory, name);
  const vault = new VaultService(
    vaultFilePathFor(directory),
    {
      get: () => undefined,
      set: () => undefined,
      delete: () => undefined,
    },
    { argon2Params: { t: 1, m: 8192, p: 1 } },
  );
  await vault.create('contraseña de prueba sintética');
  const blobs = new LocalBlobStore(path('blobs'));
  token = 'sesión de prueba';
  ctx = {
    vault,
    accounts: { personalTrashToken: () => token },
    privateConversations: new PrivateConversationStore(path('conversations')),
    privateMedia: new PrivateMediaStore(path('media-index'), blobs),
    characters: new VaultCharacterStore(path('characters.json'), blobs),
    conversationOwners: new ConversationOwnerStore(path('owners.json')),
    recaps: new RecapStore(path('recaps.json')),
    catalogs: new CatalogStore(path('catalogs.json')),
    relations: new RelationStore(path('relations.json')),
    imageAttempts: new ImageAttemptStore(path('attempts')),
    privateMemory: { invalidate: vi.fn() },
    syncLedger: {
      deleted: new SyncDeletedStore(path('deleted.json')),
      state: new SyncStateStore(path('sync.json')),
    },
  } as unknown as HandlerContext;
  await ctx.privateConversations.appendTurn(vault, id, turn, { memory });
});
afterEach(() => {
  ctx.vault.lock('manual');
  rmSync(directory, { recursive: true, force: true });
});

describe('papelera del contenido cifrado de Privado', () => {
  it('conserva vídeo, miniatura, nombre, id y memoria al recuperar dos veces', async () => {
    const bytes = Buffer.from([0, 255, 42, 1, 236]);
    const thumb = Buffer.from([15, 37, 0]);
    const { mediaId } = await ctx.privateMedia.add(ctx.vault, id, bytes, meta, thumb);
    const captured = await capturePrivateContent(ctx, 'private-attachment', id, mediaId);
    const [record] = ctx.privateMedia.trashRecords(id);
    await ctx.privateMedia.removeForTrash(id, record!);
    expect(ctx.privateMedia.isRemoved(id, mediaId)).toBe(true);
    expect(await ctx.privateMedia.list(ctx.vault, id)).toEqual([]);
    for (let i = 0; i < 2; i++)
      await restorePrivateContent(ctx, 'private-attachment', captured.manifest, captured.blobs);
    expect(await ctx.privateMedia.list(ctx.vault, id)).toHaveLength(1);
    expect(Buffer.from((await ctx.privateMedia.read(ctx.vault, id, mediaId)).bytes)).toEqual(bytes);
    expect(Buffer.from(await ctx.privateMedia.readThumbnail(ctx.vault, id, mediaId))).toEqual(
      thumb,
    );
    expect(ctx.privateMedia.isRemoved(id, mediaId)).toBe(false);
    const own = await capturePrivateContent(ctx, 'private-memory', id);
    ctx.privateConversations.clearMemory(id);
    await ctx.privateConversations.appendTurn(ctx.vault, id, {
      ...turn,
      text: 'Mensaje posterior',
    });
    await restorePrivateContent(ctx, 'private-memory', own.manifest, own.blobs);
    expect(await ctx.privateConversations.latestMemory(ctx.vault, id)).toMatchObject(memory);
    expect(await ctx.privateConversations.read(ctx.vault, id)).toHaveLength(2);
  });

  it('recupera conversación, registro de personaje y archivo sin tocar otro hilo ni su marca', async () => {
    await ctx.conversationOwners.append(ctx.vault, id, {
      lastSequence: 0,
      characterId: 'prueba',
      characterLabel: 'Persona',
      characterDescription: 'Sintética',
      instructions: null,
      now: new Date().toISOString(),
    });
    const { mediaId } = await ctx.privateMedia.add(ctx.vault, id, Buffer.from('clip'), meta);
    const saved = await capturePrivateContent(ctx, 'private-conversation', id);
    await ctx.privateMedia.deleteConversation(id);
    ctx.privateConversations.delete(id);
    await ctx.conversationOwners.removeConversation(ctx.vault, id);
    ctx.syncLedger!.deleted.add(id);
    ctx.syncLedger!.deleted.add(other);
    await restorePrivateContent(ctx, 'private-conversation', saved.manifest, saved.blobs);
    expect(ctx.syncLedger!.deleted.has(id)).toBe(false);
    expect(ctx.syncLedger!.deleted.has(other)).toBe(true);
    expect(await ctx.conversationOwners.trashRows(ctx.vault, id)).toHaveLength(1);
    expect(
      Buffer.from((await ctx.privateMedia.read(ctx.vault, id, mediaId)).bytes).toString(),
    ).toBe('clip');
    await ctx.privateConversations.appendTurn(ctx.vault, id, { ...turn, text: 'No sobrescribir' });
    await expect(
      restorePrivateContent(ctx, 'private-conversation', saved.manifest, saved.blobs),
    ).rejects.toThrow();
    expect(await ctx.privateConversations.read(ctx.vault, id)).toHaveLength(2);
  });

  it('repone una ficha y un personaje con su mismo avatar sin sobrescribir otros personajes', async () => {
    const at = new Date().toISOString();
    const recap = recapEntrySchema.parse({
      conversationId: id,
      memory,
      source: 'cli',
      covered: { from: 0, to: 0 },
      coveredAt: at,
      gaps: [],
      turnsAtRecap: 1,
      version: RECAP_VERSION,
      approvalReset: false,
      provider: 'codex',
      model: null,
      at,
      chars: 20,
      approved: false,
      refusedKind: null,
      refusedAtTurns: null,
      refusedProvider: null,
      supersededAt: null,
    });
    await ctx.recaps.apply(ctx.vault, (state) => ({ ...state, entries: [recap] }));
    const saved = await capturePrivateContent(ctx, 'private-recap', id);
    await ctx.recaps.removeConversation(ctx.vault, id);
    await restorePrivateContent(ctx, 'private-recap', saved.manifest, saved.blobs);
    expect(await ctx.recaps.entryFor(ctx.vault, id)).toEqual(recap);
    const avatarObjectKey = await ctx.characters.saveAvatar(ctx.vault, Buffer.from('avatar'));
    const persona = {
      characterId: 'inventado',
      label: 'Persona',
      description: 'Prueba',
      createdAt: at,
      avatarObjectKey,
    };
    await ctx.characters.add(ctx.vault, persona);
    const snapshot = await capturePrivateContent(ctx, 'private-character', persona.characterId);
    await ctx.characters.removeForTrash(ctx.vault, persona.characterId);
    await expect(ctx.characters.readAvatar(ctx.vault, avatarObjectKey)).rejects.toThrow();
    await ctx.characters.add(ctx.vault, {
      ...persona,
      characterId: 'otra',
      label: 'Otra',
      avatarObjectKey: null,
    });
    await restorePrivateContent(ctx, 'private-character', snapshot.manifest, snapshot.blobs);
    expect((await ctx.characters.list(ctx.vault)).map((row) => row.label)).toEqual([
      'Otra',
      'Persona',
    ]);
    expect(
      Buffer.from(await ctx.characters.readAvatar(ctx.vault, avatarObjectKey)).toString(),
    ).toBe('avatar');
  });

  it('rechaza el cambio de cuenta o una edición en mitad de la copia antes de retirar el original', async () => {
    await expect(
      savePrivateContent(ctx, 'private-memory', id, undefined, async (_t, _m, _b, validate) => {
        token = 'otra sesión';
        await validate();
      }),
    ).rejects.toThrow(/sesión/);
    await expect(
      savePrivateContent(
        ctx,
        'private-conversation',
        id,
        undefined,
        async (_t, _m, _b, validate) => {
          await ctx.privateConversations.appendTurn(ctx.vault, id, {
            ...turn,
            text: 'Cambio simultáneo',
          });
          await validate();
        },
      ),
    ).rejects.toThrow(/cambiado/);
    expect(await ctx.privateConversations.read(ctx.vault, id)).toHaveLength(2);
  });

  it('recupera el PDF original y lo exporta solo a la ruta elegida con la misma bóveda abierta', async () => {
    const original = Buffer.from('%PDF-1.4\n% sintético\n\x00\x81\xfe');
    const name = 'Dibujo.pdf';
    const { mediaId } = await ctx.privateMedia.add(ctx.vault, id, original, {
      ...meta,
      mimeType: attachmentMimeTypeFor(name),
      displayName: name,
    });
    const snapshot = await capturePrivateContent(ctx, 'private-attachment', id, mediaId);
    await ctx.privateMedia.removeForTrash(id, ctx.privateMedia.trashRecords(id)[0]!);
    await restorePrivateContent(ctx, 'private-attachment', snapshot.manifest, snapshot.blobs);
    expect((await ctx.privateMedia.list(ctx.vault, id))[0]?.metadata.mimeType).toBe(
      'application/pdf',
    );
    const output = join(directory, 'copia.pdf');
    expect(
      await exportVaultAttachment(ctx.vault, ctx.privateMedia, id, mediaId, async () => null),
    ).toEqual({ saved: false });
    expect(existsSync(output)).toBe(false);
    await exportVaultAttachment(ctx.vault, ctx.privateMedia, id, mediaId, async (suggested) => {
      expect(suggested).toBe(name);
      return output;
    });
    expect(readFileSync(output)).toEqual(original);
    const denied = join(directory, 'fallida.pdf');
    await expect(
      exportVaultAttachment(ctx.vault, ctx.privateMedia, id, mediaId, async () => {
        ctx.vault.lock('manual');
        return denied;
      }),
    ).rejects.toThrow();
    expect(existsSync(denied)).toBe(false);
  });

  it('en otro equipo exige comprobar el hilo, conserva la copia al cancelar y exporta solo el ZIP elegido', async () => {
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0xff]);
    const name = 'Planos.zip';
    const { mediaId } = await ctx.privateMedia.add(ctx.vault, id, bytes, {
      ...meta,
      displayName: name,
      mimeType: attachmentMimeTypeFor(name),
    });
    const copy = await capturePrivateContent(ctx, 'private-attachment', id, mediaId);
    await ctx.privateMedia.deleteConversation(id);
    ctx.privateConversations.delete(id);
    const output = join(directory, name);
    const choose = vi.fn(async () => output);
    const online = vi.fn(async () => undefined);
    const recover = (
      choosePath: (name: string) => Promise<string | null>,
      checkOnline: () => Promise<void> = online,
    ) =>
      restorePrivateContent(ctx, 'private-attachment', copy.manifest, copy.blobs, {
        checkOnline,
        choosePath,
      });
    await expect(
      recover(choose, async () => {
        throw new Error('Sin conexión');
      }),
    ).rejects.toThrow();
    expect(choose).not.toHaveBeenCalled();
    ctx.syncLedger!.deleted.add(id);
    await expect(recover(choose)).rejects.toThrow(/primero la conversación/);
    expect(choose).not.toHaveBeenCalled();
    ctx.syncLedger!.deleted.restore(id);
    await expect(recover(async () => null)).rejects.toThrow(/cancelada/);
    expect(existsSync(output)).toBe(false);
    let expired = false;
    await expect(restorePrivateContent(ctx, 'private-attachment', copy.manifest, copy.blobs, {
      checkOnline: online,
      choosePath: async () => { expired = true; return output; },
      checkLive: () => { if (expired) throw new Error('Copia caducada'); },
    })).rejects.toThrow(/caducada/);
    expect(existsSync(output)).toBe(false);
    await expect(recover(choose)).resolves.toBe('savedAs');
    expect(readFileSync(output)).toEqual(bytes);
    expect(choose).toHaveBeenCalledWith(name);
    expect(ctx.privateConversations.listConversationIds()).not.toContain(id);
  });
});
