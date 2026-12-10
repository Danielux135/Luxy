export interface VideoPathSample {
  streamId: string;
  /** Marca local en milisegundos del informe RTCP, no del sondeo. */
  timestamp: number;
  rttMs: number;
  packetsLost: number;
}

// valores de ensayo calibrados con la traza de dos equipos de LA-094.
// una latencia alta por sí sola puede ser normal para esa ruta.
const MAX_REPORT_GAP_MS = 8_000;
const PRESSURE_MS = 6_000;
const PRESSURE_REPORTS = 3;
const DECREASE_INTERVAL_MS = 12_000;
const RECOVERY_MS = 30_000;
const RECOVERY_REPORTS = 6;
const RECOVERY_STEP_BPS = 250_000;
const AUTO_FLOOR_BPS = 1_250_000;
const MIN_CUSTOM_BPS = 100_000;

interface Evidence {
  kind: 'pressure' | 'recovery';
  since: number;
  reports: number;
}

/** Ajusta el techo de bitrate durante una sesión con adaptación habilitada. */
export class AutoVideoBitrate {
  private readonly floorBps: number;
  private currentBps: number;
  private previous: VideoPathSample | undefined;
  private healthyRttMs: number | undefined;
  private evidence: Evidence | undefined;
  private lastDecreaseAt = Number.NEGATIVE_INFINITY;

  constructor(readonly ceilingBps: number, profile: 'auto' | 'custom' = 'auto') {
    if (!Number.isSafeInteger(ceilingBps) || ceilingBps <= 0) {
      throw new RangeError('El techo de bitrate debe ser un entero positivo.');
    }
    const floor = profile === 'custom'
      ? Math.min(AUTO_FLOOR_BPS, Math.max(MIN_CUSTOM_BPS, Math.round(ceilingBps / 4)))
      : AUTO_FLOOR_BPS;
    this.floorBps = Math.min(ceilingBps, floor);
    this.currentBps = ceilingBps;
  }

  get bitrateBps(): number {
    return this.currentBps;
  }

  /** Devuelve un nuevo techo en bits/s solo cuando cambia. */
  observe(sample: VideoPathSample | undefined): number | undefined {
    if (!sample || !sample.streamId || !Number.isFinite(sample.timestamp) || sample.timestamp < 0 ||
      !Number.isFinite(sample.rttMs) || sample.rttMs <= 0 || !Number.isSafeInteger(sample.packetsLost)) return;

    const previous = this.previous;
    if (previous && sample.timestamp <= previous.timestamp) return;
    this.previous = { ...sample };

    if (!previous || sample.streamId !== previous.streamId) {
      // los contadores de otro flujo no se pueden comparar. mantenemos el techo vigente.
      this.healthyRttMs = undefined;
      this.evidence = undefined;
      return;
    }
    const lost = sample.packetsLost - previous.packetsLost;
    if (sample.timestamp - previous.timestamp > MAX_REPORT_GAP_MS || lost < 0) {
      // un intervalo sin informes o una caída del contador rompe la serie.
      this.evidence = undefined;
      return;
    }

    if (lost === 0) this.healthyRttMs = Math.min(this.healthyRttMs ?? previous.rttMs, sample.rttMs);
    const baseline = this.healthyRttMs;
    if (baseline === undefined) return;

    const highRtt = Math.max(baseline * 2, baseline + 120);
    const recoveredRtt = Math.max(baseline * 1.5, baseline + 35);
    if (lost > 0 && sample.rttMs >= highRtt) return this.onPressure(sample.timestamp);
    if (lost === 0 && sample.rttMs <= recoveredRtt) return this.onRecovery(sample.timestamp);
    this.evidence = undefined;
    return undefined;
  }

  private onPressure(timestamp: number): number | undefined {
    if (this.currentBps <= this.floorBps) {
      this.evidence = undefined;
      return;
    }
    const { since, reports } = this.extend('pressure', timestamp);
    if (reports < PRESSURE_REPORTS || timestamp - since < PRESSURE_MS ||
      timestamp - this.lastDecreaseAt < DECREASE_INTERVAL_MS) return;

    this.lastDecreaseAt = timestamp;
    this.evidence = undefined;
    this.currentBps = Math.max(this.floorBps, Math.round(this.currentBps * 0.75));
    return this.currentBps;
  }

  private onRecovery(timestamp: number): number | undefined {
    if (this.currentBps === this.ceilingBps) {
      this.evidence = undefined;
      return;
    }
    const { since, reports } = this.extend('recovery', timestamp);
    if (reports < RECOVERY_REPORTS || timestamp - since < RECOVERY_MS) return;

    this.evidence = undefined;
    this.currentBps = Math.min(this.ceilingBps, this.currentBps + RECOVERY_STEP_BPS);
    return this.currentBps;
  }

  private extend(kind: Evidence['kind'], timestamp: number): Evidence {
    if (this.evidence?.kind !== kind) this.evidence = { kind, since: timestamp, reports: 1 };
    else this.evidence.reports++;
    return this.evidence;
  }
}
