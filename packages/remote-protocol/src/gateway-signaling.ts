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
    const issue = async (): Promise<RealtimeTicket> => {
      const t = realtimeTicketSchema.parse(await this.options.issueTicket(sessionId));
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
      return t;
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
  private proposedExpiry: number | null = null;

  constructor(
    private readonly socket: WebSocket,
    private ticket: RealtimeTicket,
    private readonly issue: () => Promise<RealtimeTicket>,
    private readonly disconnected?: (sid: string | null) => void,
  ) {}

  ready(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.finish();
        reject(new Error('el canal no responde'));
      }, WAIT_MS);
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
          if (this.socket.protocol !== REMOTE_SOCKET_PROTOCOL) {
            failed();
            return;
          }
          this.active = true;
          this.schedule(this.ticket.expiresAt);
          resolve();
        },
        { once: true },
      );
    });
  }

  private schedule(expiresAt: number): void {
    clearTimeout(this.expiryTimer);
    clearTimeout(this.refreshTimer);
    const remaining = expiresAt - Date.now();
    this.expiryTimer = setTimeout(() => this.finish(), Math.max(0, remaining));
    this.refreshTimer = setTimeout(
      () => {
        void this.renew();
      },
      Math.max(1, remaining * 0.65),
    );
  }

  private async renew(): Promise<void> {
    try {
      const fresh = await this.issue();
      if (this.closed) return;
      if (
        fresh.role !== this.ticket.role ||
        fresh.url !== this.ticket.url ||
        fresh.expiresAt <= this.ticket.expiresAt
      ) {
        this.finish();
        return;
      }
      this.proposedExpiry = fresh.expiresAt;
      this.socket.send(JSON.stringify({ op: 'refresh', token: fresh.token }));
    } catch {
      this.finish();
    }
  }

  private receive(raw: unknown): void {
    if (this.closed) return;
    const parsed = incoming.safeParse(parseRemoteFrame(raw));
    if (!parsed.success) {
      this.finish();
      return;
    }
    const frame = parsed.data;
    if (frame.op === 'ack') {
      this.pending.get(frame.ref)?.finish(frame.ok);
    } else if (frame.op === 'refreshed') {
      if (frame.expiresAt !== this.proposedExpiry) {
        this.finish();
        return;
      }
      this.proposedExpiry = null;
      this.ticket = { ...this.ticket, expiresAt: frame.expiresAt };
      this.schedule(frame.expiresAt);
    } else {
      const sender = {
        self: this.ticket.peerDeviceId,
        peerDeviceId: this.ticket.self,
        role: this.ticket.role === 'host' ? ('controller' as const) : ('host' as const),
        sessionId: this.ticket.sessionId,
      };
      const signal = allowedSignal(frame.message, sender);
      if (!signal || Date.now() >= this.ticket.expiresAt) {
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
      this.closed ||
      !this.active ||
      this.pending.size >= 64 ||
      Date.now() >= this.ticket.expiresAt ||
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
