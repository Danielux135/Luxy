import { z } from 'zod';
import {
  allowedSignal,
  parseRemoteFrame,
  realtimeTicketSchema,
  REALTIME_TICKET_TTL_MS,
  REMOTE_SOCKET_PROTOCOL,
  type RealtimeTicket,
} from './realtime-ticket.js';
import {
  signalingMessageSchema,
  type SignalingChannel,
  type SignalingListener,
  type SignalingMessage,
  type SignalingTransport,
} from './signaling.js';

export interface GatewaySignalingOptions {
  gatewayUrl: string;
  self: string;
  peerDeviceId: string;
  issueTicket: (sessionId: string | null) => Promise<RealtimeTicket>;
  onDisconnect?: (sessionId: string | null) => void;
  openSocket?: (url: string, protocols: string[]) => WebSocket;
}
const incoming = z.discriminatedUnion('op', [
  z.object({ op: z.literal('ack'), ref: z.number().int().positive(), ok: z.boolean() }).strict(),
  z.object({ op: z.literal('refreshed'), expiresAt: z.number().int().positive() }).strict(),
  z.object({ op: z.literal('signal'), message: signalingMessageSchema.strict() }).strict(),
]);
const WAIT_MS = 10_000;
type Timer = ReturnType<typeof setTimeout>;
interface LocalTicket extends RealtimeTicket {
  wallDeadline: number;
  monotonicDeadline: number;
}

function remainingMs(ticket: LocalTicket): number {
  return Math.max(0, Math.floor(Math.min(
    ticket.wallDeadline - Date.now(), ticket.monotonicDeadline - performance.now(),
  )));
}

export class GatewaySignalingTransport implements SignalingTransport {
  private readonly socketOrigin: string;
  constructor(private readonly options: GatewaySignalingOptions) {
    const origin = new URL(options.gatewayUrl);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
    if (
      (origin.protocol !== 'https:' && !(local && origin.protocol === 'http:')) ||
      origin.username ||
      origin.password ||
      origin.search ||
      origin.hash
    )
      throw new Error('origen de gateway invalido');
    origin.protocol = origin.protocol === 'https:' ? 'wss:' : 'ws:';
    this.socketOrigin = origin.origin;
  }

  async open(sessionId: string, self: string): Promise<SignalingChannel> {
    if (self !== this.options.self) throw new Error('identidad de canal incorrecta');
    return this.connect(sessionId);
  }

  async listenRequests(listener: SignalingListener): Promise<SignalingChannel> {
    return this.connect(null, 'host', listener);
  }

  async sendRequest(message: SignalingMessage): Promise<void> {
    const channel = await this.connect(null, 'controller');
    try {
      await channel.send(message);
    } finally {
      await channel.close();
    }
  }

  private async connect(
    sessionId: string | null,
    role?: RealtimeTicket['role'],
    listener?: SignalingListener,
  ) {
    const issue = async (): Promise<LocalTicket> => {
      const wallStart = Date.now(), monotonicStart = performance.now();
      let timer: Timer | undefined;
      let t: RealtimeTicket;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('el permiso no llegó a tiempo')), REALTIME_TICKET_TTL_MS);
        });
        t = realtimeTicketSchema.parse(await Promise.race([this.options.issueTicket(sessionId), timeout]));
      } finally {
        clearTimeout(timer);
      }
      const remaining = t.expiresAt - Date.now();
      if (
        new URL(t.url).origin !== this.socketOrigin ||
        t.self !== this.options.self ||
        t.peerDeviceId !== this.options.peerDeviceId ||
        t.self === t.peerDeviceId ||
        t.sessionId !== sessionId ||
        (role && role !== t.role) ||
        remaining < 1000 ||
        remaining > REALTIME_TICKET_TTL_MS + 5000
      ) {
        throw new Error('permiso de canal incorrecto o caducado');
      }
      // La red y los cambios del reloj civil nunca vuelven a iniciar el plazo.
      const ticket = {
        ...t, wallDeadline: Math.min(t.expiresAt, wallStart + REALTIME_TICKET_TTL_MS),
        monotonicDeadline: Math.min(performance.now() + remaining, monotonicStart + REALTIME_TICKET_TTL_MS),
      };
      if (!remainingMs(ticket)) throw new Error('permiso de canal caducado');
      return ticket;
    };
    const ticket = await issue();
    const create = this.options.openSocket ?? ((url, protocols) => new WebSocket(url, protocols));
    const socket = create(ticket.url, [REMOTE_SOCKET_PROTOCOL, ticket.token]);
    const channel = new GatewayChannel(socket, ticket, issue, this.options.onDisconnect);
    if (listener) channel.subscribe(listener);
    await channel.ready();
    return channel;
  }
}

