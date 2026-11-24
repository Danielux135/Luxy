import { fromBase64Url, toBase64Url, verify, type SigningContext } from './identity.js';
import { verifyLocalFactorAssertion, type DiagnosticFactorPin } from './webauthn-diagnostic.js';

/** Tomar el reto lo consume antes de esperar al autenticador. Un alta nueva o una
 * cancelación invalidan también las comprobaciones que están esperando a WebCrypto. */
export class AdminAttemptSlot<T> {
  private generation = 0;
  private pending: {
    id: string;
    value: T;
    start: number;
    end: number;
    monotonicEnd: number;
  } | null = null;
  constructor(
    private readonly wallNow: () => number,
    private readonly monotonicNow: () => number,
  ) {}
  cancel(): void {
    this.generation++;
    this.pending = null;
  }
  issue(id: string, value: T, start: number, ttl: number): void {
    this.cancel();
    this.pending = { id, value, start, end: start + ttl, monotonicEnd: this.monotonicNow() + ttl };
  }
  take(id: string): { value: T; live: () => boolean } | null {
    const attempt = this.pending,
      generation = this.generation;
    if (!attempt || id !== attempt.id) return null;
    this.pending = null;
    return {
      value: attempt.value,
      live: () => {
        const now = this.wallNow();
        return (
          this.generation === generation &&
          now >= attempt.start &&
          now < attempt.end &&
          this.monotonicNow() < attempt.monotonicEnd
        );
      },
    };
  }
}

export async function verifyAdministrativeProof(
  context: SigningContext,
  parts: readonly string[],
  peerKey: string,
  pairSignature: string,
  origin: string,
  nonce: string,
  factor: DiagnosticFactorPin,
  assertion: unknown,
): Promise<boolean> {
  try {
    const signature = fromBase64Url(pairSignature);
    if (
      toBase64Url(signature) !== pairSignature ||
      !verify(fromBase64Url(peerKey), context, parts, signature)
    )
      return false;
    return await verifyLocalFactorAssertion(origin, nonce, factor, assertion, peerKey);
  } catch {
    return false;
  }
}
