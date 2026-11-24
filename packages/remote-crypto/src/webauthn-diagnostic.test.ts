import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WebAuthnDiagnostic } from './webauthn-diagnostic.js';
import {
  AdminIntentDiagnostic,
  signDiagnosticIntent,
  type DiagnosticAdminIntent,
  type DiagnosticAdminGrant,
} from './admin-intent-diagnostic.js';
import { generateIdentity, toBase64Url, publicKeyOf } from './identity.js';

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

function administrative() {
  const pair = generateIdentity();
  const ids = { host: randomUUID(), admin: randomUUID(), target: randomUUID() };
  const session = randomUUID();
  const cut: DiagnosticAdminIntent = { ...ids, action: 'cut', session };
  const revoke: DiagnosticAdminIntent = { ...ids, action: 'revoke' };
  const state: { grant: DiagnosticAdminGrant | null; wall: number; monotonic: number } = {
    grant: {
      ...ids,
      ...pin,
      grantId: randomUUID(),
      pairKey: toBase64Url(pair.publicKey),
      targetKey: toBase64Url(generateIdentity().publicKey),
      activeSession: session,
    },
    wall: 10_000,
    monotonic: 0,
  };
  const make = () =>
    new AdminIntentDiagnostic(
      origin,
      () => state.grant,
      () => state.wall,
      () => state.monotonic,
    );
  const diagnostic = make();
  const attempt = (intent: DiagnosticAdminIntent, privateKey = pair.privateKey) => {
    const challenge = diagnostic.issue(intent);
    return {
      challenge,
      proof: {
        pairSignature: signDiagnosticIntent(privateKey, intent, challenge),
        assertion: vector(challenge.challenge),
      },
    };
  };
  return { state, cut, revoke, pair, diagnostic, attempt, make };
}

