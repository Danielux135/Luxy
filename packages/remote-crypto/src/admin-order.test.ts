import { createHash, generateKeyPairSync, randomUUID, sign as factorSign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateIdentity, sign, toBase64Url, type SigningContext } from './identity.js';
import { ADMIN_ENROLLMENT_ORIGIN, type AdminCutGrant } from './admin-enrollment.js';
import {
  ADMIN_ORDER_RESPONSE_CONTEXT,
  AdminOrderVerifier,
  adminOrderResponseParts,
  verifyAdminOrderChallenge,
  type AdminOrderAuthority,
  type AdminOrderChallenge,
  type AdminOrderIntent,
} from './admin-order.js';
import {
  signAdminOrderReceipt,
  verifyAdminOrderReceipt,
  type AdminOrderResult,
} from './admin-order-receipt.js';

const hash = (s: string | Buffer) => createHash('sha256').update(s).digest();
const secondFactor = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
function fixture(action: 'cut' | 'revoke' = 'cut') {
  const host = generateIdentity(),
    admin = generateIdentity(),
    target = generateIdentity();
  const factor = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pins = {
    hostId: randomUUID(),
    peerId: randomUUID(),
    hostKey: toBase64Url(host.publicKey),
    peerKey: toBase64Url(admin.publicKey),
    gatewayOrigin: 'https://orders.invalid',
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
  } as const;
  const grant: AdminCutGrant = {
    ...pins,
    role: 'cut_revoke',
    grantId: randomUUID(),
    credentialId: 'YWRtaW4',
    spki: factor.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
  };
  const targetId = randomUUID(),
    sid = randomUUID();
  const intent: AdminOrderIntent =
    action === 'cut'
      ? { adminId: pins.peerId, targetId, action, sessionId: sid }
      : { adminId: pins.peerId, targetId, action, sessionId: null };
  const authority: AdminOrderAuthority = {
    grant,
    targetId,
    targetKey: toBase64Url(target.publicKey),
    activeSessionId: sid,
  };
  const state = { authority: authority as AdminOrderAuthority | null, wall: 1_000, mono: 500 };
  const verifier = new AdminOrderVerifier(
    () => state.authority,
    () => state.wall,
    () => state.mono,
  );
  const challenge = verifier.issue(intent, host.privateKey);
  function proof(
    c: AdminOrderChallenge = challenge,
    options: {
      flags?: number;
      origin?: string;
      challenge?: string;
      wrongFactor?: boolean;
      wrongSigner?: boolean;
      context?: SigningContext;
    } = {},
  ) {
    const client = Buffer.from(
      JSON.stringify({
        origin: options.origin ?? pins.controllerOrigin,
        type: 'webauthn.get',
        challenge: options.challenge ?? c.nonce,
      }),
    );
    const auth = Buffer.concat([hash('localhost'), Buffer.from([options.flags ?? 5, 0, 0, 0, 1])]);
    const assertion = {
      credentialId: grant.credentialId,
      clientDataJSON: client.toString('base64url'),
      authenticatorData: auth.toString('base64url'),
      signature: factorSign(
        'sha256',
        Buffer.concat([auth, hash(client)]),
        options.wrongFactor ? secondFactor.privateKey : factor.privateKey,
      ).toString('base64url'),
    };
    const body = { version: 1 as const, id: c.id, assertion };
    return {
      ...body,
      pairSignature: toBase64Url(
        sign(
          options.wrongSigner ? host.privateKey : admin.privateKey,
          options.context ?? ADMIN_ORDER_RESPONSE_CONTEXT,
          adminOrderResponseParts(c, body),
        ),
      ),
    };
  }
  const result: AdminOrderResult = {
    sessionId: sid,
    veto: 'applied',
    input: 'pending',
    capture: 'unknown',
    localRevocation: action === 'cut' ? 'not_applicable' : 'pending',
    gatewayRevocation: action === 'cut' ? 'not_applicable' : 'confirmed',
  };
  return { host, admin, pins, grant, intent, authority, state, verifier, challenge, proof, result };
}

