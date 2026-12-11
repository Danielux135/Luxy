// motor de captura y WebRTC. Corre en el renderer OCULTO.
//
// El proceso principal entrega fotogramas del monitor autorizado. Chromium
// convierte el canvas de esos fotogramas en una pista para RTCPeerConnection.
//
// LO QUE NO HACE, Y ES LO IMPORTANTE:
//
// No interpreta ni un solo mensaje de control. Lo que llega por el DataChannel
// se reenvia al main COMO TEXTO, sin mirarlo. Este es el unico componente de
// Luxy que recibe bytes de un dispositivo remoto, asi que se trata como si ya
// estuviera comprometido: lo unico que puede pedirle al main es "me ha llegado
// esta cadena", y el main la pasa por guardControlMessage.
//
// Sólo el proceso principal elige el monitor y comprueba el permiso de cada lectura.
import { attachFileChannel } from '../file-channel.js';
import { FILE_LABEL } from '../../shared/remote-file-wire.js';
import { NativeVideo } from './native-video.js';
import { SYSTEM_AUDIO, type SystemAudioBridge } from '../../shared/system-audio.js';
import type { QualityOptions, QualityState } from '@luxy/remote-protocol';
import { LiveVideoQuality } from './live-quality.js';
import { SenderStats } from './sender-stats.js';
import {
  encodingFor,
  orderSenderCodecs,
} from '../../shared/codec-preferences.js';
import {
  DATA_CHANNEL_LABEL,
  type DataChannelKind,
  type CaptureDeadline,
  type CaptureDiagnosticStage,
  type FromCapture,
  type NativeFrameResult,
  type NativeTrackBridge,
  type ToCapture,
} from '../../shared/capture-ipc.js';

interface CaptureBridge extends NativeTrackBridge, SystemAudioBridge {
  textureBridge?: boolean;
  onCommand(handler: (message: unknown) => void): () => void;
  send(message: unknown): void;
  readNativeFrame(): Promise<NativeFrameResult>;
}

const puente = (window as unknown as { luxyCapture?: CaptureBridge }).luxyCapture;

let pc: RTCPeerConnection | null = null;
let stream: MediaStream | null = null;
let sender: RTCRtpSender | null = null;
let statsTimer: number | null = null;
let alturaFuente = 1080;
let controlChannel: RTCDataChannel | null = null;
let fileChannel: RTCDataChannel | null = null;
let monitorState: string | null = null;
let inputProtection: Extract<ToCapture, {type: 'input.protection' | 'input.revoked'}> | null = null;
function announceInputProtection(): void {
  if (!inputProtection || controlChannel?.readyState !== 'open') return;
  if (inputProtection.type === 'input.revoked') {
    // Los visores anteriores reconocen la pausa por el mismo canal fiable.
    controlChannel.send(JSON.stringify({ type: 'input.protection', paused: true }));
  }
  controlChannel.send(JSON.stringify(inputProtection));
}
type StartupFailure = Extract<CaptureDiagnosticStage, `${string}_failed`>;
type CapturePermit = {
  sessionId: string;
  deadline: CaptureDeadline;
  diagnostic?: { failure: StartupFailure | null };
  video?: NativeVideo;
  audioElement?: HTMLAudioElement;
  audioSender?: RTCRtpSender;
};
let permit: CapturePermit | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
const earlyIce: RTCIceCandidateInit[] = [];

function announceMonitors(order: Extract<ToCapture, { type: 'start' | 'switch-monitor' }>): void {
  monitorState = JSON.stringify({ type: 'monitors', monitors: order.monitors ?? [], selectedId: order.monitorId });
  if (controlChannel?.readyState === 'open') controlChannel.send(monitorState);
}
let videoQuality: LiveVideoQuality | undefined;
let qualityNotice: QualityState | undefined;

function enviar(message: FromCapture): void {
  puente?.send(message);
}

function reportStage(stage: CaptureDiagnosticStage): void {
  try {
    enviar({ type: 'diagnostic', stage });
  } catch {
    // La observación local no interrumpe una captura ni oculta su error original.
  }
}

