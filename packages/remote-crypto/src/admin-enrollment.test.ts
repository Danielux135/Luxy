import { createHash, generateKeyPairSync, randomUUID, sign as signFactor } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CLOCK_SKEW_TOLERANCE_MS } from '@luxy/remote-protocol';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
  AdminEnrollment,
  adminCutGrantSchema,
  adminEnrollmentResponseParts,
  verifyAdminEnrollmentChallenge,
  type AdminEnrollmentChallenge,
  type AdminEnrollmentResponse,
} from './admin-enrollment.js';
import { generateIdentity, sign, toBase64Url } from './identity.js';

const factor = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const spki = factor.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url');
const credentialId = 'ZmFjdG9y';
const hash = (s: string | Buffer) => createHash('sha256').update(s).digest();
const testTime = 1_000;

function fixture() {
  const host = generateIdentity(),
    peer = generateIdentity();
  const pins = {
    hostId: randomUUID(),
    peerId: randomUUID(),
    hostKey: toBase64Url(host.publicKey),
    peerKey: toBase64Url(peer.publicKey),
    gatewayOrigin: 'https://luxy.invalid',
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
  };
  const clock = { wall: testTime, mono: 0 };
  const issuer = new AdminEnrollment(
    () => clock.wall,
    () => clock.mono,
  );
  const challenge = issuer.issue(pins, host.privateKey);
  const signResponse = (
    c: AdminEnrollmentChallenge,
    proof: Omit<AdminEnrollmentResponse, 'pairSignature'>,
    privateKey = peer.privateKey,
  ) => ({
    ...proof,
    pairSignature: toBase64Url(
      sign(privateKey, ADMIN_ENROLLMENT_RESPONSE_CONTEXT, adminEnrollmentResponseParts(c, proof)),
    ),
  });
  function response(
    options: {
      flags?: number;
      origin?: string;
      rp?: string;
      challenge?: string;
      type?: string;
    } = {},
  ) {
    const client = Buffer.from(
      JSON.stringify({
        type: options.type ?? 'webauthn.get',
        challenge: options.challenge ?? challenge.getChallenge,
        origin: options.origin ?? ADMIN_ENROLLMENT_ORIGIN,
        crossOrigin: false,
      }),
    );
    const auth = Buffer.alloc(37);
    hash(options.rp ?? 'localhost').copy(auth);
    auth[32] = options.flags ?? 5;
    const signature = signFactor(
      'sha256',
      Buffer.concat([auth, hash(client)]),
      factor.privateKey,
    ).toString('base64url');
    const proof = {
      version: 1 as const,
      id: challenge.id,
      credentialId,
      spki,
      assertion: {
        credentialId,
        authenticatorData: auth.toString('base64url'),
        clientDataJSON: client.toString('base64url'),
        signature,
      },
    };
    return signResponse(challenge, proof);
  }
  return { host, peer, pins, clock, issuer, challenge, signResponse, response };
}

