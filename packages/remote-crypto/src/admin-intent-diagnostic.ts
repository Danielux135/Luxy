import { z } from 'zod';
import { canonicalPublicKey, fromBase64Url, sign, toBase64Url, verify } from './identity.js';
import { requireLocalDiagnosticOrigin, verifyDiagnosticFactor } from './webauthn-diagnostic.js';

const id = z.string().uuid().toLowerCase();
const scope = { host: id, admin: id, target: id };
const intentSchema = z
  .discriminatedUnion('action', [
    z.object({ ...scope, action: z.literal('cut'), session: id }).strict(),
    z.object({ ...scope, action: z.literal('revoke') }).strict(),
  ])
  .refine((intent) => new Set([intent.host, intent.admin, intent.target]).size === 3);
export type DiagnosticAdminIntent = z.infer<typeof intentSchema>;

/** Estado proporcionado por el anfitrión de prueba. Cambia grantId al retirar y volver a conceder el rol. */
export interface DiagnosticAdminGrant {
  host: string;
  admin: string;
  target: string;
  grantId: string;
  pairKey: string;
  targetKey: string;
  credentialId: string;
  spki: string;
  activeSession: string | null;
}
type Lookup = (admin: string, target: string) => Readonly<DiagnosticAdminGrant> | null;
type Challenge = { id: string; challenge: string };
interface Attempt extends Challenge {
  intent: DiagnosticAdminIntent;
  grant: DiagnosticAdminGrant;
  wallDeadline: number;
  monotonicDeadline: number;
}
const proofSchema = z
  .object({ pairSignature: z.string().regex(/^[A-Za-z0-9_-]{86}$/), assertion: z.unknown() })
  .strict();
const context = 'luxy.diagnostic.admin-intent.v1';
const ttl = 60_000;

function binding(intent: DiagnosticAdminIntent) {
  return JSON.stringify([
    intent.host,
    intent.admin,
    intent.target,
    intent.action,
    intent.action === 'cut' ? intent.session : null,
  ]);
}

export function signDiagnosticIntent(
  privateKey: Uint8Array,
  intent: DiagnosticAdminIntent,
  challenge: Challenge,
): string {
  return toBase64Url(
    sign(privateKey, context, [
      challenge.id,
      challenge.challenge,
      binding(intentSchema.parse(intent)),
    ]),
  );
}

/** Diagnóstico sin efectos. La resolución de autoridad se inyecta desde el anfitrión de prueba. */
export class AdminIntentDiagnostic {
  private pending: Attempt | null = null;
  private generation = 0;
  constructor(
    private readonly origin: string,
    private readonly lookup: Lookup,
    private readonly wallNow = Date.now,
    private readonly monotonicNow = () => performance.now(),
  ) {
    requireLocalDiagnosticOrigin(origin);
  }

  private grantFor(intent: DiagnosticAdminIntent): DiagnosticAdminGrant | null {
    const g = this.lookup(intent.admin, intent.target);
    if (
      !g ||
      g.host !== intent.host ||
      g.admin !== intent.admin ||
      g.target !== intent.target ||
      !id.safeParse(g.grantId).success ||
      !g.credentialId ||
      !g.spki ||
      canonicalPublicKey(g.pairKey) !== g.pairKey ||
      canonicalPublicKey(g.targetKey) !== g.targetKey ||
      g.pairKey === g.targetKey ||
      (intent.action === 'cut' && g.activeSession !== intent.session)
    )
      return null;
    return { ...g };
  }

  issue(raw: unknown): Challenge {
    this.pending = null;
    this.generation++;
    const intent = intentSchema.parse(raw),
      grant = this.grantFor(intent);
    if (!grant) throw new Error('La autoridad local de prueba no permite esta intención.');
    const challenge = {
      id: crypto.randomUUID(),
      challenge: toBase64Url(crypto.getRandomValues(new Uint8Array(32))),
    };
    this.pending = {
      ...challenge,
      intent,
      grant,
      wallDeadline: this.wallNow() + ttl,
      monotonicDeadline: this.monotonicNow() + ttl,
    };
    return challenge;
  }

  private live(attempt: Attempt): boolean {
    return this.wallNow() < attempt.wallDeadline && this.monotonicNow() < attempt.monotonicDeadline;
  }

  private stillAuthorized(attempt: Attempt): boolean {
    const current = this.grantFor(attempt.intent),
      initial = attempt.grant;
    return (
      current !== null &&
      current.grantId === initial.grantId &&
      current.pairKey === initial.pairKey &&
      current.targetKey === initial.targetKey &&
      current.credentialId === initial.credentialId &&
      current.spki === initial.spki
    );
  }

  async check(attemptId: string, rawIntent: unknown, rawProof: unknown): Promise<boolean> {
    const attempt = this.pending;
    if (!attempt || attempt.id !== attemptId) return false;
    this.pending = null;
    const generation = this.generation;
    const intent = intentSchema.safeParse(rawIntent),
      proof = proofSchema.safeParse(rawProof);
    if (!intent.success || !proof.success || binding(intent.data) !== binding(attempt.intent))
      return false;
    try {
      if (!this.live(attempt) || !this.stillAuthorized(attempt)) return false;
      const signature = fromBase64Url(proof.data.pairSignature);
      if (
        toBase64Url(signature) !== proof.data.pairSignature ||
        !verify(
          fromBase64Url(attempt.grant.pairKey),
          context,
          [attempt.id, attempt.challenge, binding(attempt.intent)],
          signature,
        )
      )
        return false;
      const verified = await verifyDiagnosticFactor(
        this.origin,
        attempt.challenge,
        attempt.grant,
        proof.data.assertion,
        attempt.grant.pairKey,
      );
      return (
        verified &&
        this.stillAuthorized(attempt) &&
        generation === this.generation &&
        this.live(attempt)
      );
    } catch {
      return false;
    }
  }
}