function reached(owner: CapturePermit, stage: CaptureDiagnosticStage, nextFailure: StartupFailure): void {
  if (owner.diagnostic) {
    owner.diagnostic.failure = nextFailure;
    reportStage(stage);
  }
}

function reportStartupFailure(owner: CapturePermit, error: unknown): void {
  const failure = owner.diagnostic?.failure;
  if (!failure) return;
  owner.diagnostic = undefined;
  if (failure === 'display_failed' && error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      reportStage('display_denied');
      return;
    }
    if (error.name === 'NotFoundError' || error.name === 'NotReadableError') {
      reportStage('display_unavailable');
      return;
    }
  }
  reportStage(failure);
}

function remaining(deadline: CaptureDeadline): number {
  return Math.min(deadline.wall - Date.now(), deadline.monotonic - (performance.timeOrigin + performance.now()));
}

function current(owner: CapturePermit | null): owner is CapturePermit {
  if (!owner || permit !== owner) return false;
  if (remaining(owner.deadline) > 0) return true;
  parar();
  enviar({ type: 'state', state: 'closed', detail: 'El permiso de captura ha caducado.' });
  return false;
}

function arm(owner: CapturePermit): void {
  if (permit !== owner) return;
  clearTimeout(expiryTimer);
  if (current(owner)) expiryTimer = setTimeout(() => arm(owner), Math.ceil(remaining(owner.deadline)));
}

function fallo(code: string, detail: unknown): void {
  enviar({ type: 'error', code, detail: String(detail).slice(0, 300) });
}

// -----------------------------------------------------------------------------
// WebRTC
// -----------------------------------------------------------------------------

/**
 * abre un canal de datos.
 *
 * 'input' va sin orden y sin retransmision: una posicion de raton es absoluta,
 * asi que reintentar una vieja solo anade latencia. 'control' va fiable y
 * ordenado porque una tecla perdida se nota. Ver DATA_CHANNELS en capture-ipc.
 */
function abrirCanal(conexion: RTCPeerConnection, kind: DataChannelKind): RTCDataChannel {
  const canal = conexion.createDataChannel(
    DATA_CHANNEL_LABEL[kind],
    kind === 'input'
      ? // maxRetransmits:0 implica no fiable; ordered:false permite entregar en
        // cuanto llega en vez de esperar al hueco anterior
        { ordered: false, maxRetransmits: 0 }
      : { ordered: true },
  );

  canal.onmessage = (evento: MessageEvent<unknown>) => {
    // SIN INTERPRETAR. Solo se comprueba que sea texto: un ArrayBuffer aqui
    // significaria que el otro extremo esta mandando algo que el protocolo no
    // define, y reenviarlo obligaria al main a manejar binario sin necesidad.
    if (typeof evento.data !== 'string' || pc !== conexion || !current(permit)) return;
    enviar({ type: 'control', channel: kind, raw: evento.data });
  };

  return canal;
}