describe('alta local de administración para corte y revocación', () => {
  it('requiere los dos anclajes, firma del host, prueba del factor y firma del par para un alta de un uso', async () => {
    const f = fixture();
    expect(verifyAdminEnrollmentChallenge(f.challenge, f.pins, testTime)).toEqual(f.challenge);
    expect(f.challenge.getChallenge).not.toBe(f.challenge.createChallenge);
    const proof = f.response();
    const [first, concurrent] = await Promise.all([
      f.issuer.check(proof, () => f.pins),
      f.issuer.check(proof, () => f.pins),
    ]);
    expect(concurrent).toBeNull();
    expect(first).toEqual({
      ...f.pins,
      grantId: f.challenge.id,
      role: 'cut_revoke',
      credentialId,
      spki,
    });
    expect(adminCutGrantSchema.safeParse({ ...first, access: true }).success).toBe(false);
    expect(adminCutGrantSchema.safeParse({ ...first, role: 'access' }).success).toBe(false);
    expect(await f.issuer.check(proof, () => f.pins)).toBeNull();
  });

  it.each(['hostId', 'peerId', 'hostKey', 'peerKey', 'gatewayOrigin', 'controllerOrigin'] as const)(
    'exige el anclaje externo %s en ambos extremos',
    async (field) => {
      const f = fixture(),
        replacement = fixture().pins;
      const changed = {
        ...f.pins,
        [field]:
          field === 'gatewayOrigin'
            ? 'https://otro.invalid'
            : field === 'controllerOrigin'
              ? 'http://localhost:47832'
              : replacement[field],
      };
      expect(verifyAdminEnrollmentChallenge(f.challenge, changed, testTime)).toBeNull();
      expect(await f.issuer.check(f.response(), () => changed)).toBeNull();
    },
  );
  it.each(['id', 'issuedAt', 'createChallenge', 'getChallenge', 'signature', 'role'] as const)(
    'rechaza una invitación alterada en %s',
    (field) => {
      const f = fixture(),
        other = fixture();
      const altered =
        field === 'role' ? 'control' : field === 'issuedAt' ? testTime - 1 : other.challenge[field];
      expect(
        verifyAdminEnrollmentChallenge({ ...f.challenge, [field]: altered }, f.pins, testTime),
      ).toBeNull();
    },
  );
  it('no emite en otro RP, con identidades repetidas o cuando la privada no corresponde al host', () => {
    const f = fixture();
    for (const patch of [
      { controllerOrigin: 'http://localhost:47832' },
      { gatewayOrigin: 'https://ok.invalid/path' },
      { peerId: f.pins.hostId },
      { peerKey: f.pins.hostKey },
    ]) {
      expect(() => f.issuer.issue({ ...f.pins, ...patch }, f.host.privateKey)).toThrow();
    }
    expect(() => f.issuer.issue(f.pins, f.peer.privateKey)).toThrow();
  });
  it.each(['UP', 'UV', 'RP', 'origen', 'reto-create', 'tipo'] as const)(
    'descarta la aserción por %s aunque el par la firme',
    async (kind) => {
      const f = fixture();
      const options = {
        UP: { flags: 4 },
        UV: { flags: 1 },
        RP: { rp: 'luxy.invalid' },
        origen: { origin: 'http://localhost:47832' },
        'reto-create': { challenge: f.challenge.createChallenge },
        tipo: { type: 'webauthn.create' },
      }[kind];
      expect(await f.issuer.check(f.response(options), () => f.pins)).toBeNull();
    },
  );
  it.each(['firma_par', 'firma_factor', 'id_factor', 'spki', 'id_reto', 'extra'] as const)(
    'deniega una respuesta no válida por %s',
    async (kind) => {
      const f = fixture(),
        original = f.response();
      const another = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      let response: unknown = original;
      if (kind === 'firma_par') response = f.signResponse(f.challenge, original, f.host.privateKey);
      if (kind === 'firma_factor')
        response = f.signResponse(f.challenge, {
          ...original,
          assertion: { ...original.assertion, signature: 'AA' },
        });
      if (kind === 'id_factor')
        response = f.signResponse(f.challenge, { ...original, credentialId: 'b3Rybw' });
      if (kind === 'spki')
        response = f.signResponse(f.challenge, {
          ...original,
          spki: another.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
        });
      if (kind === 'id_reto')
        response = f.signResponse(f.challenge, { ...original, id: randomUUID() });
      if (kind === 'extra') response = { ...original, permissions: ['control'] };
      expect(await f.issuer.check(response, () => f.pins)).toBeNull();
    },
  );

  it('liga la firma del par a la aserción y credencial exactas', async () => {
    const f = fixture();
    const first = f.response(),
      second = f.response();
    expect(first.assertion.signature).not.toBe(second.assertion.signature);
    expect(
      await f.issuer.check({ ...first, assertion: second.assertion }, () => f.pins),
    ).toBeNull();
  });
  it.each(['par', 'host', 'DER incorrecto'] as const)(
    'rechaza persistir como factor la clave %s',
    async (kind) => {
      const f = fixture();
      const grant = await f.issuer.check(f.response(), () => f.pins);
      const key = kind === 'par' ? f.peer.publicKey : f.host.publicKey;
      const der = Buffer.from(spki, 'base64url');
      if (kind === 'DER incorrecto') der[5] = 0;
      else Buffer.from(key).copy(der, der.length - key.length);
      expect(
        adminCutGrantSchema.safeParse({ ...grant, spki: der.toString('base64url') }).success,
      ).toBe(false);
    },
  );
  it.each([
    'pared',
    'monótono',
    'cancelación',
    'sustitución',
    'revocación',
    'cambio de clave',
  ] as const)('vuelve a comprobar %s después de verificar la aserción', async (kind) => {
    const f = fixture();
    let pins: typeof f.pins | null = f.pins;
    const checking = f.issuer.check(f.response(), () => pins);
    if (kind === 'pared') f.clock.wall = f.challenge.expiresAt;
    if (kind === 'monótono') f.clock.mono += 120_000;
    if (kind === 'cancelación') f.issuer.cancel();
    if (kind === 'sustitución') f.issuer.issue(f.pins, f.host.privateKey);
    if (kind === 'revocación') pins = null;
    if (kind === 'cambio de clave')
      pins = { ...f.pins, peerKey: toBase64Url(generateIdentity().publicKey) };
    expect(await checking).toBeNull();
  });
  it('rechaza la caducidad y los relojes muy anteriores a la emisión, con margen de desfase', () => {
    const f = fixture();
    expect(
      verifyAdminEnrollmentChallenge(f.challenge, f.pins, f.challenge.expiresAt - 1),
    ).not.toBeNull();
    // Dentro del margen, un controlador algo por detrás de la emisión aún vale.
    expect(
      verifyAdminEnrollmentChallenge(f.challenge, f.pins, testTime - CLOCK_SKEW_TOLERANCE_MS),
    ).not.toBeNull();
    for (const now of [f.challenge.expiresAt, testTime - CLOCK_SKEW_TOLERANCE_MS - 1, NaN]) {
      expect(verifyAdminEnrollmentChallenge(f.challenge, f.pins, now)).toBeNull();
    }
  });
  it('la copia entregada al exterior no puede modificar el reto que guarda el host', async () => {
    const f = fixture(),
      proof = f.response();
    f.challenge.getChallenge = f.challenge.createChallenge;
    expect(await f.issuer.check(proof, () => f.pins)).not.toBeNull();
  });
});
