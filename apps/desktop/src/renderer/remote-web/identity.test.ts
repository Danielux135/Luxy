import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetPairing, loadPairing, savePairing, viewerIdentity } from './store.js';

function inMemoryIdb() {
  const data = new Map<string, unknown>();
  const db = {
    close() {},
    transaction() {
      const tx = {
        oncomplete: () => {},
        onabort: () => {},
        objectStore: () => ({
          get: (key: string) => ({ result: data.get(key) }),
          add: (item: unknown, key: string) => {
            if (data.has(key)) throw new Error('ConstraintError');
            data.set(key, structuredClone(item));
            return { result: key };
          },
          delete: (key: string) => {
            data.delete(key);
            return { result: undefined };
          },
        }),
      };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    },
  };
  return {
    open: () => {
      const request = { result: db, onsuccess: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
}
afterEach(() => vi.unstubAllGlobals());

describe('identidad del visor', () => {
  it('mantiene una privada P-256 no extraíble y reutiliza la misma clave por gateway', async () => {
    vi.stubGlobal('indexedDB', inMemoryIdb());
    const key = await viewerIdentity('https://uno.test');
    const next = await viewerIdentity('https://uno.test');
    expect(key.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('jwk', key.privateKey)).rejects.toThrow();
    expect(next.publicKey).toBe(key.publicKey);
    expect((await viewerIdentity('https://dos.test')).publicKey).not.toBe(key.publicKey);
  });
  it('impide sustituir un pin y al olvidar elimina la identidad vinculada', async () => {
    vi.stubGlobal('indexedDB', inMemoryIdb());
    const gateway = 'https://uno.test';
    const key = await viewerIdentity(gateway);
    const pair = {
      deviceId: crypto.randomUUID(),
      hostId: crypto.randomUUID(),
      hostKey: key.publicKey,
      name: 'Casa',
    };
    await savePairing(gateway, pair);
    await expect(savePairing(gateway, { ...pair, name: 'Otro' })).rejects.toThrow();
    expect(await loadPairing(gateway)).toEqual(pair);
    await forgetPairing(gateway);
    expect(await loadPairing(gateway)).toBeNull();
    expect((await viewerIdentity(gateway)).publicKey).not.toBe(key.publicKey);
  });
});
