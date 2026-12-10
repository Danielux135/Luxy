import { toBase64Url } from '@luxy/remote-crypto';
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
  await record('readwrite', (s) => s.add(pairingSchema.parse(pairing), 'pair:' + gateway));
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
