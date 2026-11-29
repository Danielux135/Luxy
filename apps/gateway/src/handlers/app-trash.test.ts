import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../auth.js';
import type { ApiDeps } from './api.js';
import {
  handleTrashBegin,
  handleTrashChunk,
  handleTrashCommit,
  handleTrashList,
  handleTrashRead,
  handleTrashRestored,
  handleTrashHideSource,
  handleTrashVaultFeed,
  handleBackedDiscard,
  purgeExpiredAppTrash,
  purgeExpiredVaultSources,
} from './app-trash.js';

const owner = '10000000-0000-4000-8000-000000000001',
  itemId = '20000000-0000-4000-8000-000000000002',
  jobId = '30000000-0000-4000-8000-000000000003',
  machineId = '40000000-0000-4000-8000-000000000004';
const date = '2026-11-29T12:00:00Z',
  vault = 'v'.repeat(43),
  machine = 'machine-test';
const label = {
  version: 1,
  purpose: 'app.trash.label',
  nonce: 'a'.repeat(16),
  ciphertext: 'b'.repeat(24),
};
const manifest = { ...label, purpose: 'app.trash.manifest' },
  restoreProof = 'e'.repeat(64);
const ready = { status: 'ready', itemId, deletedAt: date, expiresAt: date };
const bytes = new Uint8Array([5, 30, 12, 100]);
const hash = async (s: Uint8Array<ArrayBuffer> | string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        'SHA-256',
        typeof s === 'string' ? new TextEncoder().encode(s) : s,
      ),
    ),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
const request = (body?: unknown, bearer = vault) =>
  new Request('https://gateway.invalid', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + bearer },
    body: JSON.stringify(body),
  });
