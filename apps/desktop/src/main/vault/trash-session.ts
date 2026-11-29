import { z } from 'zod';
import type { TrashOwnerCheck } from '../../shared/trash-access.js';
import type { VaultAccountManager } from './account-manager.js';
import { VaultError, type VaultService } from './vault-service.js';

export interface TrashContext {
  gatewayUrl: string;
  vault: Pick<VaultService, 'subkeyFor' | 'onLock' | 'onUnlock'>;
  accounts: Pick<VaultAccountManager, 'personalTrashToken'>;
  machineToken: () => string;
}

export interface TrashSession {
  check(): void;
  post(path: string, body: unknown): Promise<unknown>;
  upload(path: string, bytes: Uint8Array): Promise<void>;
  download(path: string, expectedSize: number): Promise<Uint8Array>;
}

export async function checkTrashOwner(context: () => TrashContext): Promise<TrashOwnerCheck> {
  try {
    await withTrashSession(context(), async ({ post }) => {
      const reply = await post('/api/vault/studio-trash/list', { limit: 1 });
      z.object({ status: z.literal('ok') }).parse(reply);
    });
    return { owner: true };
  } catch (error) {
    return { owner: false, reason: error instanceof VaultError ? error.trashIssue ?? 'service' : 'service',
      message: error instanceof VaultError ? error.message : 'No se pudo comprobar el acceso al servicio de papelera. Comprueba la conexión y vuelve a intentarlo.' };
  }
}

export async function withTrashSession<T>(
  context: TrashContext,
  work: (session: TrashSession) => Promise<T>,
): Promise<T> {
  const token = context.accounts.personalTrashToken();
  const controller = new AbortController();
  const cancel = (): void => controller.abort();
  const releaseLock = context.vault.onLock(cancel);
  const releaseUnlock = context.vault.onUnlock(cancel);
  const check = (): void => {
    if (controller.signal.aborted || context.accounts.personalTrashToken() !== token) {
      throw new VaultError('La sesión de Privado ha cambiado. Vuelve a abrir la papelera.');
    }
  };
  const request = async (
    path: string,
    method: string,
    body?: BodyInit,
    mime?: string,
  ): Promise<Response> => {
    check();
    const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
    if (mime) headers['Content-Type'] = mime;
    if (path.startsWith('/api/studio/')) {
      headers.Authorization = 'Bearer ' + context.machineToken();
      headers['X-Luxy-Vault-Session'] = token;
    }
    const send = () =>
      fetch(context.gatewayUrl.replace(/\/+$/, '') + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]),
      });
    // Un corte de red puede perder el acuse de un commit que el servicio ya aplicó.
    // Repetir el mismo identificador y exactamente el mismo cuerpo es idempotente.
    let response: Response | undefined;
    try {
      response = await send();
    } catch {
      check();
    }
    if (!response || [502, 503, 504].includes(response.status)) {
      await response?.body?.cancel();
      check();
      response = await send();
    }
    check();
    if (!response.ok) {
      const reason = z
        .object({ error: z.string().min(1).max(400) })
        .safeParse(await response.json().catch(() => null));
      throw new VaultError(
        reason.success ? reason.data.error : 'No se pudo completar la operación de la papelera.',
        null,
        response.status === 401 ? 'session' : response.status === 403 ? 'forbidden' : 'service',
      );
    }
    return response;
  };
  try {
    const result = await work({
      check,
      post: async (path, data) => {
        const response = await request(path, 'POST', JSON.stringify(data), 'application/json');
        const json: unknown = await response.json();
        check();
        return json;
      },
      upload: async (path, bytes) => {
        const response = await request(
          path,
          'PUT',
          new Uint8Array(bytes),
          'application/octet-stream',
        );
        z.object({ status: z.literal('ok') }).parse(await response.json());
        check();
      },
      download: async (path, expectedSize) => {
        const response = await request(path, 'GET');
        const reader = response.body?.getReader();
        if (!reader) throw new VaultError('Faltan los datos del archivo.');
        const bytes = new Uint8Array(expectedSize);
        let offset = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            check();
            if (done) break;
            if (offset + value.length > expectedSize)
              throw new VaultError('El tamaño del archivo no coincide.');
            bytes.set(value, offset);
            offset += value.length;
          }
        } finally {
          await reader.cancel().catch(() => undefined);
        }
        if (offset !== expectedSize) throw new VaultError('El archivo está incompleto.');
        return bytes;
      },
    });
    check();
    return result;
  } finally {
    releaseLock();
    releaseUnlock();
  }
}
