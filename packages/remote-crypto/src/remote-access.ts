import {
  clockReached,
  REMOTE_ACCESS_CHALLENGE_TTL_MS,
  remoteAccessChallengeSchema,
  remoteAccessFactorSchema,
  remoteAccessProofSchema,
  remoteAccessScopeSchema,
  type RemoteAccessChallenge,
  type RemoteAccessFactor,
  type RemoteAccessProof,
  type RemoteAccessScope,
} from '@luxy/remote-protocol';
import { z } from 'zod';
import { AdminAttemptSlot } from './admin-attempt.js';
import { factorPublicKey } from './factor-public-key.js';
import {
  canonicalPublicKey,
  fromBase64Url,
  generateChallenge,
  publicKeyOf,
  sign,
  toBase64Url,
  verify,
} from './identity.js';
import { verifyLocalFactorAssertion } from './webauthn-diagnostic.js';

export const REMOTE_ACCESS_CONTROLLER_ORIGIN = 'http://localhost:47831';
export const REMOTE_ACCESS_PROOF_CONTEXT = 'luxy.session.access.peer.v1';
const hostContext = 'luxy.session.access.host.v1';

export interface RemoteAccessAuthority {
  scope: RemoteAccessScope;
  factor: RemoteAccessFactor | null;
}
type Expected = Omit<RemoteAccessScope, 'ceiling'>;
type ChallengeBody = Omit<RemoteAccessChallenge, 'signature'>;

function requestedParts(s: Expected): string[] {
  return [
    s.sessionId,
    s.hostId,
    s.peerId,
    s.hostKey,
    s.peerKey,
    s.gatewayOrigin,
    s.mode,
    [...s.requested].sort().join(','),
  ];
}
function scopeParts(s: RemoteAccessScope): string[] {
  return [...requestedParts(s), [...s.ceiling].sort().join(',')];
}
function challengeParts(c: ChallengeBody): string[] {
  return [
    String(c.version),
    ...scopeParts(c),
    REMOTE_ACCESS_CONTROLLER_ORIGIN,
    String(c.issuedAt),
    String(c.expiresAt),
    c.challenge,
    c.createChallenge ?? '',
    c.factor?.credentialId ?? '',
    c.factor?.spki ?? '',
  ];
}
function sameParts(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((part, index) => part === right[index]);
}
function independentFactor(scope: RemoteAccessScope, factor: RemoteAccessFactor): boolean {
  const raw = factorPublicKey(factor.spki);
  return raw !== null && raw !== scope.hostKey && raw !== scope.peerKey;
}
function sameFactor(a: RemoteAccessFactor | null, b: RemoteAccessFactor | null): boolean {
  return a?.credentialId === b?.credentialId && a?.spki === b?.spki;
}
function validAuthority(authority: RemoteAccessAuthority | null): RemoteAccessAuthority | null {
  if (!authority) return null;
  const scope = remoteAccessScopeSchema.safeParse(authority.scope);
  if (!scope.success) return null;
  const s = scope.data;
  if (s.hostKey !== canonicalPublicKey(s.hostKey) || s.peerKey !== canonicalPublicKey(s.peerKey))
    return null;
  if (s.mode === 'enroll') return authority.factor === null ? { scope: s, factor: null } : null;
  // connect sin factor es la reconexión por sólo-clave del par; con factor, Hello.
  if (authority.factor === null) return { scope: s, factor: null };
  const factor = remoteAccessFactorSchema.safeParse(authority.factor);
  return factor.success && independentFactor(s, factor.data)
    ? { scope: s, factor: factor.data }
    : null;
}

/** El visor comprueba el reto del host fijado antes de pedir el gesto del autenticador. */
export function verifyRemoteAccessChallenge(
  raw: unknown,
  expected: Expected,
  now = Date.now(),
): RemoteAccessChallenge | null {
  const parsed = remoteAccessChallengeSchema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;
  if (
    !sameParts(requestedParts(c), requestedParts(expected)) ||
    !(clockReached(now, c.issuedAt) && now < c.expiresAt) ||
    !validAuthority({ scope: stripChallenge(c), factor: c.factor })
  )
    return null;
  return verify(
    fromBase64Url(expected.hostKey),
    hostContext,
    challengeParts(c),
    fromBase64Url(c.signature),
  )
    ? c
    : null;
}

function stripChallenge(c: RemoteAccessChallenge): RemoteAccessScope {
  const { sessionId, hostId, peerId, hostKey, peerKey, gatewayOrigin, mode, requested, ceiling } =
    c;
  return { sessionId, hostId, peerId, hostKey, peerKey, gatewayOrigin, mode, requested, ceiling };
}

