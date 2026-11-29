import { createHash, createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { ContentTrash } from './content-trash.js';
import type { TrashContext } from './trash-session.js';

function device(master: string): TrashContext {
  return {
    gatewayUrl: 'https://gateway.example',
    accounts: { personalTrashToken: () => 'owner' },
    machineToken: () => {
      throw new Error('La papelera no usa identidad de equipo');
    },
    vault: {
      onLock: () => () => undefined,
      onUnlock: () => () => undefined,
      subkeyFor: (_, context) =>
        createHmac('sha256', master)
          .update(context ?? '')
          .digest(),
    },
  };
}
function server() {
  let stored: Record<string, unknown> = {};
  let restored = false;
  const chunks = new Map<string, Uint8Array>();
  const jsonBodies: string[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer owner');
    const name = url.pathname.split('/').at(-1)!;
    if (url.pathname.includes('/chunks/')) {
      if (init?.method === 'PUT') {
        chunks.set(name, new Uint8Array(init.body as Uint8Array));
        return Response.json({ status: 'ok' });
      }
      return new Response(new Uint8Array(chunks.get(name)!));
    }
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    jsonBodies.push(String(init?.body));
    const receipt = {
      itemId: stored.itemId,
      deletedAt: '2026-11-01T00:00:00Z',
      expiresAt: '2099-11-08T00:00:00Z',
    };
    switch (name) {
      case 'begin':
        stored = body;
        return Response.json({ status: 'staging', itemId: body.itemId });
      case 'commit':
        return Response.json({ ...receipt, status: 'ready' });
      case 'list':
        return Response.json({
          status: 'ok',
          items: [{ ...receipt, label: stored.label }],
          nextCursor: null,
        });
      case 'read':
        return Response.json({ ...stored, ...receipt, status: 'ready' });
      case 'restored':
        expect(createHash('sha256').update(String(body.restoreProof)).digest('hex')).toBe(
          stored.restoreHash,
        );
        restored = true;
        return Response.json({ status: 'restored', itemId: stored.itemId });
      default:
        throw new Error(name);
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, chunks, jsonBodies, restored: () => restored };
}
afterEach(() => vi.unstubAllGlobals());
it('impide escribir al terminar el plazo mientras el usuario elige destino', async () => {
  const fixture = server();
  const trash = new ContentTrash(device('owner'));
  const id = await trash.save('sample', 'Archivo', {});
  const write = vi.fn();
  const clock = vi.spyOn(Date, 'now');
  try {
    await expect(
      trash.restore(id, async (_kind, _metadata, _bytes, checkLive) => {
        clock.mockReturnValue(Date.parse('2099-11-08T00:00:00Z'));
        checkLive();
        write();
      }),
    ).rejects.toThrow('plazo');
    expect(write).not.toHaveBeenCalled();
    expect(fixture.restored()).toBe(false);
  } finally {
    clock.mockRestore();
  }
});
it('recupera vídeo de varios fragmentos, imagen, archivo vacío y metadatos en otro PC con la misma llave', async () => {
  const fixture = server();
  const sender = new ContentTrash(device('cuenta A'));
  const video = Buffer.alloc(4 * 1024 * 1024 + 3000, 171);
  const photo = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const details = { name: 'Vacaciones privadas', album: 'Fotos del viaje' };
  const id = await sender.save('sample-media', details.name, details, [
    video,
    photo,
    Buffer.alloc(0),
  ]);
  expect(fixture.chunks.size).toBe(4);
  for (const body of fixture.jsonBodies)
    expect(body).not.toMatch(/Vacaciones privadas|sample-media|Fotos del viaje/);
  expect(Buffer.from(fixture.chunks.get('2')!).includes(video.subarray(0, 64))).toBe(false);
  const receiver = new ContentTrash(device('cuenta A'));
  expect((await receiver.list(null)).items[0]).toMatchObject({
    title: details.name,
    id,
    kind: 'sample-media',
  });
  const apply = vi.fn(async (kind: string, manifest: unknown, files: Buffer[]) => {
    expect(kind).toBe('sample-media');
    expect(manifest).toEqual(details);
    expect(files).toHaveLength(3);
    expect(files[0]?.equals(video)).toBe(true);
    expect(files[1]?.equals(photo)).toBe(true);
    expect(files[2]).toHaveLength(0);
    expect(fixture.restored()).toBe(false);
  });
  await receiver.restore(id, apply);
  expect(apply).toHaveBeenCalledOnce();
  expect(fixture.restored()).toBe(true);
});
it('un fragmento alterado, otra llave o un fallo al escribir conservan la copia y nunca confirman la restauración', async () => {
  const fixture = server();
  const trash = new ContentTrash(device('owner key'));
  const id = await trash.save('sample', 'Archivo privado', { name: 'documento' }, [
    Buffer.from('original'),
  ]);
  const wrong = new ContentTrash(device('other key'));
  await expect(wrong.list(null)).rejects.toThrow();
  await expect(wrong.restore(id, vi.fn())).rejects.toThrow();
  await expect(
    trash.restore(id, async () => {
      throw new Error('disco lleno');
    }),
  ).rejects.toThrow('disco lleno');
  fixture.chunks.get('1')!.fill(0);
  const apply = vi.fn();
  await expect(trash.restore(id, apply)).rejects.toThrow('dañado');
  expect(apply).not.toHaveBeenCalled();
  expect(fixture.restored()).toBe(false);
});

it('repite el mismo commit cuando se pierde la confirmación en la red', async () => {
  const fixture = server();
  let lost = true;
  vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    const response = await fixture.fetchMock(url, init);
    if (String(url).endsWith('/commit') && lost) {
      lost = false;
      throw new TypeError('conexión interrumpida tras confirmar');
    }
    return response;
  });
  const id = await new ContentTrash(device('owner')).save('sample', 'Archivo', {});
  const commits = fixture.fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/commit'));
  expect(commits.map(([, init]) => init?.body)).toEqual([
    JSON.stringify({ itemId: id }),
    JSON.stringify({ itemId: id }),
  ]);
});
