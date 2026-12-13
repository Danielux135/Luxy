import {
  fingerprintsUnchanged,
  fromBase64Url,
  signWebCrypto,
  toBase64Url,
  verifySdp,
  verifyRemoteAccessChallenge,
  remoteAccessProofParts,
  REMOTE_ACCESS_CONTROLLER_ORIGIN,
  REMOTE_ACCESS_PROOF_CONTEXT,
} from '@luxy/remote-crypto';
import {
  clockReached,
  GatewaySignalingTransport,
  nextEnvelope,
  qualityStateSchema,
  audioStateSchema,
  remoteAccessProofSchema,
  remoteAccessChallengeSchema,
  type AudioStatus,
  realtimeTicketSchema,
  requiredCapability,
  signalingMessage,
  type ControlMessage,
  type QualityState,
  type QualityOptions,
  type RemoteAccessChallenge,
  type RemoteAccessFactor,
  type RemoteAccessProof,
  type SignalingChannel,
  type SignalingMessage,
} from '@luxy/remote-protocol';
import { z } from 'zod';
import { ATTENDED_PERMISSIONS, FILE_LABEL, FILE_PERMISSIONS, type AttendedPermission } from '../../shared/remote-file-wire.js';
import type { ViewerFiles } from './viewer-files.js';
import {
  channelForMessage,
  DATA_CHANNEL_LABEL,
  inputProtectionSchema,
  inputRevokedSchema,
  MAX_CONTROL_BYTES,
  type DataChannelKind,
} from '../../shared/capture-ipc.js';
import { DirectCandidateHints } from '../../shared/direct-candidate.js';
import { readDirectIPv4, signedPost, usesWindowsViewerServer } from './gateway.js';
import { ViewerConnectionTrace, type ViewerEnd } from './connection-trace.js';
import type { Pairing, ViewerIdentity } from './store.js';
import { preferReceiveCodec } from './receive-codec.js';
import type { VideoCodec } from './video-settings.js';
import type { AccessResponse } from './access-prompt.js';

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
    .array(z.enum(ATTENDED_PERMISSIONS))
    .min(1)
    .max(ATTENDED_PERMISSIONS.length),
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
const hostNoticeSchema = z.union([monitorSchema, inputProtectionSchema, inputRevokedSchema, qualityStateSchema, audioStateSchema]);
export type ViewerAudioMode = 'off' | 'viewer-only' | 'both';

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
  media: (stream: MediaStream, firstFrame: () => void, receiver: RTCRtpReceiver) => void;
  audio?: (track: MediaStreamTrack) => void;
  audioStatus?: (status: AudioStatus) => void;
  permissions?: (granted: readonly AttendedPermission[]) => void;
  diagnostic?: (report: string) => void;
  monitors: (monitors: Monitors) => void;
  textAvailable?: (available: boolean) => void;
  inputProtection?: (paused: boolean) => void;
  inputRevoked?: () => void;
  accessChallenge?: (challenge: RemoteAccessChallenge) => void;
  enrolled?: (factor: RemoteAccessFactor | null) => void;
  qualityReady?: () => void;
  qualityState?: (state: QualityState) => void;
  ended: (reason: string) => void;
}

// En el acceso recordado por sólo-clave (sin Hello) no hay factor: el par se autentica
// con su clave ya emparejada y el reto no lleva credencial.
export type ViewerAccess = { mode: 'attended' | 'enroll' } | { mode: 'remembered'; factor: RemoteAccessFactor | null };

