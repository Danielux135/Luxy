import { createHash, createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IPC_INVOKE } from '../../shared/channels.js';

const handlers = vi.hoisted(() => new Map<string, (e: unknown, a: unknown) => Promise<unknown>>());
vi.mock('electron', () => ({
  app: {},
  dialog: {},
  safeStorage: {},
  shell: {},
  BrowserWindow: class {},
  ipcMain: {
    removeHandler: (k: string) => handlers.delete(k),
    handle: (k: string, fn: (e: unknown, a: unknown) => Promise<unknown>) => handlers.set(k, fn),
  },
}));
const { registerIpcHandlers } = await import('./handlers.js');
const conversationId = '55555555-5555-4555-8555-555555555555';
const args = { conversationId, projectAlias: null, confirmed: true };
const snapshot = JSON.stringify({
  version: 1,
  conversationId,
  jobs: [
    { created_at: '2026-10-01', metadata: { conversationId, conversationTitle: 'Título inédito' } },
  ],
  events: [{ message: 'Secreto de prueba' }],
});
const digest = createHash('sha256').update(snapshot).digest('hex');
const request = vi.fn<typeof fetch>();
const callbacks = new Set<() => void>();
let locked = false;
function listen(fn: () => void) {
  callbacks.add(fn);
  return () => callbacks.delete(fn);
}
beforeEach(() => {
  locked = false;
  callbacks.clear();
  request.mockReset();
  vi.stubGlobal('fetch', request);
  registerIpcHandlers({
    configStore: { load: () => ({ gatewayUrl: 'https://gateway.example' }) },
    secretStore: { get: () => 'machine' },
    vault: {
      onLock: listen,
      onUnlock: listen,
      subkeyFor: (_: string, context: string) =>
        createHmac('sha256', 'synthetic master').update(context).digest(),
    },
    accounts: {
      personalTrashToken: () => {
        if (locked) throw new Error('Privado bloqueado');
        return 'owner';
      },
    },
  } as unknown as Parameters<typeof registerIpcHandlers>[0]);
});
afterEach(() => vi.unstubAllGlobals());
function call(key: string, payload: unknown) {
  return handlers.get(key)!(null, payload);
}

it('confirma, sella, muestra la etiqueta solo al dueño y restablece exactamente el historial', async () => {
  let stored: Record<string, unknown> = {};
  request.mockImplementation(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe(
      path.startsWith('/api/studio/') ? 'Bearer machine' : 'Bearer owner',
    );
    if (path.endsWith('/prepare')) {
      expect(headers.get('X-Luxy-Vault-Session')).toBe('owner');
      return Response.json({ status: 'ready', snapshot, digest });
    }
    const receipt = {
      conversationId,
      deletedAt: '2026-11-01T00:00:00Z',
      expiresAt: '2026-11-08T00:00:00Z',
    };
    if (path.endsWith('/move')) {
      expect(init?.body).not.toMatch(/inédito|Secreto de prueba/);
      stored = { ...receipt, ...body };
      return Response.json({ ...stored, status: 'moved' });
    }
    if (path === '/api/vault/trash/list')
      return Response.json({ status: 'ok', items: [], nextCursor: null });
    if (path.endsWith('/list'))
      return Response.json({ status: 'ok', items: [stored], nextCursor: null });
    if (path.endsWith('/read')) return Response.json({ ...stored, status: 'ready' });
    expect(path).toBe('/api/vault/studio-trash/restore');
    expect(body.snapshot).toBe(snapshot);
    return Response.json({ status: 'restored', conversationId });
  });
  expect(await call(IPC_INVOKE.studioConversationDelete, args)).toEqual({
    ok: true,
    value: { deleted: true },
  });
  expect(await call(IPC_INVOKE.studioTrashList, { cursor: null })).toMatchObject({
    ok: true,
    value: { items: [{ id: stored.trashId, title: 'Título inédito' }] },
  });
  expect(
    await call(IPC_INVOKE.studioTrashRestore, { conversationId: stored.trashId, confirmed: true }),
  ).toMatchObject({ ok: true, value: { restored: true } });
});

it('conserva el original si falta la confirmación, el dueño, la integridad o una sesión continua', async () => {
  expect(
    await call(IPC_INVOKE.studioConversationDelete, { ...args, confirmed: false }),
  ).toMatchObject({ ok: false });
  locked = true;
  expect(await call(IPC_INVOKE.studioConversationDelete, args)).toMatchObject({ ok: false });
  expect(request).not.toHaveBeenCalled();
  locked = false;
  request.mockResolvedValueOnce(
    Response.json({ status: 'ready', snapshot, digest: '0'.repeat(64) }),
  );
  expect(await call(IPC_INVOKE.studioConversationDelete, args)).toMatchObject({ ok: false });
  request.mockImplementationOnce(async () => {
    for (const cancel of callbacks) cancel();
    return Response.json({ status: 'ready', snapshot, digest });
  });
  expect(await call(IPC_INVOKE.studioConversationDelete, args)).toMatchObject({ ok: false });
  expect(request.mock.calls.map(([url]) => String(url))).toEqual(
    Array(2).fill('https://gateway.example/api/studio/trash/prepare'),
  );
});
