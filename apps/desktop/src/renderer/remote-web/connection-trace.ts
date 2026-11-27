import { z } from 'zod';
import { DIRECT_UDP_PORT } from '../../shared/remote-udp.js';

const ipv4 = z.string().ip({ version: 'v4' });

const endings = {
  iceFailed: 'ICE no pudo establecer la ruta',
  rtcFailed: 'Se interrumpió la conexión WebRTC',
  signalLost: 'Se perdió la señalización',
  negotiationFailed: 'Falló la negociación',
  requestFailed: 'No se pudo solicitar la sesión',
  denied: 'El host rechazó la solicitud',
  endedByHost: 'El host cerró la sesión',
  expired: 'Plazo de conexión agotado',
  ended: 'Sesión terminada',
} as const;
export type ViewerEnd = keyof typeof endings;

// Cada hito se anota una vez en la pestaña, sin incorporar datos del par.
const labels = {
  opening: 'Abriendo señalización',
  channelOpen: 'Canal de señalización abierto',
  requestAck: 'Solicitud confirmada por el gateway',
  accepted: 'Autorización recibida',
  offer: 'Oferta recibida',
  verified: 'Oferta autenticada',
  remoteSet: 'Descripción remota aplicada',
  answerLocal: 'Respuesta preparada en el visor',
  answerSending: 'Enviando respuesta',
  answerAck: 'Respuesta confirmada por el gateway',
  remoteIce: 'Primer candidato ICE del host recibido',
  remoteIceApplied: 'Primer candidato ICE del host aplicado',
  localIce: 'Primer candidato ICE local obtenido',
  localIceAck: 'Primer candidato ICE local confirmado por el gateway',
  directAddressUnavailable: 'El servidor local del visor no obtuvo una IPv4 pública',
  nativeCandidatesOnly: 'El visor prueba las rutas del navegador y las que anuncia el anfitrión',
  directHintAck: 'El gateway recibió la propuesta IPv4 del visor',
  directHintLost: 'Faltó el acuse del gateway para la propuesta IPv4 del visor',
  checking: 'ICE está comprobando rutas',
  iceConnected: 'ICE encontró una ruta',
  connected: 'WebRTC conectado',
  videoTrack: 'Pista de vídeo recibida',
  firstFrame: 'Primera imagen presentada',
  mappedIPv4: 'ICE usa UDP hacia la IPv4 reflejada del host',
  preparedIPv4: `ICE seleccionó UDP hacia el puerto ${DIRECT_UDP_PORT} del anfitrión`,
  ...endings,
} as const;

type Milestone = keyof typeof labels;

export class ViewerConnectionTrace {
  private readonly start = performance.now();
  private readonly steps = new Map<Milestone, number>();
  private finished = false;

  constructor(private readonly display?: (report: string) => void) {}

  mark(step: Milestone): void {
    if (this.finished || this.steps.has(step)) return;
    this.steps.set(step, Math.max(0, Math.round(performance.now() - this.start)));
    this.display?.([...this.steps].map(([key, ms]) => '+' + ms + ' ms · ' + labels[key]).join('\n'));
  }

  async inspectSelectedRoute(peer: RTCPeerConnection): Promise<void> {
    if (!this.display || this.finished) return;
    try {
      const report = await peer.getStats();
      // Luxy agrupa vídeo y datos en un transporte. Si aparecen varios, la ruta es ambigua.
      const transports = [...report.values()].filter(row => row.type === 'transport');
      if (transports.length !== 1) return;
      const pair = report.get(transports[0].selectedCandidatePairId);
      if (pair?.type !== 'candidate-pair' || pair.state !== 'succeeded') return;
      const local = report.get(pair.localCandidateId);
      const remote = report.get(pair.remoteCandidateId);
      if (local?.type !== 'local-candidate' || local.protocol !== 'udp' ||
          !['host', 'srflx', 'prflx'].includes(local.candidateType) ||
          remote?.type !== 'remote-candidate' || remote.protocol !== 'udp' ||
          remote.candidateType !== 'srflx' || !ipv4.safeParse(remote.address).success) return;
      this.mark(remote.port === DIRECT_UDP_PORT ? 'preparedIPv4' : 'mappedIPv4');
    } catch {
      // Las estadísticas son opcionales y el navegador puede cerrar el transporte durante la consulta.
    }
  }

  finish(step: ViewerEnd): void {
    this.mark(step);
    this.finished = true;
  }

  timeoutMessage(ice?: RTCIceConnectionState): string {
    if (ice === 'failed') return 'Luxy no encontró una ruta directa entre las dos redes.';
    if (this.steps.has('iceConnected')) return 'El plazo terminó tras confirmar ICE, antes de que WebRTC conectara.';
    if (this.steps.has('answerAck')) return 'El visor y el host negociaron la conexión, pero el plazo terminó sin confirmar una ruta ICE directa entre sus redes.';
    if (this.steps.has('answerSending')) return 'El plazo terminó sin recibir el acuse de la respuesta del gateway.';
    if (this.steps.has('offer')) return 'El plazo terminó durante la negociación de la oferta.';
    if (this.steps.has('accepted')) return 'El plazo terminó sin recibir la oferta del host.';
    return 'El plazo terminó sin recibir la autorización del host.';
  }
}
