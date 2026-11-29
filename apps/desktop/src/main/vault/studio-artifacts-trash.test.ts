import { createHash, createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { StudioTrash } from './studio-trash.js';
import { ContentTrash, type RestoreContent } from './content-trash.js';
import type { TrashContext } from './trash-session.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('mueve un documento completo con el hilo y lo entrega en el segundo dispositivo al recuperar el hilo', async () => {
  const root = await mkdtemp(join(tmpdir(), 'luxy-studio-doc-'));
  try {
    const first = join(root, 'primero'),
      second = join(root, 'segundo');
    const conversationId = '33333333-3333-4333-8333-333333333333';
    const jobId = '55555555-5555-4555-8555-555555555555';
    const itemId = '88888888-8888-4888-8888-888888888888';
    const bytes = Buffer.from('Documento completo, incluida la parte que se truncó en pantalla.');
    const fileName = 'informe.md';
    const at = '2026-11-01T00:00:00Z';
    const expiresAt = '2026-11-08T00:00:00Z';
    const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
    const artifact = {
      fileName,
      bytes: bytes.length,
      kind: 'md',
      sha256: sha(bytes),
      createdAt: at,
    };
    const snapshot = JSON.stringify({
      version: 1,
      conversationId,
      jobs: [
        {
          id: jobId,
          created_at: at,
          metadata: { conversationId, conversationTitle: 'Estudio', artifact },
        },
      ],
    });
    await mkdir(join(first, jobId), { recursive: true });
    await writeFile(join(first, jobId, fileName), bytes);
    let documents: unknown;
    let saved: Buffer[] = [];
    let row: Record<string, unknown> = {};
    const access: TrashContext = {
      gatewayUrl: 'https://gw.example',
      accounts: { personalTrashToken: () => 'owner' },
      machineToken: () => 'machine',
      vault: {
        onLock: () => () => undefined,
        onUnlock: () => () => undefined,
        subkeyFor: (_, ctx) =>
          createHmac('sha256', 'owner')
            .update(ctx ?? '')
            .digest(),
      },
    };
    vi.spyOn(ContentTrash.prototype, 'saveWithReceipt').mockImplementation(
      async (_kind, _title, manifest, blobs) => {
        documents = manifest;
        saved = [...(blobs ?? [])];
        return { itemId, expiresAt };
      },
    );
    vi.spyOn(ContentTrash.prototype, 'restore').mockImplementation(
      async (id: string, restore: RestoreContent) => {
        expect(id).toBe(itemId);
        await restore('studio-artifacts', documents, saved, () => undefined);
      },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        switch (String(url).split('/').at(-1)) {
          case 'prepare':
            return Response.json({ status: 'ready', snapshot, digest: sha(snapshot) });
          case 'move':
            row = { ...body, deletedAt: at, expiresAt };
            return Response.json({ ...row, status: 'moved' });
          case 'read':
            return Response.json({ ...row, status: 'ready' });
          case 'restore':
            expect(body.snapshot).toBe(snapshot);
            return Response.json({ status: 'restored', conversationId });
          default:
            throw new Error(String(url));
        }
      }),
    );
    const original = new StudioTrash(access, first);
    const receiver = new StudioTrash(access, second);
    await original.move({ conversationId, projectAlias: null, confirmed: true });
    expect(existsSync(join(first, jobId, fileName))).toBe(false);
    await receiver.restore(String(row.trashId));
    expect(await readFile(join(second, jobId, fileName))).toEqual(bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