async function iniciar(orden: Extract<ToCapture, { type: 'start' }>): Promise<void> {
  if (permit) return;
  const owner: CapturePermit = { sessionId: orden.sessionId, deadline: orden.deadline };
  if (orden.diagnostics === true) owner.diagnostic = { failure: null };
  permit = owner;
  arm(owner);
  if (!current(owner)) return;
  enviar({ type: 'state', state: 'starting', detail: '' });

  alturaFuente = orden.sourceHeight;

  reached(owner, 'display_requested', 'display_failed');
  if (!puente) throw new Error('No está disponible el puente de captura.');
  const read = puente.textureBridge ? () => puente.readTrackFrame() : () => puente.readNativeFrame();
  owner.video = new NativeVideo(read, () => current(owner), () => {
    parar();
    enviar({ type: 'state', state: 'failed', detail: 'Se perdió la fuente de vídeo autorizada.' });
  }, (height) => {
    alturaFuente = height;
    void videoQuality?.resize();
  }, puente.textureBridge === true, puente.textureBridge ? puente : undefined);
  const media = await owner.video.start();
  if (!media || !current(owner)) return;
  stream = media;
  reached(owner, 'display_acquired', 'peer_failed');

  const conexion = new RTCPeerConnection({
    iceServers: orden.iceServers as RTCIceServer[],
    // 'all' y no 'relay': se intenta la ruta directa primero. Forzar relay
    // gastaria la cuota de TURN incluso dentro de la propia casa.
    iceTransportPolicy: 'all',
    bundlePolicy: 'max-bundle',
  });
  pc = conexion;
  reached(owner, 'peer_created', 'media_setup_failed');

  const pista = stream.getVideoTracks()[0];
  if (pista === undefined) throw new Error('la captura no devolvio ninguna pista de video');

  // si el usuario detiene la captura desde el aviso de Windows, hay que
  // enterarse: sin esto la sesion seguiria viva mandando negro
  pista.onended = () => {
    if (!current(owner)) return;
    enviar({ type: 'state', state: 'closed', detail: 'la captura se detuvo desde el sistema' });
  };

  const transceptor = conexion.addTransceiver(pista, {
    direction: 'sendonly',
    streams: [stream],
  });
  sender = transceptor.sender;
  videoQuality = new LiveVideoQuality(sender, pista, () => alturaFuente, () => current(owner), state => {
    qualityNotice = state;
    enviar({ ...state, sessionId: owner.sessionId });
    if (controlChannel?.readyState === 'open') {
      try { controlChannel.send(JSON.stringify(state)); } catch { /* el canal se está cerrando */ }
    }
  });

  if (orden.audio) owner.audioSender = conexion.addTransceiver('audio', { direction: 'sendonly', streams: [media] }).sender;

  await aplicarCodecs(transceptor, orden.quality);
  if (!current(owner)) return;
  await videoQuality.select(orden.quality);
  if (!current(owner)) return;

  abrirCanal(conexion, 'input');
  controlChannel = abrirCanal(conexion, 'control');
  if (orden.files) {
    const channel = conexion.createDataChannel(FILE_LABEL, { ordered: true });
    fileChannel = channel;
    channel.onopen = () => { if (current(owner)) enviar({ type: 'file.open' }); };
    attachFileChannel(channel, raw => {
      if (current(owner)) enviar({ type: 'file.frame', raw });
    }, () => {
      if (fileChannel === channel && current(owner)) enviar({ type: 'file.closed' });
    });
  }
  announceMonitors(orden);
  controlChannel.onopen = () => {
    if (!current(owner) || controlChannel?.readyState !== 'open') return;
    if (monitorState !== null) controlChannel.send(monitorState);
    announceInputProtection();
    if (qualityNotice) controlChannel.send(JSON.stringify(qualityNotice));
  };

  conexion.onicecandidate = (evento) => {
    if (!current(owner) || evento.candidate === null) return;
    enviar({
      type: 'ice',
      candidate: evento.candidate.candidate,
      sdpMid: evento.candidate.sdpMid,
      sdpMLineIndex: evento.candidate.sdpMLineIndex,
    });
  };

  conexion.onconnectionstatechange = () => {
    if (!current(owner)) return;
    const estado = conexion.connectionState;
    if (estado === 'connected') {
      enviar({ type: 'state', state: 'connected', detail: '' });
      arrancarEstadisticas();
    } else if (estado === 'failed') {
      enviar({ type: 'state', state: 'failed', detail: 'la conexion WebRTC fallo' });
    } else if (estado === 'closed' || estado === 'disconnected') {
      enviar({ type: 'state', state: 'closed', detail: estado });
    }
  };

  if (owner.diagnostic) owner.diagnostic.failure = 'offer_failed';
  const oferta = await conexion.createOffer();
  if (!current(owner)) return;
  reached(owner, 'offer_created', 'local_description_failed');
  await conexion.setLocalDescription(oferta);
  if (!current(owner)) return;

  // se manda la descripcion LOCAL y no la oferta: setLocalDescription puede
  // reescribirla, y el main la va a firmar. Firmar un SDP distinto del que se
  // usa dejaria la huella DTLS fuera de lo firmado, que es justo lo que la firma
  // tiene que proteger.
  const local = conexion.localDescription;
  const sdp = local?.sdp ?? oferta.sdp;
  if (sdp === undefined) throw new Error('no se genero ninguna oferta SDP');

  if (owner.diagnostic) {
    // Sólo damos por instalada la oferta que realmente se ve en el PeerConnection.
    owner.diagnostic.failure = 'offer_ipc_failed';
    if (local?.type === 'offer' && local.sdp) reportStage('local_description_set');
  }
  enviar({ type: 'offer', sdp });
  owner.diagnostic = undefined;
  enviar({ type: 'state', state: 'connecting', detail: '' });
}

