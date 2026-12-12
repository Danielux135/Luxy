// orquestador de una sesion remota en el host.
//
// Este archivo une la maquina de estados, la captura, la senalizacion y la
// entrada, pero no conoce Electron ni koffi. Las fronteras se inyectan para que
// el orden de las protecciones se pueda probar sin mover el raton de nadie.
import { z } from 'zod';
import { fileConsentVisible, registerFileInputGuard } from './file-consent.js';
import type { RemoteFileEndpoint } from './remote-file-endpoint.js';
import type { FileDirection, FileFrame } from '../../shared/remote-file-wire.js';
import { clipAtWord } from '@luxy/shared';
import {
  RemoteSession,
  REALTIME_TICKET_TTL_MS,
  acceptSignaling,
  capabilitySchema,
  guardControlMessage,
  newReplayWindow,
  signalingMessage,
  type Capability,
  type ControlMessage,
  type ReplayWindow,
  type SessionEndCause,
  type SessionPolicy,
  type SignalingChannel,
  type SignalingKind,
  type SignalingTransport,
} from '@luxy/remote-protocol';
import {
  fingerprintsUnchanged,
  signSdp,
  type RemoteAccessVerifier,
  signLocalCutReceipt,
  type LocalCutReceipt,
  verifySdp,
  type PrivateKey,
  type PublicKey,
  type SignedSdp,
} from '@luxy/remote-crypto';
import {
  MAX_CONTROL_BYTES,
  channelMatches,
  withinControlLimit,
  type DataChannelKind,
  type CaptureDeadline,
  type FromCapture,
  type ToCapture,
} from '../../shared/capture-ipc.js';
import type { CapturableDisplay } from './display-sources.js';
import { DirectCandidateHints } from '../../shared/direct-candidate.js';
import { DIRECT_UDP_PORT, isPublicDirectIPv4 } from './direct-candidate.js';
import type { DispatchResult } from './input-dispatcher.js';
import { toPhysical } from './monitors.js';
import type { IndicatorState } from './session-indicator.js';
import type { AuditEndCause, SessionAuditEvent } from './session-audit.js';
import type { HostDiagnosticCause, HostDiagnosticStage, HostStartupTrace } from './startup-diagnostics.js';

const startupSignals = {
  'session.accept': { sending: 'accept_sending', sent: 'accept_sent', failed: 'accept_send_failed' },
  'sdp.offer': { sending: 'offer_sending', sent: 'offer_sent', failed: 'offer_send_failed' },
} as const;

const requestSchema = z.object({
  sessionId: z.string().uuid(),
  deviceId: z.string().uuid(),
  requested: z.array(capabilitySchema).min(1).max(8),
  mode: z.enum(['attended', 'unattended']).default('attended'),
  rememberable: z.literal(true).optional(),
});

const signedSdpSchema = z.object({
  role: z.enum(['offer', 'answer']),
  sessionId: z.string().uuid(),
  sdp: z.string().min(1).max(64 * 1024),
  signature: z.string().min(84).max(90),
});