describe('orden defensiva del administrador de un host atendido', () => {
  it.each(['cut', 'revoke'] as const)(
    'vincula y ejecuta una sola vez %s y autentica su resultado parcial después del plazo',
    async (action) => {
      const f = fixture(action);
      expect(verifyAdminOrderChallenge(f.challenge, f.pins, f.state.wall)).toEqual(f.challenge);
      expect(verifyAdminOrderChallenge(f.challenge, f.pins, f.challenge.expiresAt)).toBeNull();
      const proof = f.proof(),
        [first, second] = await Promise.all([f.verifier.check(proof), f.verifier.check(proof)]);
      expect(first).not.toBeNull();
      expect(second).toBeNull();
      expect(first!.consume()).toBe(true);
      expect(first!.consume()).toBe(false);
      const receipt = signAdminOrderReceipt(
        first!.challenge,
        f.result,
        f.host.privateKey,
        f.challenge.expiresAt + 1,
      );
      expect(verifyAdminOrderReceipt(receipt, f.challenge, f.pins)).toEqual(receipt);
      expect(receipt.result.input).toBe('pending');
      expect(receipt.result.capture).toBe('unknown');
      expect(JSON.stringify(receipt)).not.toContain(f.grant.credentialId);
      expect(JSON.stringify(receipt)).not.toContain(f.grant.spki);
    },
  );
  it('una revocación sigue ligada al aparato cuando cambia su sesión o no queda ninguna', async () => {
    const f = fixture('revoke');
    f.authority.activeSessionId = randomUUID();
    const checked = await f.verifier.check(f.proof());
    f.authority.activeSessionId = null;
    expect(checked?.consume()).toBe(true);
    const result = {
      ...f.result,
      sessionId: null,
      input: 'not_applicable' as const,
      capture: 'not_applicable' as const,
    };
    const receipt = signAdminOrderReceipt(f.challenge, result, f.host.privateKey);
    expect(verifyAdminOrderReceipt(receipt, f.challenge, f.pins)?.result).toEqual(result);
  });
  it.each([
    'revoked',
    'targetId',
    'targetKey',
    'grantId',
    'credential',
    'factor',
    'host',
    'peer',
    'gateway',
    'origin',
    'SID',
    'wall',
    'mono',
    'cancel',
    'replace',
  ] as const)('comprueba %s después de verificar y justo antes del efecto', async (change) => {
    for (const timing of ['await', 'effect']) {
      const f = fixture();
      const checking = f.verifier.check(f.proof());
      const pending = timing === 'effect' ? await checking : null;
      if (timing === 'effect') expect(pending).not.toBeNull();
      if (change === 'revoked') f.state.authority = null;
      if (change === 'targetId') f.authority.targetId = randomUUID();
      if (change === 'targetKey') f.authority.targetKey = toBase64Url(generateIdentity().publicKey);
      if (change === 'grantId') f.grant.grantId = randomUUID();
      if (change === 'credential') f.grant.credentialId = 'b3RyYQ';
      if (change === 'factor')
        f.grant.spki = secondFactor.publicKey
          .export({ format: 'der', type: 'spki' })
          .toString('base64url');
      if (change === 'host') f.grant.hostKey = toBase64Url(generateIdentity().publicKey);
      if (change === 'peer') f.grant.peerKey = toBase64Url(generateIdentity().publicKey);
      if (change === 'gateway') f.grant.gatewayOrigin = 'https://other.invalid';
      if (change === 'origin')
        Object.assign(f.grant, { controllerOrigin: 'http://localhost:47832' });
      if (change === 'SID') f.authority.activeSessionId = randomUUID();
      if (change === 'wall') f.state.wall = f.challenge.expiresAt;
      if (change === 'mono') f.state.mono += 60_000;
      if (change === 'cancel') f.verifier.cancel();
      if (change === 'replace') f.verifier.issue(f.intent, f.host.privateKey);
      if (timing === 'await') expect(await checking).toBeNull();
      else {
        expect(pending!.consume()).toBe(false);
        expect(pending!.consume()).toBe(false);
      }
    }
  });
  it.each([
    'UP',
    'UV',
    'wrongFactor',
    'signer',
    'nonce',
    'origin',
    'diagnostic',
    'enrolment',
  ] as const)('rechaza una prueba con %s', async (kind) => {
    const f = fixture(),
      opts = {
        UP: { flags: 4 },
        UV: { flags: 1 },
        wrongFactor: { wrongFactor: true },
        signer: { wrongSigner: true },
        nonce: { challenge: 'bm9uY2U' },
        origin: { origin: 'http://localhost:47832' },
        diagnostic: { context: 'luxy.diagnostic.admin-intent.v1' as const },
        enrolment: { context: 'luxy.admin.enroll.peer.v1' as const },
      }[kind];
    expect(await f.verifier.check(f.proof(f.challenge, opts))).toBeNull();
    expect(await f.verifier.check(f.proof())).toBeNull();
  });
  it('un cuerpo inválido del mismo intento agota el reto antes de hacer otro envío', async () => {
    const f = fixture();
    expect(await f.verifier.check({ id: f.challenge.id, action: 'access' })).toBeNull();
    expect(await f.verifier.check(f.proof())).toBeNull();
  });
  it('una firma de par no admite intercambiar dos aserciones válidas del mismo factor', async () => {
    const f = fixture(),
      a = f.proof(),
      b = f.proof();
    expect(await f.verifier.check({ ...a, assertion: b.assertion })).toBeNull();
  });
  it('rechaza las identidades cruzadas, un SID ajeno, el registro ausente y una clave de firma del host distinta', () => {
    const f = fixture();
    expect(() =>
      f.verifier.issue({ ...f.intent, targetId: f.pins.peerId }, f.host.privateKey),
    ).toThrow();
    expect(() =>
      f.verifier.issue({ ...f.intent, targetId: f.pins.hostId }, f.host.privateKey),
    ).toThrow();
    expect(() =>
      f.verifier.issue(
        {
          adminId: f.pins.peerId,
          targetId: f.intent.targetId,
          action: 'cut',
          sessionId: randomUUID(),
        },
        f.host.privateKey,
      ),
    ).toThrow();
    expect(() => f.verifier.issue(f.intent, f.admin.privateKey)).toThrow();
    f.authority.targetKey = f.grant.peerKey;
    expect(() => f.verifier.issue(f.intent, f.host.privateKey)).toThrow();
    f.state.authority = null;
    expect(() => f.verifier.issue(f.intent, f.host.privateKey)).toThrow();
  });
  it.each(['host', 'target', 'grant', 'nonce', 'accion', 'sid', 'pin', 'firma'] as const)(
    'el controlador rechaza un reto con %s cambiado',
    (kind) => {
      const f = fixture(),
        other = fixture();
      const change = {
        host: { hostId: other.pins.hostId },
        target: { targetKey: other.authority.targetKey },
        grant: { grantId: randomUUID() },
        nonce: { nonce: other.challenge.nonce },
        accion: { action: 'revoke', sessionId: null },
        sid: { sessionId: randomUUID() },
        pin: {},
        firma: { signature: other.challenge.signature },
      }[kind];
      expect(
        verifyAdminOrderChallenge(
          { ...f.challenge, ...change },
          kind === 'pin' ? { ...f.pins, peerId: randomUUID() } : f.pins,
          f.state.wall,
        ),
      ).toBeNull();
    },
  );
});

