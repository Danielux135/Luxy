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
  checking: 'ICE está comprobando rutas',
  iceConnected: 'ICE encontró una ruta',
  connected: 'WebRTC conectado',
  videoTrack: 'Pista de vídeo recibida',
  firstFrame: 'Primera imagen presentada',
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

  finish(step: ViewerEnd): void {
    this.mark(step);
    this.finished = true;
  }

  timeoutMessage(ice?: RTCIceConnectionState): string {
    if (ice === 'failed') return 'ICE no pudo establecer una ruta directa entre los equipos. Esta versión no tiene repetidor.';
    if (this.steps.has('iceConnected')) return 'El plazo terminó tras confirmar ICE, antes de que WebRTC conectara.';
    if (this.steps.has('answerAck')) return 'El visor respondió, pero el plazo terminó sin confirmar una ruta ICE directa entre los equipos. Esta versión no tiene repetidor.';
    if (this.steps.has('answerSending')) return 'El plazo terminó sin recibir el acuse de la respuesta del gateway.';
    if (this.steps.has('offer')) return 'El plazo terminó durante la negociación de la oferta.';
    if (this.steps.has('accepted')) return 'El plazo terminó sin recibir la oferta del host.';
    return 'El plazo terminó sin recibir la autorización del host.';
  }
}