export function remoteAccessProofParts(
  c: RemoteAccessChallenge,
  proof: Omit<RemoteAccessProof, 'pairSignature'>,
): string[] {
  const base = [
    ...challengeParts(c),
    c.signature,
    String(proof.version),
    proof.sessionId,
    proof.challenge,
  ];
  // Reconexión por sólo-clave: la firma del par cubre reto y sesión, sin factor ni aserción.
  const a = proof.assertion;
  if (a === undefined) return base;
  return [
    ...base,
    proof.credentialId ?? '',
    proof.spki ?? '',
    a.credentialId,
    a.clientDataJSON,
    a.authenticatorData,
    a.signature,
  ];
}

/** Un intento por sesión. La autoridad procede exclusivamente de la concesión local vigente. */
export class RemoteAccessVerifier {
  private readonly attempts: AdminAttemptSlot<RemoteAccessChallenge>;
  constructor(
    private readonly current: () => RemoteAccessAuthority | null,
    private readonly wallNow: () => number = Date.now,
    monotonicNow: () => number = () => performance.now(),
  ) {
    this.attempts = new AdminAttemptSlot(wallNow, monotonicNow);
  }

  cancel(): void {
    this.attempts.cancel();
  }

  issue(hostPrivateKey: Uint8Array): RemoteAccessChallenge {
    this.cancel();
    const authority = validAuthority(this.current());
    if (!authority || toBase64Url(publicKeyOf(hostPrivateKey)) !== authority.scope.hostKey)
      throw new Error('No hay autorización local para este reto.');
    const issuedAt = this.wallNow();
    const body: ChallengeBody = {
      ...authority.scope,
      version: 1,
      issuedAt,
      expiresAt: issuedAt + REMOTE_ACCESS_CHALLENGE_TTL_MS,
      challenge: toBase64Url(generateChallenge()),
      createChallenge: authority.scope.mode === 'enroll' ? toBase64Url(generateChallenge()) : null,
      factor: authority.factor,
    };
    const challenge = remoteAccessChallengeSchema.parse({
      ...body,
      signature: toBase64Url(sign(hostPrivateKey, hostContext, challengeParts(body))),
    });
    this.attempts.issue(
      challenge.challenge,
      structuredClone(challenge),
      issuedAt,
      REMOTE_ACCESS_CHALLENGE_TTL_MS,
    );
    return challenge;
  }

  async check(raw: unknown): Promise<{ factor: RemoteAccessFactor | null; consume(): boolean } | null> {
    const ref = z.object({ challenge: z.string().length(43) }).safeParse(raw);
    if (!ref.success) return null;
    const entry = this.attempts.take(ref.data.challenge);
    if (!entry || !entry.live()) return null;
    const c = entry.value;
    const live = () => {
      try {
        const a = validAuthority(this.current());
        return (
          entry.live() &&
          a !== null &&
          sameParts(scopeParts(a.scope), scopeParts(c)) &&
          sameFactor(a.factor, c.factor)
        );
      } catch {
        return false;
      }
    };
    const result = remoteAccessProofSchema.safeParse(raw);
    if (!result.success || !live()) return null;
    const proof = result.data;
    if (proof.sessionId !== c.sessionId) return null;
    // El reto firmado por el host fija el modo: espera aserción con Hello (factor) o al
    // crear credencial (enroll), nunca en la reconexión por sólo-clave. El proof debe
    // coincidir, así una aserción no cuela en un reto de sólo-clave ni al revés.
    const assertionExpected = c.factor !== null || c.createChallenge !== null;
    if (assertionExpected !== (proof.assertion !== undefined)) return null;
    // La firma del par (clave del portátil ya emparejado) es obligatoria en ambos caminos.
    if (
      !verify(
        fromBase64Url(c.peerKey),
        REMOTE_ACCESS_PROOF_CONTEXT,
        remoteAccessProofParts(c, proof),
        fromBase64Url(proof.pairSignature),
      )
    )
      return null;
    let factor: RemoteAccessFactor | null = null;
    if (proof.assertion !== undefined) {
      if (proof.credentialId === undefined || proof.spki === undefined) return null;
      factor = { credentialId: proof.credentialId, spki: proof.spki };
      if (!independentFactor(c, factor) || (c.factor !== null && !sameFactor(c.factor, factor)))
        return null;
      if (
        !(await verifyLocalFactorAssertion(
          REMOTE_ACCESS_CONTROLLER_ORIGIN,
          c.challenge,
          factor,
          proof.assertion,
        )) ||
        !live()
      )
        return null;
    }
    const resolved = factor;
    let unused = true;
    return {
      factor: resolved === null ? null : Object.freeze(resolved),
      consume() {
        if (!unused) return false;
        unused = false;
        return live();
      },
    };
  }
}