describe('recibo del resultado de una orden', () => {
  it('rechaza otro reto con los mismos pares, otro pin y cualquier alteración del resultado observado', () => {
    const f = fixture(),
      receipt = signAdminOrderReceipt(f.challenge, f.result, f.host.privateKey);
    const next = f.verifier.issue(f.intent, f.host.privateKey);
    expect(verifyAdminOrderReceipt(receipt, next, f.pins)).toBeNull();
    expect(
      verifyAdminOrderReceipt(receipt, f.challenge, {
        ...f.pins,
        gatewayOrigin: 'https://wrong.invalid',
      }),
    ).toBeNull();
    for (const patch of [
      { hostId: randomUUID() },
      { adminId: randomUUID() },
      { orderId: randomUUID() },
      { grantId: randomUUID() },
      { targetId: randomUUID() },
      { sessionId: randomUUID() },
      { at: 0 },
      { purpose: 'local_attended' },
      { result: { ...f.result, input: 'clear' } },
      { result: { ...f.result, capture: 'closed' } },
      { result: { ...f.result, veto: 'unknown' } },
    ])
      expect(verifyAdminOrderReceipt({ ...receipt, ...patch }, f.challenge, f.pins)).toBeNull();
    expect(() => signAdminOrderReceipt(f.challenge, f.result, f.admin.privateKey)).toThrow();
  });
  it('distingue recortes sin sesión, otra sesión y resultados de revocación de aparato', () => {
    const f = fixture(),
      r = fixture('revoke');
    expect(() =>
      signAdminOrderReceipt(
        f.challenge,
        { ...f.result, sessionId: randomUUID() },
        f.host.privateKey,
      ),
    ).toThrow();
    expect(() =>
      signAdminOrderReceipt(
        f.challenge,
        { ...f.result, sessionId: null, input: 'not_applicable', capture: 'not_applicable' },
        f.host.privateKey,
      ),
    ).toThrow();
    expect(() =>
      signAdminOrderReceipt(
        f.challenge,
        { ...f.result, localRevocation: 'saved' },
        f.host.privateKey,
      ),
    ).toThrow();
    expect(() =>
      signAdminOrderReceipt(r.challenge, { ...r.result, sessionId: null }, r.host.privateKey),
    ).toThrow();
    expect(() =>
      signAdminOrderReceipt(
        r.challenge,
        { ...r.result, localRevocation: 'not_applicable' },
        r.host.privateKey,
      ),
    ).toThrow();
    expect(() =>
      signAdminOrderReceipt(
        r.challenge,
        { ...r.result, gatewayRevocation: 'not_applicable' },
        r.host.privateKey,
      ),
    ).toThrow();
    expect(() =>
      signAdminOrderReceipt(f.challenge, f.result, f.host.privateKey, f.challenge.issuedAt - 1),
    ).toThrow();
  });
});
