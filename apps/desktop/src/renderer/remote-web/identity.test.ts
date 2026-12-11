import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetPairing, loadPairing, loadVideoPreferences, setRememberedFactor, rememberedFactor, savePairing, saveVideoPreferences, viewerIdentity } from './store.js';

function inMemoryIdb() {
  const data = new Map<string, unknown>();
  const db = {
    close() {},
    transaction() {
      const tx = {
        oncomplete: () => {},
        onabort: () => {},
        objectStore: () => ({
          get: (key: string) => {
            const read = { result: data.get(key), onsuccess: () => {} };
            queueMicrotask(() => read.onsuccess());
            return read;
          },
          put: (item: unknown, key: string) => {
            data.set(key, structuredClone(item));
            return { result: key };
          },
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
      setTimeout(() => tx.oncomplete(), 0);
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
  it('vincula el factor público al par y los dos orígenes, y no resucita un par olvidado', async () => {
    vi.stubGlobal('indexedDB', inMemoryIdb());
    const gateway = 'https://gateway.test', origin = 'http://localhost:47831';
    const peer = await viewerIdentity(gateway);
    const pair = { hostId: crypto.randomUUID(), deviceId: crypto.randomUUID(), name: 'Casa', hostKey: peer.publicKey };
    const factor = { credentialId: 'AQID', spki: 'BAUG' };
    await savePairing(gateway, { ...pair, remembered: { ...pair, factor, peerKey: peer.publicKey, gateway, origin } });
    expect((await loadPairing(gateway))?.remembered).toBeUndefined();
    expect(await setRememberedFactor(pair, gateway, origin, 'otra-clave', factor)).toBeUndefined();
    expect(await setRememberedFactor(pair, gateway, origin, peer.publicKey, factor)).toBeDefined();
    const saved = (await loadPairing(gateway))!;
    expect(rememberedFactor(saved, gateway, origin, peer.publicKey)).toEqual(factor);
    expect(rememberedFactor(saved, gateway, 'otro-origen', peer.publicKey)).toBeUndefined();
    expect(rememberedFactor(saved, 'otro-gateway', origin, peer.publicKey)).toBeUndefined();
    expect(rememberedFactor(saved, gateway, origin, 'otro-visor')).toBeUndefined();
    for (const key of ['hostId','deviceId','hostKey']) {
      expect(rememberedFactor({ ...saved, [key]: 'otro' }, gateway, origin, peer.publicKey)).toBeUndefined();
    }
    expect(await setRememberedFactor(pair, gateway, origin, peer.publicKey, null)).toBeUndefined();
    expect(await setRememberedFactor(saved, gateway, origin, peer.publicKey, null)).toEqual(pair);
    await forgetPairing(gateway);
    expect(await setRememberedFactor(pair, gateway, origin, peer.publicKey, factor)).toBeUndefined();
    expect(await loadPairing(gateway)).toBeNull();
  });
  it('mantiene el perfil por pareja y lo elimina con el equipo olvidado', async () => {
    vi.stubGlobal('indexedDB', inMemoryIdb());
    const stored = { selected: { preset: 'saver' }, custom: { preset: 'custom', maxFps: 144, codec: 'vp8' } } as const;
    await saveVideoPreferences('gateway', 'a', stored);
    await saveVideoPreferences('gateway', 'b', { selected: { preset: 'balanced' } });
    expect(await loadVideoPreferences('gateway', 'a')).toEqual(stored);
    expect(await loadVideoPreferences('otro-gateway', 'a')).toEqual({ selected: { preset: 'auto' } });
    await forgetPairing('gateway', 'a');
    expect(await loadVideoPreferences('gateway', 'a')).toEqual({ selected: { preset: 'auto' } });
    expect(await loadVideoPreferences('gateway', 'b')).toEqual({ selected: { preset: 'balanced' } });
  });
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
