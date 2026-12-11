import { toBase64Url } from '@luxy/remote-crypto';
import { remoteAccessFactorSchema, type RemoteAccessFactor } from '@luxy/remote-protocol';
import { z } from 'zod';
import { videoPreferencesSchema, type VideoPreferences } from './video-settings.js';

export interface ViewerIdentity {
  privateKey: CryptoKey;
  publicKey: string;
}

export const pairingSchema = z.object({
  hostId: z.string().uuid(),
  deviceId: z.string().uuid(),
  hostKey: z.string().min(84).max(90),
  name: z.string().min(1).max(64),
  remembered: z.object({
    factor: remoteAccessFactorSchema,
    gateway: z.string(), origin: z.string(), hostId: z.string(), deviceId: z.string(),
    hostKey: z.string(), peerKey: z.string(),
  }).optional().catch(undefined),
});
export type Pairing = z.infer<typeof pairingSchema>;

async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('luxy-remote-viewer', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('settings');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function record<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('settings', mode);
      const request = operation(tx.objectStore('settings'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function viewerIdentity(gateway: string): Promise<ViewerIdentity> {
  const key = 'identity:' + gateway;
  const read = () => record<ViewerIdentity | undefined>('readonly', (s) => s.get(key));
  const existing = await read();
  if (existing) return existing;
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const publicKey = toBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)),
  );
  const generated = { privateKey: keys.privateKey, publicKey };
  try {
    await record('readwrite', (s) => s.add(generated, key));
    return generated;
  } catch (error) {
    // Otra pestaña pudo completar el alta mientras se generaba la identidad.
    const winner = await read();
    if (winner) return winner;
    throw error;
  }
}

export async function loadPairing(gateway: string): Promise<Pairing | null> {
  const value: unknown = await record('readonly', (s) => s.get('pair:' + gateway));
  return value === undefined ? null : pairingSchema.parse(value);
}

export async function savePairing(gateway: string, pairing: Pairing): Promise<void> {
  const fresh = pairingSchema.parse(pairing);
  delete fresh.remembered;
  await record('readwrite', (s) => s.add(fresh, 'pair:' + gateway));
}

export function rememberedFactor(pair: Pairing, gateway: string, origin: string, peerKey: string) {
  const saved = pair.remembered;
  return saved && saved.gateway === gateway && saved.origin === origin && saved.hostId === pair.hostId &&
    saved.deviceId === pair.deviceId && saved.hostKey === pair.hostKey && saved.peerKey === peerKey
    ? saved.factor : undefined;
}

function samePair(a: Pairing, b: Pairing) {
  return a.hostId === b.hostId && a.deviceId === b.deviceId && a.hostKey === b.hostKey;
}

function sameFactor(a?: RemoteAccessFactor, b?: RemoteAccessFactor) {
  return a?.credentialId === b?.credentialId && a?.spki === b?.spki;
}

/** Una ventana antigua sólo puede reanudar el factor que sigue guardado para su par. */
export async function loadCurrentRememberedFactor(pair: Pairing, gateway: string, origin: string, peerKey: string) {
  const expected = rememberedFactor(pair, gateway, origin, peerKey);
  if (!expected) return;
  let ownsIdentity = false;
  const stored: unknown = await record('readonly', store => {
    const identity = store.get('identity:' + gateway);
    identity.onsuccess = () => { ownsIdentity = identity.result?.publicKey === peerKey; };
    return store.get('pair:' + gateway);
  });
  const saved = pairingSchema.safeParse(stored);
  if (!ownsIdentity || !saved.success || !samePair(saved.data, pair)) return;
  const current = rememberedFactor(saved.data, gateway, origin, peerKey);
  return sameFactor(current, expected) ? current : undefined;
}

/** Guarda la parte pública sólo si el par y su identidad todavía existen en la misma transacción. */
export async function setRememberedFactor(pair: Pairing, gateway: string, origin: string, peerKey: string, factor: RemoteAccessFactor | null) {
  const remembered = factor ? { factor: remoteAccessFactorSchema.parse(factor), gateway, origin,
    hostId: pair.hostId, deviceId: pair.deviceId, hostKey: pair.hostKey, peerKey } : undefined;
  let updated: Pairing | undefined;
  await record('readwrite', store => {
    const key = 'pair:' + gateway;
    const current = store.get(key);
    current.onsuccess = () => {
      const saved = pairingSchema.safeParse(current.result);
      if (!saved.success || !samePair(saved.data, pair)) return;
      const previous = rememberedFactor(pair, gateway, origin, peerKey);
      const present = rememberedFactor(saved.data, gateway, origin, peerKey);
      if (!sameFactor(present, previous)) return;
      const identity = store.get('identity:' + gateway);
      identity.onsuccess = () => {
        if (identity.result?.publicKey !== peerKey) return;
        updated = { ...saved.data, remembered };
        if (!remembered) delete updated.remembered;
        store.put(updated, key);
      };
    };
    return current;
  });
  return updated;
}

const videoKey = (gateway: string, hostId: string) => 'video:' + gateway + ':' + hostId;

export async function loadVideoPreferences(gateway: string, hostId: string): Promise<VideoPreferences> {
  const raw: unknown = await record('readonly', s => s.get(videoKey(gateway, hostId)));
  const parsed = videoPreferencesSchema.safeParse(raw);
  return parsed.success ? parsed.data : { selected: { preset: 'auto' } };
}

export async function saveVideoPreferences(gateway: string, hostId: string, value: VideoPreferences): Promise<void> {
  const preferences = videoPreferencesSchema.parse(value);
  await record('readwrite', s => s.put(preferences, videoKey(gateway, hostId)));
}

export async function forgetPairing(gateway: string, hostId?: string): Promise<void> {
  await record('readwrite', (s) => {
    s.delete('identity:' + gateway);
    if (hostId) s.delete(videoKey(gateway, hostId));
    return s.delete('pair:' + gateway);
  });
}
