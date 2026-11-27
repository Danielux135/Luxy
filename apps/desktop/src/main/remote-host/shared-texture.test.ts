import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebFrameMain } from 'electron';
import type { NativeTexture } from './native-frame-reader.js';
const api = vi.hoisted(() => ({ close: vi.fn(), send: vi.fn(), imported: vi.fn(),
  open: vi.fn(), duplicate: vi.fn(), release: vi.fn() }));
vi.mock('electron', () => ({ sharedTexture: { sendSharedTexture: api.send, importSharedTexture: api.imported } }));
vi.mock('koffi', () => ({ default: { load: () => ({ func: (decl: string) =>
  decl.includes('OpenProcess') ? api.open : decl.includes('DuplicateHandle') ? api.duplicate : api.close }) } }));

import { deliverTexture } from './shared-texture.js';
const owner = {} as WebFrameMain;
function frame(): NativeTexture { return { kind: 'native-texture', width: 1920, height: 1080,
  childPid: 1, handle: 5n, timestamp: 100000, release: vi.fn() }; }
beforeEach(() => {
  vi.resetAllMocks();
  api.open.mockReturnValue(1);
  api.duplicate.mockImplementation((_p, _source, _target, out) => { out[0] = 2; return 1; });
  api.imported.mockReturnValue({ release: api.release });
});
describe('envío de una textura del capturador', () => {
  it('una autorización vencida impide incluso abrir el proceso hijo', async () => {
    const f = frame();
    expect(await deliverTexture(f, owner, () => false)).toBe(false);
    expect(api.open).not.toHaveBeenCalled();
    expect(f.release).toHaveBeenCalledOnce();
  });
  it('revalida la autorización justo antes de entregar la textura al renderer', async () => {
    const f = frame();
    const allowed = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    expect(await deliverTexture(f, owner, allowed)).toBe(false);
    expect(api.send).not.toHaveBeenCalled();
    expect(api.release).toHaveBeenCalledOnce();
    expect(api.close.mock.calls).toEqual([[1], [2]]);
  });
  it('revocar durante la entrega impide que el preload publique el fotograma', async () => {
    const f = frame();
    let allowed = true;
    api.send.mockImplementation(async () => { allowed = false; });
    expect(await deliverTexture(f, owner, () => allowed)).toBe(false);
    expect(api.send).toHaveBeenCalledOnce();
    expect(api.release).toHaveBeenCalledOnce();
    expect(f.release).not.toHaveBeenCalled();
    const { allReferencesReleased } = api.imported.mock.calls[0]![0];
    allReferencesReleased();
    expect(f.release).toHaveBeenCalledOnce();
  });
  it('un import fallido cierra los handles y devuelve el slot al productor', async () => {
    const f = frame();
    api.imported.mockImplementation(() => { throw new Error('fixture'); });
    await expect(deliverTexture(f, owner, () => true)).rejects.toThrow('gpu_import');
    expect(api.close.mock.calls).toEqual([[1], [2]]);
    expect(f.release).toHaveBeenCalledOnce();
    expect(api.send).not.toHaveBeenCalled();
  });
});