class GatewayChannel implements SignalingChannel {
  private readonly listeners = new Set<SignalingListener>();
  private readonly pending = new Map<number, { finish: (ok: boolean) => void }>();
  private ref = 0;
  private active = false;
  closed = false;
  private refreshTimer?: Timer;
  private expiryTimer?: Timer;
  private proposed: LocalTicket | null = null;

  constructor(
    private readonly socket: WebSocket,
    private ticket: LocalTicket,
    private readonly issue: () => Promise<LocalTicket>,
    private readonly disconnected?: (sid: string | null) => void,
  ) {}

  ready(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.finish();
        reject(new Error('el canal no responde'));
      }, Math.min(WAIT_MS, remainingMs(this.ticket)));
      const failed = () => {
        clearTimeout(timer);
        this.finish();
        reject(new Error('canal de senalizacion cerrado'));
      };
      this.socket.addEventListener('error', failed);
      this.socket.addEventListener('close', failed);
      this.socket.addEventListener('message', (ev) => this.receive(ev.data));
      this.socket.addEventListener(
        'open',
        () => {
          if (this.closed) return;
          clearTimeout(timer);
          if (this.socket.protocol !== REMOTE_SOCKET_PROTOCOL || !remainingMs(this.ticket)) {
            failed();
            return;
          }
          this.active = true;
          this.schedule();
          resolve();
        },
        { once: true },
      );
    });
  }

  authorizationRemainingMs(): number {
    if (this.closed || !this.active) return 0;
    const remaining = remainingMs(this.ticket);
    if (!remaining) this.finish();
    return remaining;
  }

  private schedule(): void {
    clearTimeout(this.expiryTimer);
    clearTimeout(this.refreshTimer);
    const remaining = remainingMs(this.ticket);
    this.expiryTimer = setTimeout(() => this.finish(), remaining);
    this.refreshTimer = setTimeout(
      () => {
        void this.renew();
      },
      Math.max(1, remaining * 0.65),
    );
  }

  private async renew(): Promise<void> {
    try {
      if (!this.authorizationRemainingMs()) return;
      const fresh = await this.issue();
      if (!this.authorizationRemainingMs()) return;
      if (
        fresh.role !== this.ticket.role ||
        fresh.url !== this.ticket.url ||
        fresh.token === this.ticket.token ||
        fresh.expiresAt <= this.ticket.expiresAt
      ) {
        this.finish();
        return;
      }
      this.proposed = fresh;
      this.socket.send(JSON.stringify({ op: 'refresh', token: fresh.token }));
    } catch {
      this.finish();
    }
  }

  private receive(raw: unknown): void {
    if (!this.authorizationRemainingMs()) return;
    const parsed = incoming.safeParse(parseRemoteFrame(raw));
    if (!parsed.success) {
      this.finish();
      return;
    }
    const frame = parsed.data;
    if (frame.op === 'ack') {
      this.pending.get(frame.ref)?.finish(frame.ok);
    } else if (frame.op === 'refreshed') {
      if (!this.proposed || frame.expiresAt !== this.proposed.expiresAt || !remainingMs(this.proposed)) {
        this.finish();
        return;
      }
      this.ticket = this.proposed;
      this.proposed = null;
      this.schedule();
    } else {
      const sender = {
        self: this.ticket.peerDeviceId,
        peerDeviceId: this.ticket.self,
        role: this.ticket.role === 'host' ? ('controller' as const) : ('host' as const),
        sessionId: this.ticket.sessionId,
      };
      const signal = allowedSignal(frame.message, sender);
      if (!signal) {
        this.finish();
        return;
      }
      for (const listener of this.listeners) listener(signal);
    }
  }

  subscribe(listener: SignalingListener): () => void {
    if (this.closed) throw new Error('canal cerrado');
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async send(message: SignalingMessage): Promise<void> {
    if (
      !this.authorizationRemainingMs() ||
      this.pending.size >= 64 ||
      !allowedSignal(message, this.ticket)
    )
      throw new Error('envio de senal no permitido');
    const ref = ++this.ref;
    const data = JSON.stringify({ op: 'signal', ref, message });
    return new Promise((resolve, reject) => {
      const finish = (ok: boolean) => {
        clearTimeout(timer);
        this.pending.delete(ref);
        if (ok) resolve();
        else reject(new Error('el par no recibio la senal'));
      };
      const timer = setTimeout(() => finish(false), WAIT_MS);
      this.pending.set(ref, { finish });
      try {
        this.socket.send(data);
      } catch {
        finish(false);
      }
    });
  }

  private finish(notify = true): void {
    if (this.closed) return;
    this.closed = true;
    this.proposed = null;
    clearTimeout(this.refreshTimer);
    clearTimeout(this.expiryTimer);
    this.listeners.clear();
    for (const op of this.pending.values()) op.finish(false);
    try {
      this.socket.close();
    } catch {
      /* el transporte ya ha cerrado */
    }
    if (notify && this.active) this.disconnected?.(this.ticket.sessionId);
  }
  async close(): Promise<void> {
    this.finish(false);
  }
}