/**
 * ordena los codecs del transceptor.
 *
 * Se hace sobre el TRANSCEPTOR y antes de createOffer: setCodecPreferences solo
 * afecta a la siguiente negociacion. Llamarlo despues no cambia nada y no da
 * ningun error.
 */
async function aplicarCodecs(transceptor: RTCRtpTransceiver, calidad: QualityOptions): Promise<void> {
  const capacidades = RTCRtpSender.getCapabilities('video');
  if (capacidades === null) return;

  try {
    const bitrate = encodingFor(calidad, alturaFuente).maxBitrate;
    const ordered = await orderSenderCodecs(capacidades.codecs, contentType =>
      navigator.mediaCapabilities.encodingInfo({ type: 'webrtc',
        video: { contentType, width: 1920, height: 1080, bitrate, framerate: 60 } }));
    transceptor.setCodecPreferences(ordered);
  } catch {
    // no es mortal: sin preferencias se negocia el orden por defecto
    console.warn('Luxy Remote no pudo aplicar el orden preferido de códecs.');
  }
}

// -----------------------------------------------------------------------------
// estadisticas
// -----------------------------------------------------------------------------

function arrancarEstadisticas(): void {
  if (statsTimer !== null || !sender) return;

  const statsSender = sender;
  const stats = new SenderStats();
  let pending = false;
  statsTimer = window.setInterval(async () => {
    if (pending) return;
    pending = true;
    try {
      const report = await statsSender.getStats();
      if (sender !== statsSender) return;
      const sample = stats.read(report, statsSender.getParameters().encodings[0]?.maxBitrate);
      if (sample) enviar(sample.message);
      const age = sample?.message.video?.remoteReportAgeMs;
      if (sample?.feedback && age !== undefined && age <= 6_000) {
        await videoQuality?.observe(sample.feedback);
      }
    } catch {
      if (sender === statsSender) console.warn('Luxy Remote no pudo leer las estadísticas del emisor.');
    } finally {
      pending = false;
    }
  }, 2000);
}

// -----------------------------------------------------------------------------
// ciclo de vida
// -----------------------------------------------------------------------------

/**
 * cierra todo.
 *
 * Las pistas se paran SIEMPRE, aunque cerrar la conexion falle: una pista de
 * captura viva deja encendido el aviso de grabacion de Windows y el usuario
 * creeria que le siguen viendo la pantalla.
 */
function parar(): void {
  const owner = permit;
  const video = owner?.video;
  permit = null;
  if (owner?.audioElement) {
    puente?.stopSystemAudio();
    owner.audioElement.srcObject = null;
    owner.audioElement.remove();
  }
  videoQuality = undefined;
  qualityNotice = undefined;
  clearTimeout(expiryTimer);
  expiryTimer = undefined;
  controlChannel = null;
  fileChannel = null;
  monitorState = null;
  inputProtection = null;
  earlyIce.length = 0;
  if (statsTimer !== null) {
    window.clearInterval(statsTimer);
    statsTimer = null;
  }

  try {
    video?.stop();
  } finally {
    stream = null;
    sender = null;
    try {
      pc?.close();
    } finally {
      pc = null;
    }
  }
}

