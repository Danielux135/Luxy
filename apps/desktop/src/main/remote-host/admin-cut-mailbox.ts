import {
  createAdminEnrollmentOffer,
  sameAdminEnrollmentPins,
  unsealAdminEnrollmentResponse,
  verifyAdminEnrollmentOffer,
  type AdminEnrollmentChallenge,
  type AdminEnrollmentOffer,
  type AdminEnrollmentResponse,
} from '@luxy/remote-crypto';
import type { EnrollmentMailboxPacket } from '../remote-client.js';
import type { HostCutEnrollment, PinsReader } from './admin-cut-enrollment.js';

export interface EnrollmentMailboxPort {
  publishEnrollment(peerDeviceId: string, offer: AdminEnrollmentOffer): Promise<void>;
  readEnrollment(peerDeviceId: string): Promise<EnrollmentMailboxPacket | null>;
  clearEnrollment(peerDeviceId: string, id: string): Promise<void>;
}

interface Delivery {
  token: symbol;
  challenge: AdminEnrollmentChallenge;
  port: EnrollmentMailboxPort;
  keys: Awaited<ReturnType<typeof createAdminEnrollmentOffer>> | null;
  state: 'preparing' | 'publishing' | 'ready' | 'reading';
}

/** Buzón opcional del host. Sólo la bandeja inicia una publicación o una lectura. */
export class HostCutMailbox {
  private pending: Delivery | null = null;
  constructor(private readonly ceremony: HostCutEnrollment) {}

  owns(token: symbol): boolean {
    return this.pending?.token === token;
  }

  ready(token: symbol): boolean {
    return this.owns(token) && this.pending?.state === 'ready';
  }

  private eligible(d: Delivery, readPins: PinsReader): boolean {
    const pins = readPins();
    return (
      this.pending === d &&
      this.ceremony.current()?.token === d.token &&
      !!pins &&
      sameAdminEnrollmentPins(pins, d.challenge)
    );
  }

  private clear(d: Delivery): void {
    void d.port.clearEnrollment(d.challenge.peerId, d.challenge.id).catch(() => {});
  }

  dismiss(token: symbol): void {
    const d = this.pending;
    if (!d || d.token !== token) return;
    this.pending = null;
    d.keys = null;
    if (d.state !== 'preparing') this.clear(d);
  }

  async publish(
    token: symbol,
    challenge: AdminEnrollmentChallenge,
    signingKey: Uint8Array,
    port: EnrollmentMailboxPort,
    readPins: PinsReader,
  ): Promise<boolean> {
    if (this.pending || this.ceremony.current()?.token !== token) return false;
    const d: Delivery = { token, challenge, port, keys: null, state: 'preparing' };
    this.pending = d;
    try {
      if (!this.eligible(d, readPins)) return false;
      d.keys = await createAdminEnrollmentOffer(challenge, signingKey);
      if (!this.eligible(d, readPins)) return false;
      d.state = 'publishing';
      await port.publishEnrollment(challenge.peerId, d.keys.offer);
      // El servidor puede procesar una publicación después del descarte inicial.
      if (!this.eligible(d, readPins)) {
        this.clear(d);
        return false;
      }
      d.state = 'ready';
      return true;
    } finally {
      if (d.state !== 'ready') {
        d.keys = null;
        this.ceremony.cancel(token);
      }
    }
  }

  async collect(
    token: symbol,
    readPins: PinsReader,
    confirm: () => Promise<boolean>,
  ): Promise<'saved' | 'waiting' | 'invalid'> {
    const d = this.pending;
    if (!d || d.token !== token || !this.ready(token) || !this.eligible(d, readPins))
      return 'invalid';
    d.state = 'reading';
    try {
      const packet = await d.port.readEnrollment(d.challenge.peerId);
      if (!this.eligible(d, readPins) || !d.keys) return 'invalid';
      if (!packet) return 'waiting';
      const expected = d.keys.offer;
      if (
        packet.id !== d.challenge.id ||
        packet.expiresAt !== d.challenge.expiresAt ||
        packet.challenge.signature !== expected.signature ||
        !verifyAdminEnrollmentOffer(packet.challenge, d.challenge)
      )
        return 'invalid';
      if (!packet.reply) return 'waiting';
      const response: AdminEnrollmentResponse | null = await unsealAdminEnrollmentResponse(
        expected,
        d.keys.privateKey,
        packet.reply,
        d.challenge,
      );
      if (!response || !this.eligible(d, readPins)) return 'invalid';
      const saved = await this.ceremony.finish(
        token,
        () => JSON.stringify(response),
        readPins,
        confirm,
      );
      return saved ? 'saved' : 'invalid';
    } finally {
      if (this.pending === d) d.state = 'ready';
    }
  }
}
