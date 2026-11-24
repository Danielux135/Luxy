import {
  AdminOrderVerifier,
  adminOrderIntentSchema,
  signAdminOrderReceipt,
  type AdminOrderAuthority,
  type AdminOrderChallenge,
  type AdminOrderIntent,
  type AdminOrderReceipt,
  type AdminOrderResult,
} from '@luxy/remote-crypto';

interface LocalOrderPort {
  authority(intent: AdminOrderIntent): AdminOrderAuthority | null;
  hostKey(): Uint8Array;
  apply(intent: AdminOrderIntent, authority: AdminOrderAuthority): Promise<AdminOrderResult | null>;
}

/** Ceremonia en proceso para el ensayo del host atendido. Cada respuesta consume su propio reto. */
export class LocalAdminOrders {
  private readonly verifier: AdminOrderVerifier;
  private pending: { busy: boolean } | null = null;
  constructor(
    private readonly host: LocalOrderPort,
    wallNow = Date.now,
    monotonicNow = () => performance.now(),
  ) {
    this.verifier = new AdminOrderVerifier(
      (intent) => host.authority(intent),
      wallNow,
      monotonicNow,
    );
  }

  cancel(): void {
    this.pending = null;
    this.verifier.cancel();
  }

  issue(intent: AdminOrderIntent): AdminOrderChallenge | null {
    this.cancel();
    try {
      const challenge = this.verifier.issue(intent, this.host.hostKey());
      this.pending = { busy: false };
      return challenge;
    } catch {
      return null;
    }
  }

  async execute(response: unknown): Promise<AdminOrderReceipt | null> {
    const attempt = this.pending;
    if (!attempt || attempt.busy) return null;
    attempt.busy = true;
    try {
      const verified = await this.verifier.check(response);
      if (!verified || this.pending !== attempt) return null;
      const c = verified.challenge;
      const intent = adminOrderIntentSchema.parse({
        adminId: c.peerId,
        targetId: c.targetId,
        action: c.action,
        sessionId: c.sessionId,
      });
      const scope = this.host.authority(intent);
      if (!scope || scope.grant.grantId !== c.grantId || scope.targetKey !== c.targetKey)
        return null;
      const key = this.host.hostKey();
      if (!verified.consume()) return null;
      const result = await this.host.apply(intent, scope);
      return result && signAdminOrderReceipt(verified.challenge, result, key);
    } catch {
      return null;
    } finally {
      if (this.pending === attempt) this.cancel();
    }
  }
}
