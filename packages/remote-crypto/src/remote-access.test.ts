import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign as signWebAuthn,
} from 'node:crypto';
import { assert, describe, expect, it } from 'vitest';
import { CLOCK_SKEW_TOLERANCE_MS } from '@luxy/remote-protocol';
import type {
  RemoteAccessChallenge,
  RemoteAccessFactor,
  RemoteAccessProof,
  RemoteAccessScope,
} from '@luxy/remote-protocol';
import { generateIdentity, sign, toBase64Url, type Identity } from './identity.js';
import {
  REMOTE_ACCESS_CONTROLLER_ORIGIN,
  REMOTE_ACCESS_PROOF_CONTEXT,
  RemoteAccessVerifier,
  remoteAccessProofParts,
  verifyRemoteAccessChallenge,
  type RemoteAccessAuthority,
} from './remote-access.js';

const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest();
const es256 = () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
function asFactor(identity: Identity) {
  const raw = identity.publicKey;
  const privateKey = createPrivateKey({
    format: 'jwk',
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: toBase64Url(raw.subarray(1, 33)),
      y: toBase64Url(raw.subarray(33)),
      d: toBase64Url(identity.privateKey),
    },
  });
  return { privateKey, publicKey: createPublicKey(privateKey) };
}
const pin = (key: ReturnType<typeof es256>): RemoteAccessFactor => ({
  credentialId: 'Y3JlZA',
  spki: key.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
});
function fixture(mode: 'enroll' | 'connect' = 'enroll') {
  const host = generateIdentity(),
    peer = generateIdentity(),
    key = es256(),
    factor = pin(key);
  const scope: RemoteAccessScope = {
    sessionId: randomUUID(),
    hostId: randomUUID(),
    peerId: randomUUID(),
    hostKey: toBase64Url(host.publicKey),
    peerKey: toBase64Url(peer.publicKey),
    gatewayOrigin: 'https://remote.invalid',
    requested: ['view', 'control'],
    ceiling: ['view'],
    mode,
  };
  const state = {
    authority: { scope, factor: mode === 'enroll' ? null : factor } as RemoteAccessAuthority | null,
    wall: 10_000,
    mono: 200,
  };
  const verifier = new RemoteAccessVerifier(
    () => state.authority,
    () => state.wall,
    () => state.mono,
  );
  const challenge = verifier.issue(host.privateKey);
  function proof(
    c: RemoteAccessChallenge = challenge,
    opts: {
      key?: ReturnType<typeof es256>;
      flags?: number;
      origin?: string;
      rpId?: string;
      challenge?: string;
      signer?: Identity;
    } = {},
  ): RemoteAccessProof {
    const signingKey = opts.key ?? key,
      factorPin = pin(signingKey);
    const client = Buffer.from(
      JSON.stringify({
        origin: opts.origin ?? REMOTE_ACCESS_CONTROLLER_ORIGIN,
        type: 'webauthn.get',
        challenge: opts.challenge ?? c.challenge,
      }),
    );
    const auth = Buffer.concat([
      hash(opts.rpId ?? 'localhost'),
      Buffer.from([opts.flags ?? 5, 0, 0, 0, 0]),
    ]);
    const body = {
      version: 1 as const,
      sessionId: c.sessionId,
      challenge: c.challenge,
      ...factorPin,
      assertion: {
        credentialId: factorPin.credentialId,
        clientDataJSON: client.toString('base64url'),
        authenticatorData: auth.toString('base64url'),
        signature: signWebAuthn(
          'sha256',
          Buffer.concat([auth, hash(client)]),
          signingKey.privateKey,
        ).toString('base64url'),
      },
    };
    return {
      ...body,
      pairSignature: toBase64Url(
        sign(
          (opts.signer ?? peer).privateKey,
          REMOTE_ACCESS_PROOF_CONTEXT,
          remoteAccessProofParts(c, body),
        ),
      ),
    };
  }
  return { verifier, scope, state, challenge, peer, host, factor, key, proof };
}

