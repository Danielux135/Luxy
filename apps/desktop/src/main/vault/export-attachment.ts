import { basename } from 'node:path';
import { writeFileSync } from 'node:fs';
import type { VaultService } from './vault-service.js';
import { VaultError } from './vault-service.js';
import type { PrivateMediaStore } from './media-store.js';

export async function exportVaultAttachment(
  vault: VaultService,
  store: PrivateMediaStore,
  conversationId: string,
  mediaId: string,
  choosePath: (name: string) => Promise<string | null>,
): Promise<{ saved: boolean }> {
  return saveVaultBytes(
    vault,
    choosePath,
    async () => {
      const row = (await store.list(vault, conversationId)).find(
        (item) => item.mediaId === mediaId,
      );
      if (!row) throw new VaultError('El archivo ya no está en esta conversación.');
      return row.metadata.displayName || 'archivo';
    },
    async () => (await store.read(vault, conversationId, mediaId)).bytes,
  );
}

export async function saveVaultBytes(
  vault: VaultService,
  choosePath: (name: string) => Promise<string | null>,
  getName: () => Promise<string>,
  readBytes: () => Promise<Uint8Array>,
  checkSession: () => void = () => undefined,
): Promise<{ saved: boolean }> {
  let valid = true;
  const cancel = (): void => {
    valid = false;
  };
  const onLock = vault.onLock(cancel);
  const onUnlock = vault.onUnlock(cancel);
  const check = (): void => {
    checkSession();
    if (!valid || !vault.isUnlocked())
      throw new VaultError('La bóveda se ha cerrado o ha cambiado de sesión.');
  };
  try {
    check();
    const name = await getName();
    check();
    const suggested = basename(name).replace(/[<>:"/\\|?*]/g, '_');
    const destination = await choosePath(
      suggested === '.' || suggested === '..' ? 'archivo' : suggested,
    );
    if (destination === null) return { saved: false };
    check();
    const bytes = await readBytes();
    try {
      check();
      writeFileSync(destination, bytes, { flush: true, mode: 0o600 });
      return { saved: true };
    } finally {
      bytes.fill(0);
    }
  } finally {
    onLock();
    onUnlock();
  }
}
