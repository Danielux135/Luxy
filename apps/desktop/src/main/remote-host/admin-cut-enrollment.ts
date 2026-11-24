import {
  AdminEnrollment,
  sameAdminEnrollmentPins,
  type AdminCutGrant,
  type AdminEnrollmentChallenge,
  type AdminEnrollmentPins,
} from '@luxy/remote-crypto';
import type { AdminCutStore } from './admin-cut-store.js';

const maxResponseBytes = 32 * 1024;
export type PinsReader = () => AdminEnrollmentPins | null;
interface Attempt {
  token: symbol;
  peerId: string;
  pins: AdminEnrollmentPins;
  verifier: AdminEnrollment;
  wallStart: number;
  expiresAt: number;
  monotonicStart: number;
  duration: number;
  busy: boolean;
}

/** Ceremonia del host abierto. Sólo conserva un intento volátil y una credencial de alcance limitado. */
export class HostCutEnrollment {
  private attempt: Attempt | null = null;
  private expiryTimer?: ReturnType<typeof setTimeout>;
  constructor(
    private readonly store: AdminCutStore,
    private readonly now = Date.now,
    private readonly monotonic = () => performance.now(),
    private readonly onClose?: (token: symbol) => void,
  ) {}

  private live(a: Attempt): boolean {
    const wall = this.now(),
      mono = this.monotonic();
    return (
      this.attempt === a &&
      wall >= a.wallStart &&
      wall < a.expiresAt &&
      mono >= a.monotonicStart &&
      mono - a.monotonicStart < a.duration
    );
  }

  current(): Pick<Attempt, 'token' | 'peerId' | 'busy'> | null {
    const a = this.attempt;
    if (a && !this.live(a)) this.cancel(a.token);
    return (
      this.attempt && {
        token: this.attempt.token,
        peerId: this.attempt.peerId,
        busy: this.attempt.busy,
      }
    );
  }

  cancel(token?: symbol): void {
    if (!this.attempt || (token !== undefined && this.attempt.token !== token)) return;
    clearTimeout(this.expiryTimer);
    this.expiryTimer = undefined;
    const closed = this.attempt.token;
    this.attempt.verifier.cancel();
    this.attempt = null;
    this.onClose?.(closed);
  }

  begin(
    pins: AdminEnrollmentPins,
    signingKey: Uint8Array,
  ): { token: symbol; text: string; challenge: AdminEnrollmentChallenge } {
    if (this.current())
      throw new Error('Termina o cancela el reto pendiente antes de iniciar otro.');
    if (this.store.inspect(pins))
      throw new Error(
        'Ese aparato ya tiene una credencial guardada. Revísala antes de iniciar otra alta.',
      );
    const verifier = new AdminEnrollment(this.now, this.monotonic);
    const monotonicStart = this.monotonic();
    const challenge = verifier.issue(pins, signingKey);
    const token = Symbol('alta de credencial');
    const duration = challenge.expiresAt - challenge.issuedAt;
    this.attempt = {
      token,
      peerId: pins.peerId,
      pins: { ...pins },
      verifier,
      wallStart: challenge.issuedAt,
      expiresAt: challenge.expiresAt,
      monotonicStart,
      duration,
      busy: false,
    };
    this.expiryTimer = setTimeout(() => this.cancel(token), duration);
    this.expiryTimer.unref?.();
    return { token, text: JSON.stringify(challenge), challenge };
  }

  async finish(
    token: symbol,
    readResponse: () => string,
    readPins: PinsReader,
    confirm: () => Promise<boolean>,
  ): Promise<boolean> {
    const a = this.attempt;
    if (!a || a.token !== token || a.busy || !this.live(a)) return false;
    a.busy = true;
    const current = () => {
      const currentPins = readPins();
      return this.live(a) && currentPins && sameAdminEnrollmentPins(currentPins, a.pins)
        ? currentPins
        : null;
    };
    try {
      if (!current()) return false;
      const text = readResponse();
      if (Buffer.byteLength(text, 'utf8') > maxResponseBytes) return false;
      let response: unknown;
      try {
        response = JSON.parse(text);
      } catch {
        return false;
      }
      const grant: AdminCutGrant | null = await a.verifier.check(response, current);
      if (!grant || !current() || !sameAdminEnrollmentPins(grant, a.pins) || !(await confirm()))
        return false;
      const confirmed = current();
      if (!confirmed) return false;
      this.store.save(grant, confirmed);
      return true;
    } finally {
      this.cancel(token);
    }
  }
}
