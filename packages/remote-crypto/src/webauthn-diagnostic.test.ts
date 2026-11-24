import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WebAuthnDiagnostic } from './webauthn-diagnostic.js';

const origin = 'http://localhost:47832';
const scope = {
  host: randomUUID(),
  controller: randomUUID(),
  session: randomUUID(),
  action: 'diagnosticar-autenticador',
};
const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pin = {
  credentialId: 'bG9jYWw',
  spki: keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
};
const hash = (s: string | Buffer) => createHash('sha256').update(s).digest();
interface Options {
  origin?: string;
  rp?: string;
  flags?: number;
  type?: string;
  cross?: boolean;
  challenge?: string;
  differentKey?: boolean;
}
function vector(challenge: string, opts: Options = {}) {
  const client = Buffer.from(
    JSON.stringify({
      type: opts.type ?? 'webauthn.get',
      challenge: opts.challenge ?? challenge,
      origin: opts.origin ?? origin,
      crossOrigin: opts.cross ?? false,
    }),
  );
  const auth = Buffer.alloc(37);
  hash(opts.rp ?? 'localhost').copy(auth);
  auth[32] = opts.flags ?? 5;
  auth.writeUInt32BE(1, 33);
  const signer = opts.differentKey
    ? generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey
    : keys.privateKey;
  const signature = sign('sha256', Buffer.concat([auth, hash(client)]), signer);
  return {
    credentialId: pin.credentialId,
    clientDataJSON: client.toString('base64url'),
    authenticatorData: auth.toString('base64url'),
    signature: signature.toString('base64url'),
  };
}
function setup() {
  let time = 100;
  const diagnostic = new WebAuthnDiagnostic(origin, () => time);
  const attempt = diagnostic.issue(scope, pin);
  return {
    diagnostic,
    attempt,
    expire() {
      time += 60000;
    },
  };
}
describe('verificador local WebAuthn sin permisos remotos', () => {
  it('verifica una firma DER ES256 anclada con presencia y verificación de usuario', async () => {
    const { diagnostic, attempt } = setup();
    expect(await diagnostic.check(attempt.id, scope, vector(attempt.challenge))).toBe(true);
  });
  it('sólo acepta localhost HTTP como origen canónico del diagnóstico', () => {
    for (const where of [
      'http://127.0.0.1:47832',
      'https://example.org',
      'http://localhost:47832/ruta',
    ]) {
      expect(() => new WebAuthnDiagnostic(where)).toThrow();
    }
  });
  it('genera un reto de 32 bytes nuevo y sustituye el intento anterior', async () => {
    const { diagnostic, attempt } = setup();
    const next = diagnostic.issue(scope, pin);
    expect(Buffer.from(next.challenge, 'base64url')).toHaveLength(32);
    expect(next.id).not.toBe(attempt.id);
    expect(next.challenge).not.toBe(attempt.challenge);
    expect(await diagnostic.check(attempt.id, scope, vector(attempt.challenge))).toBe(false);
    expect(await diagnostic.check(next.id, scope, vector(attempt.challenge))).toBe(false);
  });
  it.each([
    ['UV', { flags: 1 }],
    ['UP', { flags: 4 }],
    ['AT', { flags: 0x45 }],
    ['extensiones', { flags: 0x85 }],
    ['estado de copia incoherente', { flags: 0x15 }],
    ['RP', { rp: 'example.org' }],
    ['origen', { origin: 'http://localhost:47833' }],
    ['ceremonia', { type: 'webauthn.create' }],
    ['iframe', { cross: true }],
    ['reto', { challenge: 'otro' }],
    ['firmante', { differentKey: true }],
  ] satisfies [string, Options][])(
    'rechaza una aserción con %s incorrecto aunque esté firmada',
    async (_name, options) => {
      const { diagnostic, attempt } = setup();
      expect(await diagnostic.check(attempt.id, scope, vector(attempt.challenge, options))).toBe(
        false,
      );
    },
  );
  it.each(['host', 'controller', 'session', 'action'] as const)(
    'ata el intento al campo %s',
    async (field) => {
      const { diagnostic, attempt } = setup();
      const other = { ...scope, [field]: randomUUID() };
      expect(await diagnostic.check(attempt.id, other, vector(attempt.challenge))).toBe(false);
    },
  );
  it('rechaza una firma alterada y un identificador de credencial diferente', async () => {
    const { diagnostic, attempt } = setup();
    const msg = vector(attempt.challenge);
    const sig = Buffer.from(msg.signature, 'base64url');
    sig[sig.length - 1] = sig[sig.length - 1]! ^ 1;
    expect(
      await diagnostic.check(attempt.id, scope, { ...msg, signature: sig.toString('base64url') }),
    ).toBe(false);
    const next = diagnostic.issue(scope, pin);
    expect(
      await diagnostic.check(next.id, scope, { ...vector(next.challenge), credentialId: 'b3RyYQ' }),
    ).toBe(false);
  });
  it('consume antes de cualquier espera incluso si las dos verificaciones empiezan juntas', async () => {
    const { diagnostic, attempt } = setup();
    const data = vector(attempt.challenge);
    expect(
      await Promise.all([
        diagnostic.check(attempt.id, scope, data),
        diagnostic.check(attempt.id, scope, data),
      ]),
    ).toEqual([true, false]);
  });
  it('rechaza un intento vencido y el cancelado al cerrar el diagnóstico', async () => {
    const { diagnostic, attempt, expire } = setup();
    expire();
    expect(await diagnostic.check(attempt.id, scope, vector(attempt.challenge))).toBe(false);
    const next = diagnostic.issue(scope, pin);
    diagnostic.cancel();
    expect(await diagnostic.check(next.id, scope, vector(next.challenge))).toBe(false);
  });
  it.each(['caduca', 'cancelado', 'sustituido'])(
    'una prueba en vuelo se descarta si el intento queda %s',
    async (reason) => {
      const { diagnostic, attempt, expire } = setup();
      const result = diagnostic.check(attempt.id, scope, vector(attempt.challenge));
      if (reason === 'caduca') expire();
      else if (reason === 'cancelado') diagnostic.cancel();
      else diagnostic.issue(scope, pin);
      expect(await result).toBe(false);
    },
  );
  it('descarta un formato inesperado y consume el intento fallido', async () => {
    const { diagnostic, attempt } = setup();
    expect(
      await diagnostic.check(attempt.id, scope, { ...vector(attempt.challenge), extra: 'fuera' }),
    ).toBe(false);
    expect(await diagnostic.check(attempt.id, scope, vector(attempt.challenge))).toBe(false);
  });
});