describe('intenciones administrativas de diagnóstico verificadas por el host de prueba', () => {
  it('comprueba las dos firmas en corte y baja, una sola vez incluso en paralelo', async () => {
    const f = administrative();
    for (const intent of [f.cut, f.revoke]) {
      const { challenge, proof } = f.attempt(intent);
      expect(
        await Promise.all([
          f.diagnostic.check(challenge.id, intent, proof),
          f.diagnostic.check(challenge.id, intent, proof),
        ]),
      ).toEqual([true, false]);
    }
  });
  it.each(['host', 'admin', 'target', 'session', 'action'] as const)(
    'vincula %s y consume el intento rechazado',
    async (field) => {
      const f = administrative(),
        { challenge, proof } = f.attempt(f.cut);
      const changed = field === 'action' ? f.revoke : { ...f.cut, [field]: randomUUID() };
      expect(await f.diagnostic.check(challenge.id, changed, proof)).toBe(false);
      expect(await f.diagnostic.check(challenge.id, f.cut, proof)).toBe(false);
    },
  );
  it('rechaza identidades iguales y exige una sesión exacta para cortar', () => {
    const f = administrative();
    for (const intent of [
      { ...f.cut, target: f.cut.admin.toUpperCase() },
      { ...f.cut, admin: f.cut.host },
      { ...f.cut, target: f.cut.host },
      { ...f.cut, session: randomUUID() },
      { ...f.cut, session: undefined },
      { ...f.revoke, session: randomUUID() },
      { ...f.cut, action: 'otra' },
      { ...f.revoke, permiso: true },
    ])
      expect(() => f.diagnostic.issue(intent)).toThrow();
  });
  it('exige tres identidades distintas incluso si la fuente de prueba entrega un alta contradictoria', () => {
    for (const [first, second] of [
      ['host', 'admin'],
      ['host', 'target'],
      ['admin', 'target'],
    ] as const) {
      const f = administrative();
      f.state.grant![second] = f.cut[first];
      expect(() =>
        f.diagnostic.issue({ ...f.cut, [second]: f.cut[first].toUpperCase() }),
      ).toThrow();
    }
  });
  it('la firma del par cubre todos los destinos, la operación, el ID y el reto', async () => {
    const f = administrative();
    for (const change of [
      'host',
      'admin',
      'target',
      'session',
      'action',
      'id',
      'challenge',
      'signer',
    ]) {
      const { challenge, proof } = f.attempt(f.cut);
      const intent =
        change === 'action'
          ? f.revoke
          : ['host', 'admin', 'target', 'session'].includes(change)
            ? { ...f.cut, [change]: randomUUID() }
            : f.cut;
      const signed =
        change === 'id' || change === 'challenge'
          ? { ...challenge, [change]: randomUUID() }
          : challenge;
      proof.pairSignature = signDiagnosticIntent(
        change === 'signer' ? generateIdentity().privateKey : f.pair.privateKey,
        intent,
        signed,
      );
      expect(await f.diagnostic.check(challenge.id, f.cut, proof), change).toBe(false);
    }
  });
  it('exige la firma independiente de la credencial fijada y verificación de usuario', async () => {
    const f = administrative();
    for (const options of [{ differentKey: true }, { flags: 1 }]) {
      const { challenge, proof } = f.attempt(f.cut);
      proof.assertion = vector(challenge.challenge, options);
      expect(await f.diagnostic.check(challenge.id, f.cut, proof)).toBe(false);
    }
    const samePrivate = Buffer.from(keys.privateKey.export({ format: 'jwk' }).d!, 'base64url');
    f.state.grant!.pairKey = toBase64Url(publicKeyOf(samePrivate));
    const { challenge, proof } = f.attempt(f.cut, samePrivate);
    expect(await f.diagnostic.check(challenge.id, f.cut, proof)).toBe(false);
  });
  it.each(['wall', 'monotonic'] as const)(
    'rechaza en el límite absoluto incluso en vuelo (%s)',
    async (clock) => {
      const f = administrative();
      let data = f.attempt(f.revoke);
      f.state[clock] += 59_999;
      expect(await f.diagnostic.check(data.challenge.id, f.revoke, data.proof)).toBe(true);
      data = f.attempt(f.revoke);
      const checking = f.diagnostic.check(data.challenge.id, f.revoke, data.proof);
      f.state[clock] += 60_000;
      expect(await checking).toBe(false);
    },
  );
  it('consume sin verificar un intento ya caducado o sin alta al comenzar, aunque el estado se restablezca', async () => {
    for (const why of ['caducidad', 'baja']) {
      const f = administrative(),
        { challenge, proof } = f.attempt(f.revoke),
        saved = f.state.grant;
      if (why === 'caducidad') f.state.wall += 60_000;
      else f.state.grant = null;
      const checking = f.diagnostic.check(challenge.id, f.revoke, proof);
      f.state.wall = 10_000;
      f.state.grant = saved;
      expect(await checking, why).toBe(false);
      expect(await f.diagnostic.check(challenge.id, f.revoke, proof)).toBe(false);
    }
  });
  it.each([
    'rol',
    'nueva alta',
    'par',
    'clave destino',
    'credencial',
    'clave factor',
    'sesión',
  ] as const)('relee la autoridad tras verificar el factor (%s)', async (change) => {
    const f = administrative(),
      { challenge, proof } = f.attempt(f.cut);
    const checking = f.diagnostic.check(challenge.id, f.cut, proof);
    const grant = f.state.grant!;
    if (change === 'rol') f.state.grant = null;
    if (change === 'nueva alta') grant.grantId = randomUUID();
    if (change === 'par') grant.pairKey = toBase64Url(generateIdentity().publicKey);
    if (change === 'clave destino') grant.targetKey = toBase64Url(generateIdentity().publicKey);
    if (change === 'credencial') grant.credentialId = 'b3RyYQ';
    if (change === 'clave factor')
      grant.spki = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
        .publicKey.export({ format: 'der', type: 'spki' })
        .toString('base64url');
    if (change === 'sesión') grant.activeSession = randomUUID();
    expect(await checking).toBe(false);
  });
  it('descarta un reto sustituido al verificar y un reto anterior al reinicio', async () => {
    const f = administrative(),
      a = f.attempt(f.cut);
    const checking = f.diagnostic.check(a.challenge.id, f.cut, a.proof);
    const b = f.attempt(f.revoke);
    expect(await checking).toBe(false);
    expect(await f.make().check(b.challenge.id, f.revoke, b.proof)).toBe(false);
    expect(await f.diagnostic.check(b.challenge.id, f.revoke, a.proof)).toBe(false);
  });
});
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
