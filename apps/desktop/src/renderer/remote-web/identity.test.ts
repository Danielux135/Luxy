import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetPairing, loadCurrentRememberedAccess, loadPairing, loadVideoPreferences, rememberDeviceKey, setRememberedFactor, rememberedAccess, savePairing, saveVideoPreferences, viewerIdentity } from './store.js';
import { inMemoryIdb } from './viewer-store-fixture.js';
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
    expect(rememberedAccess(saved, gateway, origin, peer.publicKey)?.factor).toEqual(factor);
    expect((await loadCurrentRememberedAccess(saved, gateway, origin, peer.publicKey))?.factor).toEqual(factor);
    expect(rememberedAccess(saved, gateway, 'otro-origen', peer.publicKey)).toBeUndefined();
    expect(rememberedAccess(saved, 'otro-gateway', origin, peer.publicKey)).toBeUndefined();
    expect(rememberedAccess(saved, gateway, origin, 'otro-visor')).toBeUndefined();
    for (const key of ['hostId','deviceId','hostKey']) {
      expect(rememberedAccess({ ...saved, [key]: 'otro' }, gateway, origin, peer.publicKey)).toBeUndefined();
    }
    expect(await setRememberedFactor(pair, gateway, origin, peer.publicKey, null)).toBeUndefined();
    expect(await setRememberedFactor(saved, gateway, origin, peer.publicKey, null)).toEqual(pair);
    expect(await loadCurrentRememberedAccess(saved, gateway, origin, peer.publicKey)).toBeUndefined();
    await forgetPairing(gateway);
    expect(await setRememberedFactor(pair, gateway, origin, peer.publicKey, factor)).toBeUndefined();
    expect(await loadPairing(gateway)).toBeNull();
    expect(await loadCurrentRememberedAccess(saved, gateway, origin, peer.publicKey)).toBeUndefined();
  });
  it('recuerda la reconexión sólo-clave (sin Hello) y la distingue de olvidar y del factor Hello', async () => {
    vi.stubGlobal('indexedDB', inMemoryIdb());
    const gateway = 'https://gateway.test', origin = 'http://localhost:47831';
    const peer = await viewerIdentity(gateway);
    const pair = { hostId: crypto.randomUUID(), deviceId: crypto.randomUUID(), name: 'Casa', hostKey: peer.publicKey };
    await savePairing(gateway, pair);
    expect(await rememberDeviceKey(pair, gateway, origin, 'otra-clave')).toBeUndefined();
    const saved = await rememberDeviceKey(pair, gateway, origin, peer.publicKey);
    if (!saved) throw new Error('El alta sólo-clave debía guardar el acceso.');
    expect(rememberedAccess(saved, gateway, origin, peer.publicKey)).toEqual({ factor: null });
    expect(await loadCurrentRememberedAccess(saved, gateway, origin, peer.publicKey)).toEqual({ factor: null });
    expect(rememberedAccess(saved, gateway, 'otro-origen', peer.publicKey)).toBeUndefined();
    expect(rememberedAccess(saved, gateway, origin, 'otro-visor')).toBeUndefined();
    expect(await setRememberedFactor(saved, gateway, origin, peer.publicKey, null)).toEqual(pair);
    expect(await loadCurrentRememberedAccess(saved, gateway, origin, peer.publicKey)).toBeUndefined();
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
