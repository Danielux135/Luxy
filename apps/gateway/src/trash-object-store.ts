import type { GatewayConfig } from './env.js';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const keyFormat = new RegExp('^' + uuid + '/' + uuid + '/(0|[1-9][0-9]{0,4})-[a-f0-9]{64}$');

/** The bucket and its object names are independent of the active vault media store. */
export class TrashObjectStore {
  constructor(
    private readonly config: Pick<GatewayConfig, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  ) {}

  private request(key: string, method: string, body?: ArrayBuffer): Promise<Response> {
    if (!keyFormat.test(key)) throw new Error('Clave de archivo de papelera no válida');
    const token = this.config.SUPABASE_SERVICE_ROLE_KEY;
    const base = this.config.SUPABASE_URL.replace(/\/+$/, '');
    return fetch(base + '/storage/v1/object/luxy-private-trash/' + key, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        apikey: token,
        ...(body ? { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' } : {}),
      },
      body,
    });
  }

  async put(key: string, bytes: ArrayBuffer): Promise<void> {
    // The authorized key contains the verified hash of these exact bytes.
    const response = await this.request(key, 'POST', bytes);
    await response.body?.cancel();
    if (!response.ok) throw new Error('Falló la escritura del fragmento');
  }

  async get(key: string): Promise<Response> {
    const response = await this.request(key, 'GET');
    if (response.ok) return response;
    await response.body?.cancel();
    throw new Error('Falló la lectura del fragmento');
  }

  async remove(key: string): Promise<void> {
    const response = await this.request(key, 'DELETE');
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) throw new Error('Falló la limpieza del fragmento');
  }
}
