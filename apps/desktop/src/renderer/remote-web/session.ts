import {
  fingerprintsUnchanged,
  fromBase64Url,
  signWebCrypto,
  toBase64Url,
  verifySdp,
} from '@luxy/remote-crypto';
import {
  GatewaySignalingTransport,
  nextEnvelope,
  realtimeTicketSchema,
  requiredCapability,
  signalingMessage,
  type ControlMessage,
  type SignalingChannel,
  type SignalingMessage,
} from '@luxy/remote-protocol';
import { z } from 'zod';
import {
  channelForMessage,
  DATA_CHANNEL_LABEL,
  inputProtectionSchema,
  MAX_CONTROL_BYTES,
  type DataChannelKind,
} from '../../shared/capture-ipc.js';
import { signedPost } from './gateway.js';
import type { Pairing, ViewerIdentity } from './store.js';

const offerSchema = z.object({
  role: z.literal('offer'),
  sessionId: z.string().uuid(),
  sdp: z.string().min(1).max(65536),
  signature: z.string().min(84).max(90),
});
const candidateSchema = z.object({
  candidate: z.string().max(1024),
  sdpMid: z.string().max(64).nullable(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable(),
});
const grantSchema = z.object({
  granted: z
    .array(z.enum(['view', 'control']))
    .min(1)
    .max(2),
});
const monitorSchema = z
  .object({
    type: z.literal('monitors'),
    monitors: z
      .array(z.object({ id: z.string().min(1).max(64), label: z.string().min(1).max(64) }))
      .min(1)
      .max(16),
    selectedId: z.string().min(1).max(64),
  })
  .refine(
    (m) =>
      new Set(m.monitors.map((item) => item.id)).size === m.monitors.length &&
      m.monitors.some((item) => item.id === m.selectedId),
  );
export type Monitors = z.infer<typeof monitorSchema>;
const hostNoticeSchema = z.union([monitorSchema, inputProtectionSchema]);

export function readHostNotice(raw: unknown): z.infer<typeof hostNoticeSchema> | null {
  if (typeof raw !== 'string' || raw.length > 16384) return null;
  try {
    const result = hostNoticeSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function trustedOffer(
  payload: unknown,
  sid: string,
  hostKey: string,
  previous: readonly string[],
) {
  const offer = offerSchema.parse(payload);
  const verdict = verifySdp(offer, {
    expectedRole: 'offer',
    expectedSession: sid,
    pinnedPublicKey: fromBase64Url(hostKey),
  });
  if (
    !verdict.ok ||
    (previous.length > 0 && !fingerprintsUnchanged(previous, verdict.fingerprints))
  ) {
    throw new Error('No se ha podido autenticar la oferta del host emparejado.');
  }
  return verdict;
}

interface ViewerHooks {
  status: (status: string) => void;
  media: (stream: MediaStream) => void;
  monitors: (monitors: Monitors) => void;
  textAvailable?: (available: boolean) => void;
  ended: (reason: string) => void;
}

export class ViewerSession {
  private readonly sid = crypto.randomUUID();
  private readonly credentials: GatewaySignalingTransport;
  private signal: SignalingChannel | null = null;
  private peer: RTCPeerConnection | null = null;
  private readonly channels = new Map<DataChannelKind, RTCDataChannel>();
  private readonly counters = { input: { seq: 0 }, control: { seq: 0 } };
  private readonly remoteIce: RTCIceCandidateInit[] = [];
  private readonly localIce: RTCIceCandidateInit[] = [];
  private fingerprints: string[] = [];
  private granted: ('view' | 'control')[] = [];
  private answerSent = false;
  private inputPaused = false;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly pair: Pairing,
    private readonly identity: ViewerIdentity,
    gateway: string,
    private readonly control: boolean,
    private readonly hooks: ViewerHooks,
  ) {
    this.credentials = new GatewaySignalingTransport({
      self: pair.deviceId,
      peerDeviceId: pair.hostId,
      gatewayUrl: gateway,
      issueTicket: async (sessionId) => {
        const body = { peerDeviceId: pair.hostId, sessionId };
        return realtimeTicketSchema.parse(
          await signedPost(identity, pair.deviceId, '/api/remote/signaling/ticket', body),
        );
      },
      onDisconnect: () => this.close('Se ha perdido la señalización.'),
    });
  }

  async start(): Promise<void> {
    this.timer = setTimeout(
      () => this.close('La espera de autorización o conexión ha caducado.'),
      100000,
    );
    const ch = await this.credentials.open(this.sid, this.pair.deviceId);
    if (this.closed) {
      await ch.close();
      return;
    }
    this.signal = ch;
    let order = Promise.resolve();
    let queued = 0;
    ch.subscribe((message) => {
      if (this.closed || message.from !== this.pair.hostId || message.sessionId !== this.sid)
        return;
      if (++queued > 128) {
        this.close('Demasiados mensajes en espera.');
        return;
      }
      order = order
        .then(() => this.receive(message))
        .catch(() => this.close('La negociación con el host ha fallado.'))
        .finally(() => {
          queued--;
        });
    });
    await this.credentials.sendRequest(
      signalingMessage('session.request', this.sid, this.pair.deviceId, {
        type: 'session.request',
        deviceId: this.pair.deviceId,
        requested: this.control ? ['view', 'control'] : ['view'],
        mode: 'attended',
      }),
    );
  }

  private async publish(kind: SignalingMessage['kind'], payload: unknown) {
    if (this.closed || !this.signal) return;
    await this.signal.send(signalingMessage(kind, this.sid, this.pair.deviceId, payload));
  }

  private async receive(message: SignalingMessage) {
    if (this.closed) return;
    switch (message.kind) {
      case 'session.deny':
        this.close('El host ha rechazado la solicitud.', false);
        return;
      case 'session.end':
        this.close('El host ha terminado la sesión.', false);
        return;
      case 'session.accept': {
        const { granted } = grantSchema.parse(message.payload);
        if (
          this.granted.length ||
          !granted.includes('view') ||
          (!this.control && granted.includes('control'))
        )
          throw new Error();
        this.granted = granted;
        this.hooks.status('Autorización recibida. Autenticando la conexión…');
        return;
      }
      case 'ice.candidate': {
        const ice = candidateSchema.parse(message.payload);
        if (this.peer?.remoteDescription) await this.peer.addIceCandidate(ice);
        else if (this.remoteIce.length < 96) this.remoteIce.push(ice);
        else throw new Error();
        return;
      }
      case 'sdp.offer': {
        if (!this.granted.includes('view')) throw new Error();
        const verified = trustedOffer(
          message.payload,
          this.sid,
          this.pair.hostKey,
          this.fingerprints,
        );
        this.fingerprints = verified.fingerprints;
        const peer = this.peer ?? this.createPeer();
        this.answerSent = false;
        await peer.setRemoteDescription({ type: 'offer', sdp: verified.sdp });
        for (const ice of this.remoteIce.splice(0)) await peer.addIceCandidate(ice);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        const sdp = peer.localDescription?.sdp;
        if (!sdp) throw new Error();
        const signature = toBase64Url(
          await signWebCrypto(this.identity.privateKey, 'luxy.sdp.answer.v1', [this.sid, sdp]),
        );
        await this.publish('sdp.answer', { role: 'answer', sessionId: this.sid, sdp, signature });
        this.answerSent = true;
        for (const ice of this.localIce.splice(0)) await this.publish('ice.candidate', ice);
        return;
      }
      default:
        throw new Error();
    }
  }

  private createPeer() {
    const peer = new RTCPeerConnection({ iceServers: [] });
    this.peer = peer;
    peer.onicecandidate = ({ candidate }) => {
      if (this.closed || !candidate) return;
      const ice = {
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex,
      };
      if (this.answerSent)
        void this.publish('ice.candidate', ice).catch(() =>
          this.close('Fallo de señalización ICE.'),
        );
      else if (this.localIce.length < 96) this.localIce.push(ice);
      else this.close('Demasiados candidatos ICE.');
    };
    peer.ontrack = ({ track }) => {
      if (!this.closed && track.kind === 'video') this.hooks.media(new MediaStream([track]));
    };
    peer.onconnectionstatechange = () => {
      this.notifyTextAvailability();
      if (peer.connectionState === 'connected') {
        clearTimeout(this.timer);
        if (this.inputPaused) return;
        this.hooks.status(
          this.granted.includes('control')
            ? 'Conectado con control autorizado.'
            : 'Conectado en modo de visualización.',
        );
      } else if (['failed', 'disconnected', 'closed'].includes(peer.connectionState))
        this.close('La conexión con el host ha terminado.');
    };
    peer.ondatachannel = ({ channel }) => {
      const kind =
        channel.label === DATA_CHANNEL_LABEL.control
          ? 'control'
          : channel.label === DATA_CHANNEL_LABEL.input
            ? 'input'
            : null;
      if (
        this.closed ||
        !kind ||
        this.channels.has(kind) ||
        (kind === 'control' &&
          (!channel.ordered ||
            channel.maxRetransmits !== null ||
            channel.maxPacketLifeTime !== null))
      ) {
        channel.close();
        return;
      }
      this.channels.set(kind, channel);
      if (kind === 'control') {
        channel.onopen = () => this.notifyTextAvailability();
        this.notifyTextAvailability();
      }
      channel.onclose = () => this.close('Se ha cerrado un canal de la sesión.');
      if (kind === 'control')
        channel.onmessage = ({ data }) => {
          if (this.closed) return;
          const notice = readHostNotice(data);
          if (!notice) return;
          if (notice.type === 'monitors') {
            this.hooks.monitors(notice);
          } else if (this.granted.includes('control') && this.inputPaused !== notice.paused) {
            this.inputPaused = notice.paused;
            this.notifyTextAvailability();
            this.hooks.status(notice.paused
              ? 'Windows ha pausado el control remoto del ratón y el teclado en el host.'
              : 'El control remoto del ratón y el teclado se ha reanudado.');
          }
        };
    };
    return peer;
  }

  private notifyTextAvailability(): void {
    const available = !this.closed && !this.inputPaused && this.granted.includes('control') &&
      this.peer?.connectionState === 'connected' && this.channels.get('control')?.readyState === 'open';
    this.hooks.textAvailable?.(available);
  }

  send(message: ControlMessage): boolean {
    if (
      this.closed ||
      this.peer?.connectionState !== 'connected' ||
      !this.granted.includes(requiredCapability(message)) ||
      (message.type === 'key.text' && this.inputPaused)
    )
      return false;
    const kind = channelForMessage(message.type);
    const ch = this.channels.get(kind);
    if (ch?.readyState !== 'open') return false;
    if (ch.bufferedAmount > 65536) {
      if (kind === 'control') this.close('Se ha saturado el canal de control.');
      return false;
    }
    try {
      const raw = JSON.stringify({ ...nextEnvelope(this.sid, this.counters[kind]), msg: message });
      if (message.type === 'key.text' &&
          (!message.text.length || message.text.length > 4096 || new TextEncoder().encode(raw).length > MAX_CONTROL_BYTES))
        return false;
      ch.send(raw);
      return true;
    } catch {
      this.close('No se pudo entregar la entrada.');
      return false;
    }
  }

  close(reason: string, notify = true): void {
    if (this.closed) return;
    this.closed = true;
    this.notifyTextAvailability();
    clearTimeout(this.timer);
    const ch = this.signal;
    this.signal = null;
    this.peer?.close();
    this.channels.clear();
    this.hooks.ended(reason);
    if (ch) {
      const message = signalingMessage('session.end', this.sid, this.pair.deviceId, {
        cause: 'user_ended_local',
      });
      const sent = notify ? ch.send(message) : Promise.resolve();
      void sent
        .catch(() => undefined)
        .finally(() => ch.close())
        .catch(() => undefined);
    }
  }
}