describe('concesión expresa de acceso recordado', () => {
  it('un mismo par vuelve con un reto nuevo y pierde el acceso al retirar la concesión', async () => {
    const f = fixture('enroll');
    const enrollmentProof = f.proof();
    const enrollment = await f.verifier.check(enrollmentProof);
    assert(enrollment);
    expect(enrollment.consume()).toBe(true);

    f.state.authority = {
      scope: { ...f.scope, mode: 'connect', sessionId: randomUUID() },
      factor: enrollment.factor,
    };
    const reconnect = new RemoteAccessVerifier(() => f.state.authority, () => f.state.wall, () => f.state.mono);
    const challenge = reconnect.issue(f.host.privateKey);
    expect(challenge.sessionId).not.toBe(f.challenge.sessionId);
    expect(challenge.challenge).not.toBe(f.challenge.challenge);
    expect(challenge.requested).toEqual(['view', 'control']);
    expect(challenge.ceiling).toEqual(['view']);
    const proof = f.proof(challenge);
    expect((await reconnect.check(proof))?.consume()).toBe(true);

    f.state.authority = { ...f.state.authority, scope: { ...f.state.authority.scope, sessionId: randomUUID() } };
    const pending = f.proof(reconnect.issue(f.host.privateKey));
    f.state.authority = null;
    expect(await reconnect.check(pending)).toBeNull();
    expect(() => reconnect.issue(f.host.privateKey)).toThrow();
  });

  it('reconecta por sólo-clave sin aserción y rechaza colar una aserción o firmar con otra clave', async () => {
    const f = fixture('connect');
    // La autoridad local no trae factor Hello: reconexión por sólo-clave del par.
    f.state.authority = { scope: { ...f.scope, mode: 'connect' }, factor: null };
    const verifier = new RemoteAccessVerifier(() => f.state.authority, () => f.state.wall, () => f.state.mono);
    const c = verifier.issue(f.host.privateKey);
    expect(c.factor).toBeNull();
    expect(c.createChallenge).toBeNull();
    // Proof de sólo-clave: sólo la firma del par sobre el reto, sin credencial ni aserción.
    const body = { version: 1 as const, sessionId: c.sessionId, challenge: c.challenge };
    const keyOnly = {
      ...body,
      pairSignature: toBase64Url(sign(f.peer.privateKey, REMOTE_ACCESS_PROOF_CONTEXT, remoteAccessProofParts(c, body))),
    };
    const result = await verifier.check(keyOnly);
    assert(result);
    expect(result.factor).toBeNull();
    expect(result.consume()).toBe(true);
    // Colar una aserción en un reto de sólo-clave se rechaza: el modo lo fija el reto firmado.
    expect(await verifier.check(f.proof(verifier.issue(f.host.privateKey)))).toBeNull();
    // Y la firma del par sigue siendo obligatoria: firmar con otra clave no entra.
    const c2 = verifier.issue(f.host.privateKey);
    const body2 = { version: 1 as const, sessionId: c2.sessionId, challenge: c2.challenge };
    expect(
      await verifier.check({
        ...body2,
        pairSignature: toBase64Url(sign(f.host.privateKey, REMOTE_ACCESS_PROOF_CONTEXT, remoteAccessProofParts(c2, body2))),
      }),
    ).toBeNull();
  });

  it.each(['enroll', 'connect'] as const)(
    'verifica %s exactamente una vez con identidad y presencia/verificación del usuario',
    async (mode) => {
      const f = fixture(mode),
        c = f.challenge;
      expect(verifyRemoteAccessChallenge(c, f.scope, f.state.wall)).toEqual(c);
      expect(c.factor).toEqual(mode === 'connect' ? f.factor : null);
      expect(c.createChallenge === null).toBe(mode === 'connect');
      const p = f.proof(),
        first = f.verifier.check(p),
        replay = f.verifier.check(p);
      expect(await replay).toBeNull();
      const result = await first;
      expect(result?.factor).toEqual(f.factor);
      expect(result?.consume()).toBe(true);
      expect(result?.consume()).toBe(false);
      expect(await f.verifier.check(p)).toBeNull();
    },
  );
  it('el visor exige firma, contexto del par, finalidad y permisos de su propia solicitud antes del autenticador', () => {
    const f = fixture(),
      g = fixture('connect'),
      c = f.challenge;
    for (const change of [
      { sessionId: randomUUID() },
      { hostId: randomUUID() },
      { peerId: randomUUID() },
      { hostKey: g.scope.hostKey },
      { peerKey: g.scope.peerKey },
      { gatewayOrigin: 'https://other.invalid' },
      { ceiling: ['view', 'control'] },
      { requested: ['view'] },
      { issuedAt: c.issuedAt - 1 },
      { challenge: g.challenge.challenge },
      { signature: g.challenge.signature },
      { mode: 'connect', createChallenge: null, factor: g.factor },
    ]) {
      expect(verifyRemoteAccessChallenge({ ...c, ...change }, f.scope, f.state.wall)).toBeNull();
    }
    expect(
      verifyRemoteAccessChallenge(c, { ...f.scope, mode: 'connect' }, f.state.wall),
    ).toBeNull();
    expect(
      verifyRemoteAccessChallenge(c, { ...f.scope, requested: ['view'] }, f.state.wall),
    ).toBeNull();
    expect(verifyRemoteAccessChallenge(c, f.scope, c.expiresAt)).toBeNull();
  });
  it('tolera que el reloj del verificador vaya hasta el margen por detrás del emisor', () => {
    const f = fixture('connect'),
      c = f.challenge;
    // issuedAt = wall; un verificador algo por detrás, dentro del margen, aún lo acepta.
    expect(verifyRemoteAccessChallenge(c, f.scope, f.state.wall - CLOCK_SKEW_TOLERANCE_MS)).toEqual(c);
    expect(verifyRemoteAccessChallenge(c, f.scope, f.state.wall - CLOCK_SKEW_TOLERANCE_MS - 1)).toBeNull();
  });
  it.each([
    'no-up',
    'no-uv',
    'origen',
    'rp',
    'nonce',
    'par',
    'credencial',
    'spki',
    'firma',
    'campo',
    'sid',
    'modo',
  ] as const)('rechaza %s y consume el intento', async (kind) => {
    const f = fixture('connect');
    const opts = {
      'no-up': { flags: 4 },
      'no-uv': { flags: 1 },
      origen: { origin: 'http://localhost:47832' },
      rp: { rpId: 'otra.local' },
      nonce: { challenge: fixture().challenge.challenge },
      par: { signer: generateIdentity() },
      spki: { key: es256() },
      credencial: {},
      firma: {},
      campo: {},
      sid: {},
      modo: {},
    }[kind];
    const p = f.proof(f.challenge, opts);
    if (kind === 'credencial') {
      assert(p.assertion);
      p.credentialId = 'c2VndW5kbw';
      p.assertion.credentialId = p.credentialId;
    }
    if (kind === 'sid') p.sessionId = randomUUID();
    if (kind === 'firma') p.pairSignature = f.challenge.signature;
    if (kind === 'campo') Object.assign(p, { admin: true });
    if (kind === 'modo')
      f.state.authority = { scope: { ...f.scope, mode: 'enroll' }, factor: null };
    expect(await f.verifier.check(p)).toBeNull();
    expect(await f.verifier.check(f.proof())).toBeNull();
  });
  it.each(['host', 'peer'] as const)(
    'la credencial es independiente de la identidad %s incluso con aserción auténtica',
    async (who) => {
      const f = fixture();
      expect(await f.verifier.check(f.proof(f.challenge, { key: asFactor(f[who]) }))).toBeNull();
    },
  );
  it.each(['wall', 'mono'] as const)(
    'no conserva permisos cuando vence %s durante la verificación',
    async (clock) => {
      const f = fixture(),
        promise = f.verifier.check(f.proof());
      f.state[clock] += 60_000;
      expect(await promise).toBeNull();
    },
  );
  it.each(['pendiente', 'antes del efecto'] as const)(
    'revocar o cambiar el techo %s invalida una prueba auténtica',
    async (when) => {
      const f = fixture('connect'),
        check = f.verifier.check(f.proof());
      if (when === 'pendiente') {
        f.state.authority = null;
        expect(await check).toBeNull();
      } else {
        const result = await check;
        f.state.authority = { scope: { ...f.scope, ceiling: ['view', 'audio'] }, factor: f.factor };
        expect(result?.consume()).toBe(false);
      }
    },
  );
  it('el reto de una sesión anterior no permite acceder tras reemitir, cancelar, reiniciar o cambiar el factor', async () => {
    const f = fixture('connect'),
      old = f.proof(),
      next = f.verifier.issue(f.host.privateKey);
    expect(next.challenge).not.toBe(f.challenge.challenge);
    expect(await f.verifier.check(old)).toBeNull();
    expect(await new RemoteAccessVerifier(() => f.state.authority).check(old)).toBeNull();
    const check = f.verifier.check(f.proof(next));
    f.verifier.cancel();
    expect(await check).toBeNull();
    const last = f.verifier.issue(f.host.privateKey);
    const valid = await f.verifier.check(f.proof(last));
    f.state.authority = { scope: f.scope, factor: pin(es256()) };
    expect(valid?.consume()).toBe(false);
  });
  it('el reto sólo se emite con autoridad local válida y emitido por el host', () => {
    const f = fixture();
    for (const wrong of [
      null,
      // El alta no fija credencial aquí: una autoridad de alta con factor es inválida.
      { scope: f.scope, factor: f.factor },
      // El connect sin factor es válido (sólo-clave), pero un factor que colisiona con
      // la clave del par no es independiente y se rechaza.
      { scope: { ...f.scope, mode: 'connect' as const }, factor: pin(asFactor(f.peer)) },
    ]) {
      f.state.authority = wrong;
      expect(() => f.verifier.issue(f.host.privateKey)).toThrow();
    }
    f.state.authority = { scope: f.scope, factor: null };
    expect(() => f.verifier.issue(f.peer.privateKey)).toThrow();
  });
});
