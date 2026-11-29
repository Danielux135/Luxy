import { describe, expect, it, vi } from 'vitest';
import { hashToken } from '../auth.js';
import type { ApiDeps } from './api.js';
import {
  closedPermanentDelete,
  handleStudioTrashList,
  handleStudioTrashMove,
  handleStudioTrashPrepare,
  handleStudioTrashRead,
  handleStudioTrashRestore,
  purgeExpiredStudioTrash,
} from './studio-trash.js';

const machineId = '10000000-0000-4000-8000-000000000001';
const ownerId = '20000000-0000-4000-8000-000000000002';
const conversationId = '30000000-0000-4000-8000-000000000003';
const trashId = '40000000-0000-4000-8000-000000000004';
const machine = 'token-equipo-prueba';
const vault = 'a'.repeat(43);
const date = '2026-11-29T11:00:00.000Z';
const step = { conversationId, projectAlias: null };
const entry = { conversationId, trashId, deletedAt: date, expiresAt: date };
const label = {
  version: 1,
  purpose: 'studio.trash.label',
  nonce: 'n'.repeat(16),
  ciphertext: 'a'.repeat(24),
};
const envelope = { ...label, purpose: 'studio.trash.snapshot' };
const digest = 'e'.repeat(64);
const snapshot = '{"jobs":[],"events":[]}';

function request(value: unknown, bearer = machine, second?: string): Request {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + bearer,
  });
  if (second) headers.set('X-Luxy-Vault-Session', second);
  return new Request('https://gateway.invalid', {
    method: 'POST',
    headers,
    body: JSON.stringify(value),
  });
}
async function fixture(result: unknown) {
  const mh = 'eq.' + (await hashToken(machine));
  const vh = 'eq.' + (await hashToken(vault));
  const rpc = vi.fn().mockResolvedValue(result);
  const error = vi.fn();
  const ctx = {
    db: {
      rpc,
      selectOne: async (table: string, query: { filters: Record<string, string> }) => {
        if (table === 'machine_tokens' && query.filters.token_hash === mh)
          return { machine_id: machineId };
        if (table === 'machines' && query.filters.id === 'eq.' + machineId)
          return { id: machineId, enabled: true, projects: [] };
        if (table === 'vault_sessions' && query.filters.token_hash === vh)
          return {
            id: 'session',
            user_id: ownerId,
            expires_at: new Date(Date.now() + 25 * 86400_000).toISOString(),
          };
        if (table === 'vault_users' && query.filters.id === 'eq.' + ownerId)
          return { id: ownerId, vault_id: 'vault', disabled: false };
        return null;
      },
    },
    logger: { error, warn: vi.fn() },
  } as unknown as ApiDeps;
  return { ctx, rpc, error };
}

describe('Papelera privada de Studio', () => {
  it('el endpoint antiguo no admite ningún borrado', async () => {
    expect((await closedPermanentDelete()).status).toBe(410);
  });
  it('la preparación exige las dos identidades y obtiene ambas del servidor', async () => {
    const { ctx, rpc } = await fixture({ status: 'ready', snapshot, digest });
    expect((await handleStudioTrashPrepare(request(step), ctx)).status).toBe(401);
    expect((await handleStudioTrashPrepare(request(step, vault, vault), ctx)).status).toBe(401);
    expect(
      (await handleStudioTrashPrepare(request({ ...step, ownerId }, machine, vault), ctx)).status,
    ).toBe(422);
    expect(rpc).not.toHaveBeenCalled();
    const response = await handleStudioTrashPrepare(request(step, machine, vault), ctx);
    expect(await response.json()).toEqual({ status: 'ready', snapshot, digest });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(rpc).toHaveBeenCalledWith('luxy_studio_trash_prepare', {
      p_machine_id: machineId,
      p_owner_id: ownerId,
      p_conversation_id: conversationId,
      p_project_alias: null,
    });
  });
  it('mover solo acepta confirmación y sobres con propósito correcto, y el reintento recupera el recibo', async () => {
    const { ctx, rpc } = await fixture({ status: 'moved', ...entry });
    const move = { ...step, digest, envelope, label, trashId, confirmed: true };
    for (const bad of [
      { ...move, confirmed: false },
      { ...move, label: envelope },
      { ...move, label: { ...label, title: 'secreto' } },
      { ...move, snapshot },
    ]) {
      expect((await handleStudioTrashMove(request(bad, machine, vault), ctx)).status).toBe(422);
    }
    expect(rpc).not.toHaveBeenCalled();
    expect((await handleStudioTrashMove(request(move, machine, vault), ctx)).status).toBe(200);
    expect(
      await (await handleStudioTrashPrepare(request(step, machine, vault), ctx)).json(),
    ).toEqual({ status: 'moved', ...entry });
  });
  it('lista y lectura personal excluyen el hash de restauración y los campos en claro', async () => {
    const { ctx, rpc } = await fixture({
      status: 'ok',
      items: [{ ...entry, label, title: 'secreto', digest, envelope }],
      nextCursor: null,
    });
    expect((await handleStudioTrashList(request({}), ctx)).status).toBe(401);
    expect((await handleStudioTrashList(request({ limit: 1000 }, vault), ctx)).status).toBe(422);
    expect(await (await handleStudioTrashList(request({}, vault), ctx)).json()).toEqual({
      status: 'ok',
      items: [{ ...entry, label }],
      nextCursor: null,
    });
    expect(rpc).toHaveBeenCalledWith('luxy_studio_trash_list', {
      p_owner_id: ownerId,
      p_after_id: null,
      p_limit: 20,
    });
    rpc.mockResolvedValue({ status: 'ready', ...entry, label, envelope, digest, snapshot });
    expect(await (await handleStudioTrashRead(request({ trashId }, vault), ctx)).json()).toEqual({
      status: 'ready',
      ...entry,
      label,
      envelope,
    });
  });
  it('restaurar pasa el texto original al RPC y nunca registra el cuerpo de un fallo', async () => {
    const { ctx, rpc, error } = await fixture({ status: 'changed' });
    expect(
      (await handleStudioTrashRestore(request({ trashId, snapshot }, vault), ctx)).status,
    ).toBe(409);
    expect(rpc).toHaveBeenCalledWith('luxy_studio_trash_restore', {
      p_owner_id: ownerId,
      p_trash_id: trashId,
      p_snapshot: snapshot,
    });
    rpc.mockRejectedValue(new Error('datos personales de PostgreSQL'));
    const failure = await handleStudioTrashRestore(request({ trashId, snapshot }, vault), ctx);
    expect(failure.status).toBe(502);
    expect(await failure.text()).not.toContain('datos personales');
    expect(JSON.stringify(error.mock.calls)).not.toContain('datos personales');
  });
  it('una petición excesiva no toca la base y el cron usa su propia operación', async () => {
    const { ctx, rpc } = await fixture(0);
    const large = request({ trashId }, vault);
    large.headers.set('Content-Length', '5000');
    expect((await handleStudioTrashRead(large, ctx)).status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
    await purgeExpiredStudioTrash(ctx);
    expect(rpc).toHaveBeenCalledWith('luxy_studio_trash_purge');
  });
});