export class ViewerSession {
  readonly sid = crypto.randomUUID();
  private readonly credentials: GatewaySignalingTransport;
  private readonly trace: ViewerConnectionTrace;
  private signal: SignalingChannel | null = null;
  private peer: RTCPeerConnection | null = null;
  private readonly channels = new Map<DataChannelKind, RTCDataChannel>();
  private readonly counters = { input: { seq: 0 }, control: { seq: 0 } };
  private readonly remoteIce: RTCIceCandidateInit[] = [];
  private readonly localIce: RTCIceCandidateInit[] = [];
  private directHints?: DirectCandidateHints;
  private directAddressReady?: Promise<void>;
  private fingerprints: string[] = [];
  private granted: AttendedPermission[] = [];
  private readonly requested: AttendedPermission[];
  // `proven` marca que ya se envió un proof válido (con o sin factor); `proof` guarda el
  // factor del alta con Hello para recordarlo. La reconexión por sólo-clave marca `proven` sin `proof`.
  private access?: { challenge: RemoteAccessChallenge; proving: boolean; proven?: boolean; proof?: RemoteAccessFactor };
  private answerSent = false;
  private inputPaused = false;
  private closed = false;
  private qualityReady = false;
  private audioTimer: ReturnType<typeof setTimeout> | undefined;
  private audioAcknowledged = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly pair: Pairing,
    private readonly identity: ViewerIdentity,
    private readonly gateway: string,
    private readonly control: boolean,
    private readonly hooks: ViewerHooks,
    private readonly files?: ViewerFiles,
    private readonly receiveCodec: VideoCodec = 'auto',
    private readonly audioMode: ViewerAudioMode = 'off',
    private readonly accessRequest: ViewerAccess = { mode: 'attended' },
  ) {
    this.requested = ['view', ...(control ? ['control'] as const : []), ...(audioMode !== 'off' ? ['audio'] as const : []),
      ...(files ? FILE_PERMISSIONS : [])];
    this.trace = new ViewerConnectionTrace(hooks.diagnostic);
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
      onDisconnect: () => this.close('Se ha perdido la señalización.', true, 'signalLost'),
    });
  }

  async start(): Promise<void> {
    const { mode } = this.accessRequest;
    if (mode !== 'attended' && (this.files || location.origin !== REMOTE_ACCESS_CONTROLLER_ORIGIN))
      throw new Error('El acceso recordado requiere el visor integrado.');
    this.trace.mark('opening');
    this.timer = setTimeout(
      () => this.close(this.trace.timeoutMessage(this.peer?.iceConnectionState), true, 'expired'),
      100000,
    );
    const ch = await this.credentials.open(this.sid, this.pair.deviceId);
    if (this.closed) {
      await ch.close();
      return;
    }
    this.signal = ch;
    this.trace.mark('channelOpen');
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
        .catch(() => this.close('La negociación con el host ha fallado.', true, 'negotiationFailed'))
        .finally(() => {
          queued--;
        });
    });
    await this.credentials.sendRequest(
      signalingMessage('session.request', this.sid, this.pair.deviceId, {
        type: 'session.request',
        deviceId: this.pair.deviceId,
        requested: this.requested,
        mode: mode === 'remembered' ? 'unattended' : 'attended',
        ...(mode === 'enroll' ? { rememberable: true } : {}),
      }),
    );
    this.trace.mark('requestAck');
  }

  private async publish(kind: SignalingMessage['kind'], payload: unknown) {
    if (this.closed || !this.signal) return;
    await this.signal.send(signalingMessage(kind, this.sid, this.pair.deviceId, payload));
  }

  private async receive(message: SignalingMessage) {
    if (this.closed) return;
    const access = this.accessRequest;
    switch (message.kind) {
      case 'session.deny':
        this.close(access.mode !== 'remembered' ? 'El host ha rechazado la solicitud.'
          : (message.payload as { reason?: unknown } | null)?.reason === 'unattended_disabled'
            ? 'El otro PC ya no tiene guardado este acceso. Solicita asistencia puntual o, para volver a guardarlo, pulsa antes «Olvidar acceso recordado en este visor».'
            : 'El otro PC no autorizó el acceso recordado. Puedes solicitar asistencia puntual.', false, 'denied');
        return;
      case 'session.end':
        this.close('El host ha terminado la sesión.', false, 'endedByHost');
        return;
      case 'session.challenge': {
        // En un alta, el anfitrión decide si pide Hello (reto enroll) o recuerda la clave del
        // par sin Hello (reto connect sin factor); el visor acepta ambos y responde según el
        // reto. La reconexión recordada es siempre connect.
        const claimed = remoteAccessChallengeSchema.safeParse(message.payload);
        const expectMode: 'connect' | 'enroll' = access.mode === 'remembered' ? 'connect'
          : access.mode === 'enroll' && claimed.success && claimed.data.mode === 'connect' ? 'connect'
            : 'enroll';
        const checked = access.mode !== 'attended' &&
          location.origin === REMOTE_ACCESS_CONTROLLER_ORIGIN && this.hooks.accessChallenge &&
          verifyRemoteAccessChallenge(message.payload, {
            hostId: this.pair.hostId, peerId: this.pair.deviceId, hostKey: this.pair.hostKey, peerKey: this.identity.publicKey,
            gatewayOrigin: this.gateway, sessionId: this.sid, mode: expectMode, requested: this.requested,
          });
        if (!checked || this.access || this.granted.length ||
            checked.ceiling.some(right => right !== 'view' && right !== 'control' && right !== 'audio') ||
            (access.mode === 'enroll' && checked.ceiling.some(right => !(this.requested as readonly string[]).includes(right))) ||
            // El alta sólo-clave (reto connect dentro de un alta) no lleva factor Hello.
            (access.mode === 'enroll' && expectMode === 'connect' && checked.factor !== null) ||
            (access.mode === 'remembered' && (
              // El reto por sólo-clave no lleva factor; el recordado con Hello debe traer el guardado.
              (checked.factor === null) !== (access.factor === null) ||
              (checked.factor !== null && access.factor !== null &&
                (checked.factor.credentialId !== access.factor.credentialId || checked.factor.spki !== access.factor.spki))))) {
          this.close(access.mode === 'attended' ? 'El anfitrión envió un reto que no corresponde a esta solicitud.'
            : 'No se pudo verificar el reto de acceso recordado. Puedes solicitar asistencia puntual.');
          return;
        }
        this.access = { challenge: checked, proving: false };
        this.hooks.accessChallenge!(checked);
        return;
      }
      case 'session.accept': {
        const { granted } = grantSchema.parse(message.payload);
        const ceiling = this.access?.challenge.ceiling;
        if (
          this.granted.length || ((access.mode === 'remembered' || this.access) && !this.access?.proven) ||
          (ceiling && granted.some(right => !ceiling.includes(right))) ||
          !granted.includes('view') ||
          (!this.control && granted.includes('control')) ||
          (this.audioMode === 'off' && granted.includes('audio')) ||
          (!this.files && granted.some(cap => cap === 'file_send' || cap === 'file_receive'))
        )
          throw new Error();
        this.granted = granted;
        this.hooks.permissions?.(granted);
        this.trace.mark('accepted');
        this.hooks.status('Autorización recibida. Esperando la oferta del host…');
        return;
      }
      case 'ice.candidate': {
        const ice = candidateSchema.parse(message.payload);
        if (ice.candidate) this.trace.mark('remoteIce');
        if (this.peer?.remoteDescription) await this.applyRemoteIce(this.peer, ice);
        else if (this.remoteIce.length < 96) this.remoteIce.push(ice);
        else throw new Error();
        return;
      }
      case 'sdp.offer': {
        if (!this.granted.includes('view')) throw new Error();
        this.trace.mark('offer');
        const verified = trustedOffer(
          message.payload,
          this.sid,
          this.pair.hostKey,
          this.fingerprints,
        );
        this.fingerprints = verified.fingerprints;
        // El alta —con Hello (factor) o sólo-clave (sin factor)— avisa al visor para que guarde
        // el acceso. La reconexión recordada no re-guarda nada.
        if (this.accessRequest.mode === 'enroll' && this.access?.proven) {
          this.hooks.enrolled?.(this.access.proof ?? null);
          this.access = undefined;
        }
        this.trace.mark('verified');
        const peer = this.peer ?? this.createPeer();
        this.answerSent = false;
        this.prepareDirectHints();
        await peer.setRemoteDescription({ type: 'offer', sdp: verified.sdp });
        this.trace.mark('remoteSet');
        for (const ice of this.remoteIce.splice(0)) await this.applyRemoteIce(peer, ice);
        preferReceiveCodec(peer, this.receiveCodec);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        const sdp = peer.localDescription?.sdp;
        if (!sdp) throw new Error();
        this.trace.mark('answerLocal');
        const signature = toBase64Url(
          await signWebCrypto(this.identity.privateKey, 'luxy.sdp.answer.v1', [this.sid, sdp]),
        );
        if (this.closed) return;
        this.trace.mark('answerSending');
        await this.publish('sdp.answer', { role: 'answer', sessionId: this.sid, sdp, signature });
        if (this.closed) return;
        this.trace.mark('answerAck');
        if (peer.connectionState !== 'connected') this.hooks.status('Respuesta enviada. Conectando con el host…');
        // Mientras llega cada acuse, los nuevos eventos se agregan a la misma cola.
        // Así el fin de la generación no adelanta a candidatos previos a la respuesta.
        while (!this.closed && this.localIce.length) await this.publishLocalIce(this.localIce.shift()!);
        this.answerSent = !this.closed;
        return;
      }
      default:
        throw new Error();
    }
  }

  private async applyRemoteIce(peer: RTCPeerConnection, ice: RTCIceCandidateInit) {
    await peer.addIceCandidate(ice);
    if (ice.candidate) this.trace.mark('remoteIceApplied');
  }

  async submitAccess(challenge: RemoteAccessChallenge, response: AccessResponse): Promise<void> {
    const pending = this.access;
    const access = this.accessRequest;
    const live = () => !this.closed && !!this.signal && location.origin === REMOTE_ACCESS_CONTROLLER_ORIGIN &&
      this.access === pending && clockReached(Date.now(), challenge.issuedAt) && Date.now() < challenge.expiresAt;
    if (!pending || challenge !== pending.challenge || pending.proving || !live())
      throw new Error('La verificación ya no corresponde a esta sesión.');
    const { assertion } = response;
    let body: Omit<RemoteAccessProof, 'pairSignature'>;
    if (assertion === undefined) {
      // Reconexión por sólo-clave: sin aserción ni credencial; sólo la firma del par sobre el
      // reto, que el host sólo acepta si emitió un reto connect sin factor.
      if (response.credentialId !== undefined || response.spki !== undefined ||
          challenge.mode !== 'connect' || challenge.factor !== null ||
          (access.mode === 'remembered' && access.factor !== null))
        throw new Error('La verificación ya no corresponde a esta sesión.');
      body = { version: 1, sessionId: this.sid, challenge: challenge.challenge };
    } else {
      if (response.credentialId === undefined || response.spki === undefined ||
          response.credentialId !== assertion.credentialId ||
          (access.mode === 'remembered' && (access.factor === null ||
            access.factor.credentialId !== response.credentialId || access.factor.spki !== response.spki)))
        throw new Error('La verificación ya no corresponde a esta sesión.');
      body = { version: 1, sessionId: this.sid, challenge: challenge.challenge,
        credentialId: response.credentialId, spki: response.spki, assertion };
    }
    pending.proving = true;
    const pairSignature = toBase64Url(await signWebCrypto(this.identity.privateKey, REMOTE_ACCESS_PROOF_CONTEXT,
      remoteAccessProofParts(challenge, body)));
    if (!live()) throw new Error('El reto ha caducado o se ha cerrado la sesión.');
    const proof = remoteAccessProofSchema.parse({ ...body, pairSignature });
    // Sólo el alta con Hello guarda un factor para recordar; la de sólo-clave no deja factor.
    if (proof.credentialId !== undefined && proof.spki !== undefined)
      pending.proof = { credentialId: proof.credentialId, spki: proof.spki };
    pending.proven = true;
    await this.publish('session.proof', proof);
  }

  private prepareDirectHints(): void {
    const hints = new DirectCandidateHints((candidate, sdpMid, sdpMLineIndex) => {
      void this.publish('ice.candidate', { candidate, sdpMid, sdpMLineIndex }).then(
        () => this.trace.mark('directHintAck'),
        () => this.trace.mark('directHintLost'),
      );
    });
    this.directHints = hints;
    const localWindows = usesWindowsViewerServer();
    this.directAddressReady = (localWindows ? readDirectIPv4() : Promise.resolve(null)).then(address => {
      if (this.closed || this.directHints !== hints) return;
      if (!localWindows) this.trace.mark('nativeCandidatesOnly');
      else if (address === null) this.trace.mark('directAddressUnavailable');
      hints.setAddress(address);
    });
  }

  private async publishLocalIce(ice: RTCIceCandidateInit) {
    const hints = this.directHints;
    if (!ice.candidate) {
      // La marca de fin se envía después de los candidatos de su generación.
      // La espera no retiene las comprobaciones ICE ni los mensajes del otro extremo.
      void this.directAddressReady?.then(() => {
        if (!this.closed && hints === this.directHints) return this.publish('ice.candidate', ice);
      }).catch(() => this.close('Fallo de señalización ICE.'));
      return;
    }
    const sent = this.publish('ice.candidate', ice);
    hints?.add(ice.candidate, ice.sdpMid ?? null, ice.sdpMLineIndex ?? null);
    await sent;
    this.trace.mark('localIceAck');
  }

  private createPeer() {
    const peer = new RTCPeerConnection({ iceServers: [] });
    this.peer = peer;
    peer.onicecandidate = ({ candidate }) => {
      if (this.closed || !candidate) return;
      if (candidate.candidate) this.trace.mark('localIce');
      const ice = {
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex,
      };
      if (this.answerSent)
        void this.publishLocalIce(ice).catch(() =>
          this.close('Fallo de señalización ICE.'),
        );
      else if (this.localIce.length < 96) this.localIce.push(ice);
      else this.close('Demasiados candidatos ICE.');
    };
    peer.ontrack = ({ track, receiver }) => {
      if (this.closed) return;
      if (track.kind === 'audio') {
        if (this.granted.includes('audio')) this.hooks.audio?.(track);
        else track.stop();
        return;
      }
      if (track.kind !== 'video') return;
      this.trace.mark('videoTrack');
      this.hooks.media(new MediaStream([track]), () => {
        this.trace.mark('firstFrame');
        void this.trace.inspectSelectedRoute(peer);
      }, receiver);
    };
    peer.oniceconnectionstatechange = () => {
      if (this.closed) return;
      switch (peer.iceConnectionState) {
        case 'checking': this.trace.mark('checking'); break;
        case 'connected':
        case 'completed': this.trace.mark('iceConnected'); break;
        case 'failed': this.trace.mark('iceFailed'); break;
      }
    };
    peer.onconnectionstatechange = () => {
      if (this.closed) return;
      this.notifyTextAvailability();
      if (peer.connectionState === 'connected') {
        this.notifyQualityReady();
        this.trace.mark('connected');
        clearTimeout(this.timer);
        void this.trace.inspectSelectedRoute(peer);
        if (this.inputPaused) return;
        const status = this.granted.includes('control') ? 'Conectado con control autorizado.' : 'Conectado en modo de visualización.';
        const filesDenied = this.files && !this.granted.some(grant => grant === 'file_send' || grant === 'file_receive');
        this.hooks.status(filesDenied ? status + ' El host no concedió permisos de archivos.' : status);
      } else if (['failed', 'disconnected', 'closed'].includes(peer.connectionState)) {
        if (peer.iceConnectionState === 'failed') {
          this.close(this.trace.timeoutMessage(peer.iceConnectionState), true, 'iceFailed');
        } else if (peer.iceConnectionState === 'checking') {
          this.close('Se interrumpió WebRTC mientras comprobaba las rutas directas entre los equipos.', true, 'rtcFailed');
        } else {
          this.close('La conexión con el host ha terminado.', true, 'rtcFailed');
        }
      }
    };
    peer.ondatachannel = ({ channel }) => {
      if (channel.label === FILE_LABEL) {
        if (this.closed || !this.files) channel.close();
        else this.files.attach(this.sid, channel, this.granted);
        return;
      }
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
        channel.onopen = () => {
          this.notifyTextAvailability();
          this.notifyQualityReady();
        };
        this.notifyTextAvailability();
        this.notifyQualityReady();
      }
      channel.onclose = () => this.close('Se ha cerrado un canal de la sesión.');
      if (kind === 'control')
        channel.onmessage = ({ data }) => {
          if (this.closed) return;
          const notice = readHostNotice(data);
          if (!notice) return;
          if (notice.type === 'monitors') {
            this.hooks.monitors(notice);
          } else if (notice.type === 'quality.state') {
            this.hooks.qualityState?.(notice);
          } else if (notice.type === 'audio.state') {
            if (this.granted.includes('audio')) {
              this.audioAcknowledged = true;
              clearTimeout(this.audioTimer);
              this.hooks.audioStatus?.(notice.status);
            }
          } else if (notice.type === 'input.revoked') {
            if (!this.granted.includes('control')) return;
            this.granted = this.granted.filter(cap => cap !== 'control');
            this.inputPaused = true;
            this.hooks.inputRevoked?.();
            this.notifyTextAvailability();
            this.hooks.status('El anfitrión ha retirado el ratón y el teclado. Puedes seguir viendo la pantalla.');
          } else if (this.granted.includes('control') && this.inputPaused !== notice.paused) {
            this.inputPaused = notice.paused;
            this.hooks.inputProtection?.(notice.paused);
            this.notifyTextAvailability();
            this.hooks.status(notice.paused
              ? 'Ratón y teclado en pausa. Vuelve a una ventana del escritorio autorizado en el otro PC.'
              : 'El control remoto del ratón y el teclado se ha reanudado.');
          }
        };
    };
    return peer;
  }

  private notifyQualityReady(): void {
    if (this.closed || this.qualityReady || this.peer?.connectionState !== 'connected' ||
        this.channels.get('control')?.readyState !== 'open' || !this.granted.includes('view')) return;
    this.qualityReady = true;
    if (this.granted.includes('audio')) this.startAudio(0);
    this.hooks.qualityReady?.();
  }

  private startAudio(attempt: number): void {
    if (this.closed || this.audioAcknowledged) return;
    if (attempt === 10) {
      this.hooks.audioStatus?.('unavailable');
      return;
    }
    // El canal fiable puede abrirse antes de que el host marque la sesión como activa.
    this.send({ type: 'audio.start', muteHost: this.audioMode === 'viewer-only' });
    if (!this.closed) this.audioTimer = setTimeout(() => this.startAudio(attempt + 1), 1500);
  }

  setVideoQuality(options: QualityOptions): number | undefined {
    if (this.send({ type: 'quality.set', ...options })) return this.counters.control.seq;
    return undefined;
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
    const retryable = message.type === 'quality.set' || message.type === 'audio.start';
    if (ch.bufferedAmount > 65536) {
      if (kind === 'control' && !retryable) this.close('Se ha saturado el canal de control.');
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
      if (!retryable) this.close('No se pudo entregar la entrada.');
      return false;
    }
  }

  close(reason: string, notify = true, cause: ViewerEnd = 'ended'): void {
    if (this.closed) return;
    this.trace.finish(cause);
    this.closed = true;
    this.access = undefined;
    clearTimeout(this.audioTimer);
    this.directHints = undefined;
    this.directAddressReady = undefined;
    this.notifyTextAvailability();
    clearTimeout(this.timer);
    const ch = this.signal;
    this.signal = null;
    this.files?.close();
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