async function startSystemSound(owner: CapturePermit): Promise<void> {
  const audioSender = owner.audioSender;
  if (!audioSender || owner.audioElement || !puente) return;
  const element = document.createElement('audio');
  element.id = SYSTEM_AUDIO.element;
  element.hidden = true;
  document.body.append(element);
  owner.audioElement = element;
  const notice = (status: 'active' | 'unavailable') => {
    if (current(owner) && controlChannel?.readyState === 'open') {
      try { controlChannel.send(JSON.stringify({ type: 'audio.state', status })); } catch { /* el visor se desconectó */ }
    }
  };
  try {
    const available = await puente.openSystemAudio(owner.sessionId);
    if (!current(owner)) return;
    const track = available ? (element.srcObject as MediaStream | null)?.getAudioTracks()[0] : undefined;
    if (!track) { notice('unavailable'); return; }
    await audioSender.replaceTrack(track);
    if (!current(owner)) return;
    if (track.readyState !== 'live') { notice('unavailable'); return; }
    element.addEventListener(SYSTEM_AUDIO.ended, () => notice('unavailable'), { once: true });
    notice('active');
  } catch {
    if (current(owner)) { puente.stopSystemAudio(); notice('unavailable'); }
  }
}

async function manejar(orden: ToCapture): Promise<void> {
  const owner = permit;
  if (orden.type !== 'start' && orden.type !== 'stop' && !current(owner)) return;
  switch (orden.type) {
    case 'start':
      await iniciar(orden);
      return;
    case 'authorization':
      if (owner && orden.sessionId === owner.sessionId && orden.deadline.monotonic > owner.deadline.monotonic) {
        owner.deadline = orden.deadline;
        arm(owner);
      }
      return;

    case 'answer': {
      if (pc === null) return;
      const connection = pc;
      await connection.setRemoteDescription({ type: 'answer', sdp: orden.sdp });
      if (!current(owner)) return;
      for (const candidate of earlyIce.splice(0)) {
        if (!current(owner)) return;
        await connection.addIceCandidate(candidate);
      }
      return;
    }

    case 'ice': {
      const candidate = { candidate: orden.candidate, sdpMid: orden.sdpMid, sdpMLineIndex: orden.sdpMLineIndex };
      if (pc?.remoteDescription) await pc.addIceCandidate(candidate);
      else if (earlyIce.length < 64) earlyIce.push(candidate);
      else throw new Error('Demasiados candidatos ICE pendientes');
      return;
    }

    case 'switch-monitor':
      // El main elige la nueva fuente. El canvas mantiene la pista y el transceptor WebRTC.
      owner?.video?.switchMonitor();
      if (current(owner)) announceMonitors(orden);
      return;

    case 'quality':
      await videoQuality?.select(orden.quality, orden.requestSeq);
      return;

    case 'audio.start':
      if (current(owner)) await startSystemSound(owner);
      return;

    case 'file.frame':
      if (fileChannel?.readyState === 'open') {
        try { if (typeof orden.raw === 'string') fileChannel.send(orden.raw); else fileChannel.send(new Uint8Array(orden.raw)); }
        catch { fileChannel.close(); }
      }
      return;

    case 'input.protection':
    case 'input.revoked':
      if (inputProtection?.type === 'input.revoked') return;
      inputProtection = orden;
      announceInputProtection();
      return;

    case 'stop':
      parar();
      enviar({ type: 'state', state: 'closed', detail: orden.reason });
      return;
  }
}

puente?.onCommand((mensaje) => {
  // el main ya valido lo que manda; aqui se envuelve en un catch porque una
  // promesa rechazada sin manejar en un renderer oculto no se ve en ningun sitio
  const orden = mensaje as ToCapture;
  const work = manejar(orden);
  const owner = permit;
  void work.catch((error: unknown) => {
    if (!current(owner)) return;
    if (orden.type === 'start') {
      reportStartupFailure(owner, error);
      parar();
    }
    fallo('orden_fallida', error);
    enviar({ type: 'state', state: 'failed', detail: String(error).slice(0, 300) });
  });
});

// si la ventana muere por cualquier via, las pistas se sueltan
window.addEventListener('pagehide', parar);