async function fixture(initial: unknown) {
  const vh = 'eq.' + (await hashToken(vault)),
    mh = 'eq.' + (await hashToken(machine));
  const rpc = vi.fn().mockResolvedValue(initial),
    error = vi.fn();
  const repo = {
    getJobById: vi.fn().mockResolvedValue({
      id: jobId,
      claimedBy: machineId,
      status: 'completed',
      metadata: { worktreePath: 'x' },
    }),
    mergeJobMetadata: vi.fn(),
    updateJob: vi.fn(),
  };
  const objects = { delete: vi.fn().mockResolvedValue(true) };
  const deps = {
    db: {
      rpc,
      selectOne: async (table: string, query: { filters: Record<string, string> }) => {
        if (table === 'machine_tokens' && query.filters.token_hash === mh)
          return { machine_id: machineId };
        if (table === 'machines') return { id: machineId, enabled: true };
        if (table === 'vault_sessions' && query.filters.token_hash === vh)
          return {
            id: 's',
            user_id: owner,
            expires_at: new Date(Date.now() + 25 * 86400_000).toISOString(),
          };
        if (table === 'vault_users') return { id: owner, vault_id: 'v', disabled: false };
        return null;
      },
    },
    logger: { error, warn: vi.fn() },
    config: { SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'dummy' },
    repo,
    objects,
  } as unknown as ApiDeps;
  return { deps, rpc, error, repo, objects };
}
afterEach(() => vi.unstubAllGlobals());
describe('Papelera cifrada del programa', () => {
  it('valida la cuenta, los sobres y los hashes antes de staging y commit', async () => {
    const { deps, rpc } = await fixture({ status: 'staging', itemId });
    const body = {
      itemId,
      label,
      manifest,
      chunks: [{ size: bytes.length, sha256: await hash(bytes) }],
      restoreHash: await hash(restoreProof),
    };
    expect((await handleTrashBegin(request(body, 'wrong'), deps)).status).toBe(401);
    for (const bad of [
      { ...body, title: 'private' },
      { ...body, label: manifest },
      { ...body, sourceBinding: 'not hashed' },
    ])
      expect((await handleTrashBegin(request(bad), deps)).status).toBe(422);
    expect(rpc).not.toHaveBeenCalled();
    expect((await handleTrashBegin(request(body), deps)).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      'luxy_trash_begin',
      expect.objectContaining({
        p_owner_id: owner,
        p_restore_hash: body.restoreHash,
        p_source_binding: null,
      }),
    );
    rpc.mockResolvedValue({ status: 'incomplete' });
    expect((await handleTrashCommit(request({ itemId }), deps)).status).toBe(409);
    rpc.mockResolvedValue(ready);
    expect(await (await handleTrashCommit(request({ itemId }), deps)).json()).toEqual(ready);
  });
  it('solo sube bytes autorizados con su huella y permite recuperar el fragmento exacto', async () => {
    const sha256 = await hash(bytes),
      key = owner + '/' + itemId + '/0-' + sha256;
    const { deps, rpc } = await fixture({ status: 'ok', key, size: bytes.length, sha256 });
    const storage = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', storage);
    const put = (b: Uint8Array<ArrayBuffer>) =>
      new Request('https://gateway.invalid', {
        method: 'PUT',
        headers: { Authorization: 'Bearer ' + vault },
        body: b,
      });
    const path = { itemId, index: '0' };
    expect((await handleTrashChunk(put(new Uint8Array(8)), deps, path)).status).toBe(413);
    expect((await handleTrashChunk(put(new Uint8Array(4)), deps, path)).status).toBe(409);
    expect(storage).not.toHaveBeenCalled();
    expect((await handleTrashChunk(put(bytes), deps, path)).status).toBe(200);
    expect(storage.mock.calls[0]?.[0]).toBe(
      'https://db.invalid/storage/v1/object/luxy-private-trash/' + key,
    );
    const get = new Request('https://gateway.invalid', {
      headers: { Authorization: 'Bearer ' + vault },
    });
    storage.mockResolvedValueOnce(new Response(bytes));
    const download = await handleTrashChunk(get, deps, path);
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes);
    expect(download.headers.get('Cache-Control')).toBe('no-store');
    rpc.mockResolvedValue({ status: 'expired' });
    expect((await handleTrashChunk(get, deps, path)).status).toBe(410);
    expect(storage).toHaveBeenCalledTimes(2);
  });
  it('la lista no devuelve selos de restauración ni manifiestos; restored requiere la prueba personal', async () => {
    const { deps, rpc } = await fixture({
      status: 'ok',
      items: [{ ...ready, label, manifest, restoreProof }],
      nextCursor: null,
    });
    const page = await (await handleTrashList(request({}), deps)).json();
    expect(page).toEqual({
      status: 'ok',
      items: [{ itemId, label, deletedAt: date, expiresAt: date }],
      nextCursor: null,
    });
    rpc.mockResolvedValue({ ...ready, label, manifest, chunks: [], restoreProof });
    expect(await (await handleTrashRead(request({ itemId }), deps)).json()).toEqual({
      ...ready,
      label,
      manifest,
      chunks: [],
    });
    expect((await handleTrashRestored(request({ itemId }), deps)).status).toBe(422);
    rpc.mockResolvedValue({ status: 'restored', itemId });
    expect((await handleTrashRestored(request({ itemId, restoreProof }), deps)).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('luxy_trash_restored', {
      p_owner_id: owner,
      p_item_id: itemId,
      p_restore_proof: restoreProof,
    });
  });
  it('la marca de una conversación se liga al id de origen; el feed solo lleva UUID y estado', async () => {
    const { deps, rpc } = await fixture({ status: 'hidden', itemId });
    const mark = { itemId, kind: 'conversation', sourceId: jobId, conversationId: jobId };
    expect(
      (await handleTrashHideSource(request({ ...mark, conversationId: itemId }), deps)).status,
    ).toBe(422);
    expect((await handleTrashHideSource(request(mark), deps)).status).toBe(200);
    const event = {
      sequence: 3,
      state: 'hidden',
      kind: 'conversation',
      sourceId: jobId,
      conversationId: jobId,
    };
    rpc.mockResolvedValue({
      status: 'ok',
      changes: [{ ...event, title: 'private', itemId }],
      nextCursor: null,
    });
    expect(await (await handleTrashVaultFeed(request({ after: 2 }), deps)).json()).toEqual({
      status: 'ok',
      changes: [event],
      nextCursor: null,
    });
  });
  it('la retirada de memoria solo afecta a los turnos originales y comunica sus intervalos', async () => {
    const { deps, rpc } = await fixture({ status: 'hidden', itemId });
    const source = { kind: 'memory', itemId, sourceId: jobId, conversationId: jobId };
    expect((await handleTrashHideSource(request(source), deps)).status).toBe(422);
    expect(
      (await handleTrashHideSource(request({ ...source, throughSequence: 1_000_000_000 }), deps))
        .status,
    ).toBe(422);
    expect(
      (await handleTrashHideSource(request({ ...source, throughSequence: 8 }), deps)).status,
    ).toBe(200);
    expect(rpc).toHaveBeenCalledWith('luxy_trash_hide_vault_source', {
      p_owner_id: owner,
      p_item_id: itemId,
      p_kind: 'memory',
      p_source_id: jobId,
      p_conversation_id: jobId,
      p_through_sequence: 8,
    });
    const event = {
      ...source,
      state: 'hidden',
      sequence: 12,
      throughSequence: 8,
      ranges: [
        [0, 1],
        [4, 8],
      ],
    };
    rpc.mockResolvedValue({
      status: 'ok',
      changes: [{ ...event, sealedMemory: {}, note: 'privado' }],
      nextCursor: 12,
    });
    expect(await (await handleTrashVaultFeed(request({ after: 11,includeMemory:true }), deps)).json()).toEqual({
      status: 'ok',
      changes: [event],
      nextCursor: 12,
    });
    expect(rpc).toHaveBeenCalledWith('luxy_trash_vault_feed',{p_owner_id:owner,p_after:11,p_limit:100,p_include_memory:true});
  });
  it('el descarte requiere equipo, cuenta y recibo del mismo trabajo; no encola borrados', async () => {
    const { deps, rpc, repo } = await fixture({ status: 'missing' });
    const req = () => {
      const r = request({ itemId, confirmed: true }, machine);
      r.headers.set('X-Luxy-Vault-Session', vault);
      return r;
    };
    expect((await handleBackedDiscard(req(), deps, { jobId })).status).toBe(404);
    expect(repo.mergeJobMetadata).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ status: 'ok' });
    expect(await (await handleBackedDiscard(req(), deps, { jobId })).json()).toEqual({
      status: 'discarded',
      jobId,
    });
    expect(rpc).toHaveBeenCalledWith('luxy_trash_has_source', {
      p_owner_id: owner,
      p_item_id: itemId,
      p_source_binding: await hash('worktree:' + jobId),
    });
    expect(repo.mergeJobMetadata).toHaveBeenCalledTimes(1);
  });
  it('purga los dos almacenes con claves opacas acotadas', async () => {
    const { deps, rpc, objects } = await fixture(0),
      sha256 = await hash(bytes);
    rpc.mockResolvedValueOnce([{ key: owner + '/' + itemId + '/0-' + sha256 }]);
    const storage = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', storage);
    await purgeExpiredAppTrash(deps);
    expect(storage.mock.calls[0]?.[1]?.method).toBe('DELETE');
    expect(rpc).toHaveBeenCalledWith('luxy_trash_reap');
    rpc.mockResolvedValueOnce([{ ownerId: owner, objectKey: 'a'.repeat(32) }]);
    await purgeExpiredVaultSources(deps);
    expect(objects.delete).toHaveBeenCalledWith(owner, 'a'.repeat(32));
    expect(rpc).toHaveBeenCalledWith('luxy_trash_vault_reap');
  });
});
