import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { SyncHttp } from './sync-http.js';
import type { VaultService } from './vault-service.js';

const uuid = z.string().uuid().transform((id) => id.toLowerCase());
const sourceChange = z.object({
  sequence: z.number().int().safe().positive(),
  kind: z.enum(['conversation', 'media']),
  sourceId: uuid,
  conversationId: uuid,
  state: z.enum(['hidden', 'restored', 'purged']),
});
const sequence = z.number().int().min(0).lt(1_000_000_000);
const ranges = z.array(z.tuple([sequence, sequence]).refine(([first, last]) => first <= last));
const memoryChange = sourceChange.extend({
  kind: z.literal('memory'), itemId: uuid, throughSequence: sequence, ranges,
});
const change = z.union([sourceChange, memoryChange]);
export type VaultTrashChange = z.infer<typeof change>;
const feed = z.object({ status: z.literal('ok'), changes: z.array(change).max(100),
  nextCursor: z.number().int().safe().positive().nullable() });
const saved = z.object({ cursor: z.number().int().safe().nonnegative(), combined: z.boolean().default(false),
  legacyCursor: z.number().int().safe().nonnegative().default(0),
  conversations: z.array(uuid), media: z.array(uuid),
  memories: z.record(uuid, z.object({ conversationId: uuid, ranges })).default({}) });
type Held = z.infer<typeof saved>;

/** IDs locales bajo la misma llave que los datos. Cada bóveda conserva su propio cursor. */
export class SyncTrashHolds {
  private cache: { file: string; state: Held } | undefined;
  private active: { file: string; task: Promise<boolean> } | undefined;

  constructor(private readonly directory: string, private readonly vault: VaultService) {
    vault.onLock(() => { this.cache = undefined; });
  }

  private load() {
    const vaultId = this.vault.vaultId();
    const file = join(this.directory, createHash('sha256').update(vaultId).digest('hex') + '.sealed');
    if (this.cache?.file === file) return this.cache;
    let state: Held = { cursor: 0, combined: true, legacyCursor: 0, conversations: [], media: [], memories: {} };
    if (existsSync(file)) {
      const key = this.vault.subkeyFor('identity', 'sync-trash-holds');
      try {
        const bytes = readFileSync(file);
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
        decipher.setAuthTag(bytes.subarray(12, 28));
        const text = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
        try { state = saved.parse(JSON.parse(text.toString('utf8'))); } finally { text.fill(0); }
      } finally { key.fill(0); }
    }
    this.cache = { file, state };
    return this.cache;
  }

  private persist(file: string, state: Held): void {
    const key = this.vault.subkeyFor('identity', 'sync-trash-holds');
    try {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(state), 'utf8'), cipher.final()]);
      mkdirSync(this.directory, { recursive: true });
      writeFileSync(file + '.tmp', Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { flush: true });
      renameSync(file + '.tmp', file);
      this.cache = { file, state };
    } finally { key.fill(0); }
  }

  hidesConversation(id: string): boolean {
    return this.load().state.conversations.includes(id.toLowerCase());
  }

  hidesMedia(conversationId: string, id: string): boolean {
    const state = this.load().state;
    return state.conversations.includes(conversationId.toLowerCase()) || state.media.includes(id.toLowerCase());
  }

  hidesMemory(conversationId: string, seq: number): boolean {
    return Object.values(this.load().state.memories).some((entry) => entry.conversationId === conversationId.toLowerCase()
      && entry.ranges.some(([from,to]) => seq >= from && seq <= to));
  }

  refresh(http: Pick<SyncHttp, 'json'>, apply: (entry: VaultTrashChange) => Promise<void>): Promise<boolean> {
    const { file } = this.load();
    if (this.active?.file === file) return this.active.task;
    const task = this.readPages(http, apply).finally(() => {
      if (this.active?.task === task) this.active = undefined;
    });
    this.active = { file, task };
    return task;
  }

  private async readPages(http: Pick<SyncHttp, 'json'>, apply: (entry: VaultTrashChange) => Promise<void>): Promise<boolean> {
    const {file, state} = this.load();
    let after = state.combined ? state.cursor : 0;
    let combined = true;
    for (;;) {
      const path = '/api/vault/trash/vault-feed';
      let response = await http.json('POST', path, { after, limit: 100, ...(combined ? {includeMemory:true} : {}) }, [200,400,404,422]);
      if (combined && (response.status === 400 || response.status === 422)) {
        combined = false;
        after = state.combined ? state.legacyCursor : state.cursor;
        response = await http.json('POST', path, {after,limit:100}, [200,404]);
      }
      if (response.status === 404) return false;
      if (response.status !== 200) throw new Error('La papelera no pudo verificar los cambios.');
      const page = feed.parse(response.body);
      if (!page.changes.length && page.nextCursor === null) return true;
      const held = this.load();
      if (held.file !== file) throw new Error('La bóveda ha cambiado durante la sincronización.');
      const conversations = new Set(held.state.conversations);
      const media = new Set(held.state.media);
      const memories = { ...held.state.memories };
      let sequence = after;
      for (const entry of page.changes) {
        if (entry.sequence <= sequence || (entry.kind === 'conversation' && entry.sourceId !== entry.conversationId)) {
          throw new Error('La secuencia de cambios de la papelera no es válida.');
        }
        sequence = entry.sequence;
        if (entry.kind === 'memory') {
          if (entry.sourceId !== entry.conversationId) throw new Error('El origen de la memoria ha cambiado.');
          if (entry.state === 'restored') delete memories[entry.itemId];
          else memories[entry.itemId] = { conversationId: entry.conversationId, ranges: entry.ranges };
        } else {
          const ids = entry.kind === 'conversation' ? conversations : media;
          if (entry.state === 'restored') ids.delete(entry.sourceId); else ids.add(entry.sourceId);
        }
      }
      if (page.nextCursor !== null && (sequence === after || page.nextCursor !== sequence)) {
        throw new Error('El cursor de cambios de la papelera no es válido.');
      }
      const next = { ...held.state, conversations: [...conversations], media: [...media], memories };
      // Si se interrumpe la limpieza física se conserva la ocultación y se reintenta la página.
      this.persist(file, next);
      for (const entry of page.changes) {
        if (this.load().file !== file) throw new Error('La bóveda ha cambiado.');
        await apply(entry);
      }
      if (this.load().file !== file) throw new Error('La bóveda ha cambiado.');
      this.persist(file, combined ? { ...next, combined: true, cursor: sequence } : { ...next, legacyCursor: sequence });
      after = sequence;
      if (page.nextCursor === null) return true;
    }
  }
}
