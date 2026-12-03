export interface ButterflyPoint { x: number; y: number; size: number }
export interface Flight {
  from: ButterflyPoint;
  to: ButterflyPoint;
  started: number;
  duration: number;
  crest: number;
  fade: boolean;
}

export function samePoint(a: ButterflyPoint, b: ButterflyPoint): boolean {
  return Math.abs(a.x - b.x) < .75 && Math.abs(a.y - b.y) < .75 && Math.abs(a.size - b.size) < .75;
}

/** las coordenadas del centro pertenecen siempre al área cliente de esta ventana. */
export function planFlight(from: ButterflyPoint, to: ButterflyPoint, width: number, height: number, now: number, fade: boolean): Flight {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const clearance = Math.max(from.size, to.size) / 2 + 2;
  const lift = Math.min(height * .16, 16 + distance * .24);
  return { from, to, started: now, fade,
    crest: Math.max(clearance, Math.min(from.y, to.y) - lift),
    duration: fade ? 160 : Math.min(480, 300 + 180 * distance / Math.max(1, width, height)) };
}

export function flightFrame(flight: Flight, now: number): ButterflyPoint & { opacity: number; done: boolean } {
  const { from, to } = flight;
  const t = Math.max(0, Math.min(1, (now - flight.started) / flight.duration));
  if (flight.fade) return { ...(t < .5 ? from : to), opacity: Math.abs(1 - 2 * t), done: t === 1 };
  const progress = t * t * (3 - 2 * t);
  const left = 1 - progress;
  // dos tramos se encuentran con tangente horizontal en la parte alta del arco.
  const y = progress < .5
    ? flight.crest + (from.y - flight.crest) * (1 - 2 * progress) ** 2
    : flight.crest + (to.y - flight.crest) * (2 * progress - 1) ** 2;
  return { x: left * from.x + progress * to.x, y, size: left * from.size + progress * to.size, opacity: 1, done: t === 1 };
}
