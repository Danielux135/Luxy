import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createDiagnostic } from './serve.mjs';

const origin = 'http://localhost:47832';
const host = new URL(origin).host;
const hash = (data: string | Buffer) => createHash('sha256').update(data).digest();
function fixture() {
  const handler = createDiagnostic(origin);
  async function call(
    url: string,
    body: unknown = {},
    overrides: { method?: string; headers?: Record<string, string> } = {},
  ) {
    const headers = { host, origin, 'content-type': 'application/json', ...overrides.headers };
    return new Promise<{ code: number; value: Record<string, unknown> }>((done) => {
      let code = 0;
      const request = {
        method: overrides.method ?? 'POST',
        url,
        headers,
        async *[Symbol.asyncIterator]() {
          yield Buffer.from(JSON.stringify(body));
        },
      };
      const response = {
        writeHead: (status: number) => {
          code = status;
        },
        end: (data: string) => done({ code, value: JSON.parse(data) }),
      };
      void handler(request, response);
    });
  }
  return call;
}
async function register(call: ReturnType<typeof fixture>) {
  const start = await call('/start');
  const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const id = randomBytes(16);
  // El diagnóstico lee la clave pública del getter SPKI del navegador y no acredita la atestación.
  const auth = Buffer.alloc(56 + id.length);
  hash('localhost').copy(auth);
  auth[32] = 0x45;
  auth.writeUInt16BE(id.length, 53);
  id.copy(auth, 55);
  const registration = {
    credentialId: id.toString('base64url'),
    spki: keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
    algorithm: -7,
    clientDataJSON: Buffer.from(
      JSON.stringify({ type: 'webauthn.create', origin, challenge: start.value.challenge }),
    ).toString('base64url'),
    authenticatorData: auth.toString('base64url'),
  };
  expect((await call('/register', registration)).code).toBe(200);
  expect((await call('/register', registration)).code).toBe(409);
  return { id: registration.credentialId, keys };
}
describe('diagnóstico local voluntario', () => {
  it('verifica una firma real, consume el reto, borra la identidad y sólo devuelve el resultado', async () => {
    const call = fixture();
    expect((await call('/challenge')).code).toBe(409);
    const { id, keys } = await register(call);
    const challenge = await call('/challenge');
    expect(challenge.value.credentialId).toBe(id);
    const client = Buffer.from(
      JSON.stringify({ type: 'webauthn.get', origin, challenge: challenge.value.challenge }),
    );
    const auth = Buffer.alloc(37);
    hash('localhost').copy(auth);
    auth[32] = 5;
    const sig = sign('sha256', Buffer.concat([auth, hash(client)]), keys.privateKey);
    const body = {
      id: challenge.value.id,
      assertion: {
        credentialId: id,
        authenticatorData: auth.toString('base64url'),
        clientDataJSON: client.toString('base64url'),
        signature: sig.toString('base64url'),
      },
    };
    expect(await call('/verify', body)).toEqual({ code: 200, value: { ok: true } });
    expect((await call('/verify', body)).code).toBe(400);
    await call('/clear');
    expect((await call('/challenge')).code).toBe(409);
  });
  it('sólo admite el origen y puerto locales y rechaza un alta sin reto', async () => {
    const call = fixture();
    expect((await call('/start', {}, { headers: { origin: 'http://127.0.0.1:47832' } })).code).toBe(
      403,
    );
    expect((await call('/start', {}, { headers: { host: 'localhost:47833' } })).code).toBe(403);
    expect((await call('/start', {}, { headers: { origin: '' } })).code).toBe(403);
    expect((await call('/register', {})).code).toBe(400);
    expect((await call('/challenge')).code).toBe(409);
  });
  it('la ruta de acceso remoto no existe en el diagnóstico', async () => {
    const call = fixture();
    expect((await call('/api/remote/signaling/ticket')).code).toBe(404);
  });
});