const iceSchema = z.object({
  candidate: z.string().max(1024),
  sdpMid: z.string().max(64).nullable(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable(),
});

// Solo clasifica el mensaje para elegir canal. La unica funcion que lo convierte
// en una orden ejecutable sigue siendo guardControlMessage.
const controlTypeSchema = z.object({ msg: z.object({ type: z.string() }) });

export type SessionHostRequest = z.infer<typeof requestSchema>;

export interface SessionDecision {
  accepted: boolean;
  granted: readonly Capability[];
  enroll?: boolean;
}

export interface CaptureHostPort {
  refreshDisplays(): Promise<CapturableDisplay[]>;
  resolveSource(monitorId: string | null): CapturableDisplay | null;
  bindCaptureSession(getSelectedMonitorId: () => string | null, authorized: () => boolean): void;
  ensureWindow(port?: typeof DIRECT_UDP_PORT): Promise<typeof DIRECT_UDP_PORT | null | void>;
  send(message: ToCapture): void;
  dispose(reason: string): Promise<void>;
}

export interface InputDispatcherPort {
  pressedCount?(): number;
  whenReleased?(notify: () => void): void;
  updateDisplays(displays: readonly CapturableDisplay[]): void;
  currentMonitorId(): string | null;
  dispatch(message: ControlMessage, authorized: () => boolean): DispatchResult;
  releaseAll(): void;
}

export interface SessionIndicatorPort {
  show(state: IndicatorState): void;
  update(state: IndicatorState): void;
  hide(): void;
}

export interface SessionScheduler {
  setInterval(handler: () => void, milliseconds: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface SessionHostOptions {
  createFiles?: (allowed: (direction: FileDirection) => boolean, send: (frame: FileFrame) => void) => RemoteFileEndpoint;
  hostDeviceId: string;
  deviceName: string;
  policy: SessionPolicy;
  privateKey: PrivateKey;
  pinnedPublicKey: PublicKey;
  signaling: SignalingTransport;
  captureHost: CaptureHostPort;
  dispatcher: InputDispatcherPort;
  indicator: SessionIndicatorPort;
  askUser: (
    request: SessionHostRequest,
    available: readonly Capability[],
    signal: AbortSignal,
  ) => Promise<SessionDecision>;
  remembered?: {
    verifier: (request: SessionHostRequest, granted: readonly Capability[], enrolling: boolean) => Pick<RemoteAccessVerifier, 'issue' | 'check' | 'cancel'>;
    enroll: (factor: { credentialId: string; spki: string } | null, granted: readonly Capability[], consume: () => boolean) => Promise<boolean>;
  };
  isDeviceActive: () => boolean;
  now?: () => number;
  scheduler?: SessionScheduler;
  quality?: Extract<ToCapture, { type: 'start' }>['quality'];
  iceServers?: Extract<ToCapture, { type: 'start' }>['iceServers'];
  getDirectAddress?: (() => Promise<string | null>) | undefined;
  useFixedPort?: boolean;
  onLog?: (message: string, fields?: Record<string, unknown>) => void;
  diagnostic?: HostStartupTrace;
  onAudit?: (deviceId: string, sessionId: string, event: SessionAuditEvent) => void;
}

export type SessionStartResult =
  | { ok: true; granted: readonly Capability[] }
  | { ok: false; reason: string };

const defaultScheduler: SessionScheduler = {
  setInterval: (handler, milliseconds) => setInterval(handler, milliseconds),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

export interface SessionCutEvidence {
  input: 'no_control' | 'clear' | 'pending' | 'unknown';
  capture: 'closed' | 'unknown';
}

export class SessionHost {
  private files: RemoteFileEndpoint | undefined;
  private fileChannelOpen = false;
  private unregisterFileGuard: (() => void) | undefined;
  fileInProgress(): string | null { return this.files?.activeId() ?? null; }
  canOfferFile(): boolean { return this.files?.canOffer() ?? false; }
  offerFile(): void { this.files?.offer(); }
  cancelFile(expected: string): void { if (this.files?.activeId() === expected) this.files.cancel(); }
  private startupTrace?: HostStartupTrace;
  private onLocalCut?: (evidence: SessionCutEvidence) => void;
  private session: RemoteSession | null = null;
  private channel: SignalingChannel | null = null;
  private unsubscribe: (() => void) | null = null;
  private ticker: unknown = null;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private ending: Promise<void> | null = null;
  private pendingConsent: AbortController | null = null;
  private factorResponse: ((proof: unknown) => void) | null = null;
  private released = false;

  isReleased(): boolean { return this.released; }
  isViewing(): boolean { return !this.released && this.session?.snapshot().state === 'active'; }
  hasLiveControl(): boolean { return this.session?.activeCapabilities().includes('control') === true && this.authorized(); }

  withdrawControl(): void {
    const session = this.session;
    if (!session || !this.hasLiveControl()) return;
    try { this.options.dispatcher.releaseAll(); }
    catch { this.log('Windows no confirmó la liberación de la entrada al retirar control'); }
    finally { session.withdrawControl(); }
    this.options.indicator.update(this.indicatorState());
    this.options.captureHost.send({ type: 'input.revoked' });
  }
  private captureStarted = false;
  private audioStarted = false;
  private directHints: DirectCandidateHints | null = null;
  private addressReady: Promise<void> | undefined;
  private localIceQueue: Promise<void> = Promise.resolve();
  private acceptedPermission: 'view' | 'control' | null = null;
  private inputPaused = false;
  private displays: readonly CapturableDisplay[] = [];
  private nextIndicatorUpdate = 0;
  private captureDeadline: CaptureDeadline | null = null;
  private signalingQueue: Promise<void> = Promise.resolve();
  private readonly windows: Record<DataChannelKind, ReplayWindow> = {
    // Compartir una ventana hace que un movimiento adelantado invalide una tecla
    // fiable con el mismo numero de secuencia.
    input: newReplayWindow(),
    control: newReplayWindow(),
  };
  private readonly now: () => number;
  private readonly scheduler: SessionScheduler;

  constructor(private readonly options: SessionHostOptions) {
    this.now = options.now ?? Date.now;
    this.scheduler = options.scheduler ?? defaultScheduler;
  }

  activeIdFor(deviceId: string): string | null {
    return this.session?.deviceId === deviceId && this.session.snapshot().state !== 'ended'
      ? this.session.sessionId : null;
  }

  async start(rawRequest: unknown): Promise<SessionStartResult> {
    if (this.session !== null) return { ok: false, reason: 'este host ya recibio una solicitud' };

    const parsed = requestSchema.safeParse(rawRequest);
    if (!parsed.success) return { ok: false, reason: 'la solicitud de sesion no cumple el esquema' };
    const request = parsed.data;

    this.session = new RemoteSession(request.sessionId, request.deviceId, this.options.policy);
    if (!this.audit({
      kind: 'requested',
      control: {
        requested: request.requested.includes('control'),
        permittedByPolicy: this.options.policy.devicePermissions.includes('control'),
      },
    })) {
      await this.end('protocol_error');
      return { ok: false, reason: 'No se pudo guardar la solicitud en el historial local.' };
    }
    try {
      this.channel = await this.options.signaling.open(request.sessionId, this.options.hostDeviceId);
    } catch (error) {
      this.log('no se pudo abrir el transporte de senalizacion', { error: String(error) });
      await this.end('transport_failed');
      return { ok: false, reason: 'no se pudo abrir el transporte de senalizacion' };
    }
    if (this.ending || !this.options.isDeviceActive()) {
      await this.channel.close();
      await this.end('device_revoked');
      return { ok: false, reason: 'la solicitud ha terminado' };
    }
    if (!this.authorized()) return { ok: false, reason: 'El permiso de la conexión ha caducado.' };
    this.armExpiry();
    this.unsubscribe = this.channel.subscribe((message) => {
      // La cola conserva el orden incluso si el transporte entrega callbacks sin
      // esperar a que termine la verificacion criptografica anterior.
      this.signalingQueue = this.signalingQueue
        .then(() => this.handleSignaling(message))
        .catch((error: unknown) => this.failTransport(error));
    });

    const requested = this.session.request(request.requested, this.now());
    if (!requested.ok) {
      await this.send('session.deny', { reason: requested.code });
      await this.end('protocol_error');
      return { ok: false, reason: requested.detail };
    }

    this.startTicker();
    let decision: SessionDecision;
    try {
      if (request.mode === 'unattended') {
        const accepted = this.options.policy.unattended && await this.checkFactor(request, requested.granted, false);
        decision = { accepted, granted: accepted ? requested.granted : [] };
      } else {
        const consent = new AbortController();
        this.pendingConsent = consent;
        try {
          decision = await this.options.askUser(request, requested.granted, consent.signal);
        } finally {
          this.pendingConsent = null;
        }
        if (decision.accepted && decision.enroll) {
          if (!request.rememberable) throw new Error('El visor no ha solicitado guardar el permiso.');
          if (!await this.checkFactor(request, decision.granted, true)) decision = { accepted: false, granted: [] };
        }
      }
    } catch (error) {
      this.log('no se pudo pedir la decision local', { error: String(error) });
      await this.end('protocol_error');
      return { ok: false, reason: 'no se pudo pedir la decision local' };
    }
    if (!this.authorized()) {
      return { ok: false, reason: 'el dispositivo dejó de estar autorizado' };
    }
    if (!this.session.userDecision(decision.accepted, decision.granted, this.now())) {
      const cause = this.session.snapshot().endCause ?? 'protocol_error';
      await this.end(cause);
      return { ok: false, reason: 'La solicitud ya había terminado o había caducado.' };
    }
    if (this.session.snapshot().state === 'ended') {
      await this.send('session.deny', { reason: 'user_rejected' });
      await this.end('user_rejected');
      return { ok: false, reason: 'el usuario rechazo la sesion' };
    }

    const granted = this.session.snapshot().granted;
    const files = granted.filter((cap): cap is 'file_receive' | 'file_send' => cap === 'file_receive' || cap === 'file_send');
    if (!this.audit({ kind: 'allowed', permission: granted.includes('control') ? 'control' : 'view', ...(request.mode === 'unattended' ? { remembered: true } : {}), ...(granted.includes('audio') ? { audio: true } : {}), ...(files.length ? { files } : {}) })) {
      await this.end('protocol_error');
      return { ok: false, reason: 'No se pudo guardar la autorización en el historial local.' };
    }
    this.unregisterFileGuard = registerFileInputGuard(() => {
      this.options.dispatcher.releaseAll();
      return (this.options.dispatcher.pressedCount?.() ?? 0) === 0;
    });
    if (granted.includes('file_receive') || granted.includes('file_send')) {
      this.files = this.options.createFiles?.(
        direction => this.fileChannelOpen && this.authorized() && this.session?.snapshot().state === 'active' &&
          this.session.activeCapabilities().includes(direction === 'send' ? 'file_send' : 'file_receive'),
        raw => this.options.captureHost.send({ type: 'file.frame', raw }),
      );
    }
    this.acceptedPermission = granted.includes('control') ? 'control' : 'view';
    if (!this.ending) this.startupTrace = this.options.diagnostic;
    this.markStartup('allowed');
    if (!(await this.send('session.accept', { granted }))) {
      return { ok: false, reason: 'fallo el transporte de senalizacion' };
    }

    try {
      if (request.mode === 'unattended') {
        this.options.indicator.show({ ...this.indicatorState(), controlling: granted.includes('control') });
        if (!this.authorized()) throw new Error('El permiso recordado ha caducado.');
      }
      await this.prepareCapture(request.sessionId);
    } catch (error) {
      this.log('no se pudo preparar la captura', { error: String(error) });
      await this.end('protocol_error');
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }

    return { ok: true, granted: [...granted] };
  }

  private async checkFactor(request: SessionHostRequest, granted: readonly Capability[], enrolling: boolean): Promise<boolean> {
    const access = this.options.remembered;
    if (!access || !this.authorized()) return false;
    const verifier = access.verifier(request, granted, enrolling);
    const challenge = verifier.issue(this.options.privateKey);
    const response = new Promise<unknown>(resolve => { this.factorResponse = resolve; });
    const timer = setTimeout(() => this.factorResponse?.(null), Math.max(0, challenge.expiresAt - this.now()));
    try {
      if (!await this.send('session.challenge', challenge)) return false;
      const proof = await response;
      if (!proof || !this.authorized()) return false;
      const result = await verifier.check(proof);
      if (!result || !this.authorized()) return false;
      const consume = () => this.authorized() && result.consume();
      return enrolling ? await access.enroll(result.factor, granted, consume) : consume();
    } finally {
      clearTimeout(timer);
      this.factorResponse = null;
      verifier.cancel();
    }
  }

  /** entrada unica de los mensajes ya validados por CaptureHost */
  async handleCaptureMessage(message: FromCapture): Promise<void> {
    const session = this.session;
    if (session === null || session.snapshot().state === 'ended') return;
    if (!this.authorized()) return;

    switch (message.type) {
      case 'diagnostic':
        switch (message.stage) {
          case 'display_requested':
          case 'display_acquired':
          case 'peer_created':
          case 'offer_created':
          case 'local_description_set':
            this.markStartup(message.stage);
            break;
          case 'display_failed':
          case 'display_denied':
          case 'display_unavailable':
          case 'peer_failed':
          case 'media_setup_failed':
          case 'offer_failed':
          case 'local_description_failed':
          case 'offer_ipc_failed':
            this.failStartup(message.stage);
            break;
        }
        return;
      case 'offer': {
        this.markStartup('offer_received');
        let signed: SignedSdp;
        try {
          signed = signSdp(this.options.privateKey, 'offer', session.sessionId, message.sdp);
        } catch (error) {
          this.failStartup('offer_sign_failed', error);
          throw error;
        }
        await this.send('sdp.offer', signed);
        return;
      }
      case 'ice': {
        if (this.acceptedPermission === null) return;
        const { candidate, sdpMid, sdpMLineIndex } = message;
        const payload = { candidate, sdpMid, sdpMLineIndex };
        if (!this.directHints) return this.sendLocalIce(payload, 'local_ice_sent');
        // El observador puede tardar. Las candidatas nativas salen mientras responde.
        // El final de la lista sí debe esperar a que se encolen las candidatas adicionales.
        if (!candidate) await this.addressReady;
        this.queueLocalIce(payload, 'local_ice_sent');
        if (candidate) this.directHints?.add(candidate, sdpMid, sdpMLineIndex);
        return this.localIceQueue;
      }
      case 'state':
        if (message.state === 'connected') this.activate();
        else if (message.state === 'failed' || message.state === 'closed') {
          this.failStartup(message.state === 'failed' ? 'peer_connection_failed' : 'session_closed');
          await this.end('transport_failed');
        }
        return;
      case 'file.open':
        this.fileChannelOpen = true;
        return;
      case 'file.frame':
        this.files?.frame(message.raw);
        return;
      case 'file.closed':
        this.fileChannelOpen = false;
        this.files?.close();
        return;
      case 'control':
        this.handleControl(message.channel, message.raw);
        return;
      case 'error':
        this.failStartup('capture_reported_error');
        this.log('el renderer de captura informo de un error', {
          code: message.code,
          detail: message.detail,
        });
        await this.end('transport_failed');
        return;
      case 'stats':
        return;
    }
  }

  /** se llama desde los tres eventos de screen de Electron */
  async displaysChanged(): Promise<void> {
    if (this.session === null || this.session.snapshot().state === 'ended') return;
    const displays = await this.options.captureHost.refreshDisplays();
    if (!this.authorized()) return;
    // La MISMA instancia de lista alimenta captura y entrada: dos lecturas
    // separadas pueden observar disposiciones distintas durante un hot-plug.
    this.displays = displays;
    this.options.dispatcher.updateDisplays(displays);

    if (!this.captureStarted) return;
    const source = this.options.captureHost.resolveSource(this.options.dispatcher.currentMonitorId());
    if (source === null || source.sourceId === null) {
      await this.end('protocol_error');
      return;
    }
    this.options.captureHost.send(this.switchMessage(source));
  }

  async checkNow(): Promise<void> {
    if (!this.authorized()) { await this.ending; return; }
    if (this.captureStarted && this.session) {
      const deadline = this.deadline();
      if (deadline && this.captureDeadline && deadline.monotonic > this.captureDeadline.monotonic + 100) {
        this.captureDeadline = deadline;
        this.options.captureHost.send({ type: 'authorization', sessionId: this.session.sessionId, deadline });
      }
    }
  }

  private authorized(): boolean {
    if (this.ending || !this.session || this.session.snapshot().state === 'ended') return false;
    const cause = !this.options.isDeviceActive() ? 'device_revoked'
      : !this.channel || this.channel.closed ? 'transport_failed'
      : !(this.channel.authorizationRemainingMs() > 0) ? 'permission_expired'
      : this.session.checkExpiry(this.now(), true);
    if (!cause) return true;
    void this.end(cause);
    return false;
  }

  private deadline(): CaptureDeadline | null {
    const wall = this.now();
    const monotonic = performance.timeOrigin + performance.now();
    const remaining = Math.min(this.channel?.authorizationRemainingMs() ?? 0, REALTIME_TICKET_TTL_MS);
    return remaining > 0 ? { wall: Math.floor(wall + remaining), monotonic: Math.floor(monotonic + remaining) } : null;
  }

  private armExpiry(): void {
    const remaining = this.channel?.authorizationRemainingMs() ?? 0;
    if (!(remaining > 0)) { this.authorized(); return; }
    if (!Number.isFinite(remaining)) return;
    this.expiryTimer = setTimeout(() => {
      if (this.authorized()) this.armExpiry();
    }, Math.ceil(remaining));
    this.expiryTimer.unref?.();
  }

  end(cause: SessionEndCause, auditCause: AuditEndCause = cause): Promise<void> {
    return this.finish(cause, auditCause, false);
  }

  /** Invalida la sesión ahora y devuelve la limpieza local sin esperar la red del controlador. */
  cutExact(
    deviceId: string,
    sessionId: string,
    cause: 'device_revoked' | 'user_ended_local',
  ): Promise<SessionCutEvidence> | null {
    if (this.activeIdFor(deviceId) !== sessionId || this.ending) return null;
    return new Promise((resolve) => {
      this.onLocalCut = resolve;
      void this.end(cause).catch(() => {
        this.onLocalCut?.({ input: 'unknown', capture: 'unknown' });
        this.onLocalCut = undefined;
      });
    });
  }

  cutFromIndicator(): Promise<void> {
    return this.finish('user_ended_local', 'user_ended_local', true);
  }

  private async finish(cause: SessionEndCause, auditCause: AuditEndCause, fromIndicator: boolean): Promise<void> {
    if (this.ending !== null) return this.ending;
    this.session?.end(cause, this.now());
    this.pendingConsent?.abort();
    this.fileChannelOpen = false;
    this.files?.close();
    this.unregisterFileGuard?.();
    this.unregisterFileGuard = undefined;
    this.directHints = null;
    this.ending = this.cleanup(cause, fromIndicator).finally(() => { this.released = true; });
    if (cause === 'permission_expired') this.failStartup('permission_expired');
    else if (cause === 'transport_failed') {
      this.failStartup(this.channel?.closed ? 'transport_closed' : 'transport_failed');
    } else this.failStartup('session_closed');
    this.audit({ kind: 'ended', cause: auditCause, ...(this.acceptedPermission ? { cleanup: 'pending' as const } : {}) });
    return this.ending;
  }

  snapshot(): ReturnType<RemoteSession['snapshot']> | null {
    return this.session?.snapshot() ?? null;
  }

  private async sendLocalIce(
    payload: z.infer<typeof iceSchema>, stage: 'local_ice_sent' | 'direct_ipv4_candidate_sent',
  ): Promise<void> {
    if (this.authorized() && await this.send('ice.candidate', payload) && payload.candidate) {
      this.markStartup(stage);
    }
  }

  private queueLocalIce(payload: z.infer<typeof iceSchema>, stage: 'local_ice_sent' | 'direct_ipv4_candidate_sent'): void {
    this.localIceQueue = this.localIceQueue.then(() => this.sendLocalIce(payload, stage));
  }

  private async observeDirectAddress(): Promise<void> {
    const observe = this.options.getDirectAddress;
    if (!observe) return;
    const hints = new DirectCandidateHints((candidate, sdpMid, sdpMLineIndex) => {
      this.queueLocalIce({ candidate, sdpMid, sdpMLineIndex }, 'direct_ipv4_candidate_sent');
    });
    this.directHints = hints;
    let address: string | null;
    try { address = await observe(); }
    catch { address = null; }
    if (this.directHints !== hints || !this.authorized()) return;
    if (!address || !isPublicDirectIPv4(address)) {
      this.markStartup('direct_ipv4_address_unavailable');
      hints.setAddress(null);
      return;
    }
    hints.setAddress(address);
  }

  private async prepareCapture(sessionId: string): Promise<void> {
    let failure: HostDiagnosticCause = 'display_list_failed';
    try {
      this.markStartup('displays_requested');
      const displays = await this.options.captureHost.refreshDisplays();
      if (!this.authorized()) throw new Error('la solicitud ha terminado');
      this.markStartup('displays_ready');
      this.displays = displays;
      this.options.dispatcher.updateDisplays(displays);
      this.options.captureHost.bindCaptureSession(() => this.options.dispatcher.currentMonitorId(), () => this.authorized());

      const source = this.options.captureHost.resolveSource(this.options.dispatcher.currentMonitorId());
      if (source === null || source.sourceId === null) {
        failure = 'no_display';
        throw new Error('no hay ningun monitor que se pueda capturar');
      }

      failure = 'window_failed';
      this.markStartup('window_requested');
      this.addressReady = this.observeDirectAddress();
      if (this.options.useFixedPort) {
        const port = await this.options.captureHost.ensureWindow(DIRECT_UDP_PORT);
        if (!this.authorized()) throw new Error('la solicitud ha terminado');
        this.markStartup(port === DIRECT_UDP_PORT ? 'direct_ipv4_port_ready' : 'direct_ipv4_port_unavailable');
      } else {
        await this.options.captureHost.ensureWindow();
      }
      if (!this.authorized()) throw new Error('la solicitud ha terminado');
      this.markStartup('window_ready');
      const deadline = this.deadline();
      if (!deadline) { void this.end('permission_expired'); throw new Error('El permiso de captura ha caducado.'); }
      this.captureDeadline = deadline;
      failure = 'capture_start_failed';
      this.markStartup('capture_start_requested');
      this.options.captureHost.send({
        type: 'start',
        ...(this.startupTrace ? { diagnostics: true } : {}),
        ...(this.files ? { files: true } : {}),
        deadline,
        monitors: this.monitorList(source),
        sessionId,
        sourceId: source.sourceId,
        monitorId: source.id,
        sourceHeight: toPhysical(source).height,
        quality: this.options.quality ?? { preset: 'auto' },
        iceServers: this.options.iceServers ?? [],
        audio: this.session?.snapshot().granted.includes('audio') === true,
      });
      this.captureStarted = true;
    } catch (error) {
      this.failStartup(failure, error);
      throw error;
    }
  }

  private async handleSignaling(raw: unknown): Promise<void> {
    const session = this.session;
    if (session === null || this.ending || session.snapshot().state === 'ended') return;
    if (!this.authorized()) return;
    const verdict = acceptSignaling(raw, session.sessionId, this.options.hostDeviceId);
    if (!verdict.ok) {
      this.log('mensaje de senalizacion rechazado', { code: verdict.code });
      return;
    }

    const message = verdict.message;
    if (message.from !== session.deviceId) return;
    switch (message.kind) {
      case 'session.proof': {
        const respond = this.factorResponse;
        this.factorResponse = null;
        respond?.(message.payload);
        return;
      }
      case 'session.challenge':
        await this.end('protocol_error');
        return;
      case 'sdp.answer': {
        this.markStartup('answer_received');
        const parsed = signedSdpSchema.safeParse(message.payload);
        if (!parsed.success) return this.rejectAnswer();
        // verifySdp autentica antes de extraer la huella o entregar el SDP al
        // renderer. El gateway nunca decide que clave se usa aqui.
        const verified = verifySdp(parsed.data as SignedSdp, {
          pinnedPublicKey: this.options.pinnedPublicKey,
          expectedSession: session.sessionId,
          expectedRole: 'answer',
        });
        if (!verified.ok) return this.rejectAnswer();
        this.markStartup('answer_verified');

        const previous = session.fingerprints();
        if (previous.length === 0) {
          if (!session.beginNegotiation(verified.fingerprints, this.now())) return this.rejectAnswer();
        } else if (!fingerprintsUnchanged(previous, verified.fingerprints)) {
          return this.rejectAnswer();
        }
        if (this.authorized()) {
          this.markStartup('answer_dispatch_requested');
          this.options.captureHost.send({ type: 'answer', sdp: verified.sdp });
        }
        return;
      }
      case 'ice.candidate': {
        const candidate = iceSchema.safeParse(message.payload);
        if (!candidate.success) {
          await this.end('protocol_error');
          return;
        }
        if (candidate.data.candidate) this.markStartup('remote_ice_received');
        this.options.captureHost.send({ type: 'ice', ...candidate.data });
        return;
      }
      case 'session.end':
        this.failStartup('viewer_ended');
        await this.end('user_ended_remote');
        return;
      case 'session.request':
      case 'session.accept':
      case 'session.deny':
      case 'sdp.offer':
        await this.end('protocol_error');
        return;
    }
  }

  private rejectAnswer(): Promise<void> {
    this.failStartup('answer_rejected');
    return this.end('protocol_error');
  }

  private handleControl(channel: DataChannelKind, raw: string): void {
    const session = this.session;
    if (session === null) return;

    const rawType = controlType(raw);
    if (rawType !== null && !channelMatches(rawType, channel)) {
      this.log('mensaje de control recibido por el canal equivocado', { channel });
      return;
    }

    const guarded = guardControlMessage(raw, {
      sessionId: session.sessionId,
      granted: session.activeCapabilities(),
      window: this.windows[channel],
      active: session.snapshot().state === 'active',
      now: this.now(),
      maxBytes: MAX_CONTROL_BYTES,
    });
    if (!guarded.ok) {
      this.log('mensaje de control rechazado', { code: guarded.code, channel });
      return;
    }
    // Se repite con el tipo ya validado. Esto defiende incluso si el clasificador
    // previo no reconociera una ampliacion futura del protocolo.
    if (!channelMatches(guarded.message.type, channel)) return;

    if (guarded.message.type === 'monitor.select') {
      const source = this.options.captureHost.resolveSource(guarded.message.monitorId);
      if (source === null || source.sourceId === null) return;
    }

    if (!this.authorized() || fileConsentVisible()) return;
    if (guarded.message.type === 'audio.start') {
      if (!this.audioStarted && this.captureStarted) {
        this.audioStarted = true;
        this.options.captureHost.send(guarded.message);
      }
      return;
    }
    const dispatched = this.options.dispatcher.dispatch(guarded.message, () => this.authorized() && session.snapshot().state === 'active');
    if (!this.authorized()) return;
    const { type } = guarded.message;
    if ((type.startsWith('mouse.') || type.startsWith('key.')) &&
        (dispatched.ok || dispatched.protectedInput === true)) {
      const paused = dispatched.protectedInput === true;
      if (this.inputPaused !== paused) {
        this.inputPaused = paused;
        this.options.captureHost.send({ type: 'input.protection', paused });
      }
    }
    if (!dispatched.ok) {
      if (!dispatched.protectedInput) this.log('la entrada autorizada no se pudo ejecutar', { type });
    } else if (guarded.message.type === 'monitor.select') {
      const source = this.options.captureHost.resolveSource(guarded.message.monitorId);
      if (source !== null && source.sourceId !== null) {
        this.options.captureHost.send(this.switchMessage(source));
      }
    } else if (guarded.message.type === 'quality.set') {
      const { type: _type, ...quality } = guarded.message;
      this.options.captureHost.send({ type: 'quality', quality, requestSeq: guarded.seq });
    }
    session.touch(this.now());
  }

  private activate(): void {
    const session = this.session;
    if (session === null) return;
    if (session.snapshot().state === 'active') return;
    if (!session.activate(this.now())) {
      void this.end('protocol_error');
      return;
    }
    if (!this.audit({ kind: 'connected' })) {
      void this.end('protocol_error');
      return;
    }
    this.markStartup('connected');
    this.nextIndicatorUpdate = this.now() + 60_000;
    this.options.indicator.show(this.indicatorState());
  }

  private startTicker(): void {
    if (this.ticker !== null) return;
    this.ticker = this.scheduler.setInterval(() => {
      void this.checkNow();
      if (this.session?.snapshot().state === 'active' && this.now() >= this.nextIndicatorUpdate) {
        this.options.indicator.update(this.indicatorState());
        this.nextIndicatorUpdate = this.now() + 60_000;
      }
    }, 1_000);
  }

  private indicatorState(): IndicatorState {
    const session = this.session;
    if (session === null) throw new Error('no hay sesion para mostrar');
    return {
      controlling: session.activeCapabilities().includes('control'),
      deviceName: this.options.deviceName,
      since: session.snapshot().startedAt,
    };
  }

  private monitorList(selected: CapturableDisplay): Array<{ id: string; label: string }> {
    const available = this.displays.filter(d => d.id !== selected.id && d.sourceId !== null);
    return [selected, ...available].slice(0, 16).map(d => ({ id: d.id, label: clipAtWord(d.label, 64) }));
  }

  private switchMessage(source: CapturableDisplay): Extract<ToCapture, { type: 'switch-monitor' }> {
    if (source.sourceId === null) throw new Error('esa pantalla no tiene fuente de captura');
    return {
      type: 'switch-monitor',
      monitors: this.monitorList(source),
      sourceId: source.sourceId,
      monitorId: source.id,
      sourceHeight: toPhysical(source).height,
    };
  }

  private async send(kind: SignalingKind, payload: unknown): Promise<boolean> {
    const session = this.session;
    const channel = this.channel;
    const trace = kind === 'session.accept' || kind === 'sdp.offer' ? startupSignals[kind] : undefined;
    if (session === null || channel === null || channel.closed) {
      this.failStartup('transport_closed');
      return false;
    }
    if (trace) this.markStartup(trace.sending);
    try {
      await channel.send(
        signalingMessage(kind, session.sessionId, this.options.hostDeviceId, payload),
      );
      if (trace) this.markStartup(trace.sent);
      return true;
    } catch (error) {
      if (trace) this.failStartup(trace.failed, error);
      await this.failTransport(error);
      return false;
    }
  }

  private async failTransport(error: unknown): Promise<void> {
    this.log('fallo el transporte de senalizacion', { error: String(error) });
    await this.end('transport_failed');
  }

  private async cleanup(cause: SessionEndCause, fromIndicator: boolean): Promise<void> {
    this.factorResponse?.(null);
    this.factorResponse = null;
    clearTimeout(this.expiryTimer);
    if (this.ticker !== null) {
      this.scheduler.clearInterval(this.ticker);
      this.ticker = null;
    }
    this.unsubscribe?.();
    this.unsubscribe = null;

    const channel = this.channel;

    // ESTE ORDEN ES UNA PROTECCION: SendInput no reinicia el teclado. Ni una red
    // colgada ni un dispose que falle pueden retrasar que Ctrl vuelva a subir.
    let releaseReturned = false;
    try {
      this.options.dispatcher.releaseAll();
      releaseReturned = true;
    } catch (error) {
      this.log('no se pudo liberar toda la entrada', { error: String(error) });
    }
    try {
      this.options.indicator.hide();
    } catch (error) {
      this.log('no se pudo ocultar el indicador remoto', { error: String(error) });
    }
    const capture = await this.disposeCapture(cause);

    if (this.acceptedPermission && this.session) {
      let input: Extract<SessionAuditEvent, { kind: 'cleanup' }>['input'] = 'no_control';
      if (this.acceptedPermission === 'control') {
        input = 'unknown';
        try {
          const pending = this.options.dispatcher.pressedCount?.();
          if (pending !== undefined && pending > 0) input = 'pending';
          else if (releaseReturned && pending === 0) input = 'clear';
        } catch { /* Fallar al consultar el estado no interrumpe el cierre. */ }
      }
      let receipt: LocalCutReceipt | undefined;
      if (fromIndicator) {
        try {
          receipt = signLocalCutReceipt({
            hostId: this.options.hostDeviceId,
            peerId: this.session.deviceId,
            sessionId: this.session.sessionId,
            at: this.now(),
            input,
            capture,
          }, this.options.privateKey);
        } catch {
          this.log('no se pudo firmar el recibo local del corte');
        }
      }
      this.onLocalCut?.({ input, capture });
      this.onLocalCut = undefined;
      this.audit({ kind: 'cleanup', input, capture, ...(receipt ? { receipt } : {}) });
      if (input === 'pending') {
        const { deviceId, sessionId } = this.session;
        const record = this.options.onAudit;
        this.options.dispatcher.whenReleased?.(() => {
          try { record?.(deviceId, sessionId, { kind: 'input_released' }); }
          catch { /* El escritor de la bandeja ya ha informado del fallo de disco. */ }
        });
      }
    }

    // Una solicitud todavía sin permiso también puede cortarse por su ID exacto.
    this.onLocalCut?.({ input: 'no_control', capture });
    this.onLocalCut = undefined;

    if (
      channel !== null &&
      !channel.closed &&
      cause !== 'user_ended_remote' &&
      cause !== 'permission_expired' &&
      cause !== 'transport_failed'
    ) {
      try {
        await channel.send(
          signalingMessage('session.end', this.session!.sessionId, this.options.hostDeviceId, {
            cause,
          }),
        );
      } catch {
        // El cierre local no se bloquea porque la red ya no responda.
      }
    }
    if (channel !== null && !channel.closed) {
      try {
        const closing = channel.close();
        if (cause === 'permission_expired' || cause === 'transport_failed') {
          void closing.catch(() => this.log('no se pudo cerrar el transporte remoto'));
        } else {
          await closing;
        }
      } catch (error) {
        this.log('no se pudo cerrar el transporte remoto', { error: String(error) });
      }
    }
    this.channel = null;
    this.captureStarted = false;
  }

  private async disposeCapture(cause: SessionEndCause): Promise<'closed' | 'unknown'> {
    try {
      await this.options.captureHost.dispose(cause);
      return 'closed';
    } catch (error) {
      this.log('no se pudo disponer la captura remota', { error: String(error) });
      return 'unknown';
    }
  }

  private audit(event: SessionAuditEvent): boolean {
    if (!this.session) return false;
    try {
      this.options.onAudit?.(this.session.deviceId, this.session.sessionId, event);
      return true;
    } catch {
      return false;
    }
  }

  private markStartup(stage: HostDiagnosticStage): void {
    const trace = this.startupTrace;
    if (!trace) return;
    if (stage === 'connected') this.startupTrace = undefined;
    try { trace.mark(stage); } catch { /* Un fallo del diagnóstico no interrumpe la sesión. */ }
  }

  private failStartup(cause: HostDiagnosticCause, error?: unknown): void {
    const trace = this.startupTrace;
    if (!trace) return;
    this.startupTrace = undefined;
    try { trace.fail(cause, error); } catch { /* El cierre y la liberación siguen su curso. */ }
  }

  private log(message: string, fields: Record<string, unknown> = {}): void {
    this.options.onLog?.(message, fields);
  }
}

/**
 * ranura del proceso principal para la unica sesion remota activa.
 *
 * CaptureHost y los eventos de screen viven durante toda la aplicacion, mientras
 * que SessionHost vive solo durante una conexion. Esta ranura evita que esos
 * callbacks conserven una sesion ya cerrada o que dos sesiones compitan por la
 * misma pantalla y el mismo teclado.
 */
export class SessionHostSlot {
  isViewing(): boolean { return this.active?.isViewing() ?? false; }
  fileInProgress(): string | null { return this.active?.fileInProgress() ?? null; }
  canOfferFile(): boolean { return this.active?.canOfferFile() ?? false; }
  offerFile(): void { this.active?.offerFile(); }
  cancelFile(expected: string): void { this.active?.cancelFile(expected); }
  private active: SessionHost | null = null;

  activeIdFor(deviceId: string): string | null {
    return this.active?.activeIdFor(deviceId) ?? null;
  }

  cutExact(
    deviceId: string,
    sessionId: string,
    cause: 'device_revoked' | 'user_ended_local',
  ): Promise<SessionCutEvidence> | null {
    return this.active?.cutExact(deviceId, sessionId, cause) ?? null;
  }

  adopt(host: SessionHost): boolean {
    if (this.active && !this.active.isReleased()) return false;
    this.active = host;
    return true;
  }

  async handleCaptureMessage(message: FromCapture): Promise<void> {
    await this.active?.handleCaptureMessage(message);
  }

  async displaysChanged(): Promise<void> {
    await this.active?.displaysChanged();
  }

  async end(cause: SessionEndCause, auditCause: AuditEndCause = cause): Promise<void> {
    const active = this.active;
    await active?.end(cause, auditCause);
    if (this.active === active) this.active = null;
  }
}

function controlType(raw: string): string | null {
  if (!withinControlLimit(raw)) return null;
  try {
    const parsed = controlTypeSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.msg.type : null;
  } catch {
    return null;
  }
}
