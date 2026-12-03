import { wingbeat } from './wingbeat.js';

interface Vector { x: number; y: number }
export interface ButterflyPoint extends Vector { size: number }
interface FlightFrame extends ButterflyPoint {
  bank: number; roll: number; fold: number; hindFold: number; flex: number;
  beat: number; support: number; strength: number; opacity: number; done: boolean;
}
interface Approach { frame: FlightFrame; velocity: Vector }
type Curve = [Vector, Vector, Vector, Vector];
export interface Flight {
  from: ButterflyPoint; to: ButterflyPoint; started: number; duration: number; fade: boolean;
  points: Vector[]; descent: number; side: number;
  lengths: number[]; headings: number[]; entry: number; approach: Approach | undefined;
}

const cruise = .29; // píxeles CSS por milisegundo a lo largo del arco.
const samples = 160;
const ramp = .22;

const clamp = (x: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);
const distance = (a: Vector, b: Vector): number => Math.hypot(a.x - b.x, a.y - b.y);

export function samePoint(a: ButterflyPoint, b: ButterflyPoint): boolean {
  return Math.abs(a.x - b.x) < .75 && Math.abs(a.y - b.y) < .75 && Math.abs(a.size - b.size) < .75;
}

function cubic([a,b,c,d]: Curve, t: number): Vector {
  const u = 1 - t;
  const coordinate = (p: number, q: number, r: number, s: number): number =>
    u*u*u*p + 3*u*u*t*q + 3*u*t*t*r + t*t*t*s;
  return { x: coordinate(a.x,b.x,c.x,d.x), y: coordinate(a.y,b.y,c.y,d.y) };
}

function path(climb: Curve, glide: Curve, drift: number, descent: number, fraction: number): Vector {
  if (fraction < .5) return cubic(climb, fraction * 2);
  const t = fraction * 2 - 1;
  const point = cubic(glide, t);
  const sweep = Math.sin(t * Math.PI) ** 2;
  point.x += drift*sweep*mix(Math.sin(t*2*Math.PI), .52 + .48*Math.sin(t*4*Math.PI), descent);
  const drop = glide[3].y - glide[0].y;
  if (descent > 0) {
    // dos tramos casi horizontales dan tiempo a completar un batido antes de seguir bajando.
    const height = clamp((point.y - glide[0].y)/drop);
    point.y += descent * drop * Math.sin(4*Math.PI*height)/(4*Math.PI);
  }
  return point;
}

function supportTurns(points: Vector[], descent: number): void {
  if (!descent) return;
  const apex = samples/2;
  const cross = [0];
  for (let i=apex+1; i<=samples; i++) {
    const dx = Math.abs(points[i]!.x - points[i-1]!.x);
    cross.push(cross[i-apex-1]! + dx*dx/(dx + .7));
  }
  const sweep = cross[samples-apex]!;
  if (sweep < 8) return;
  const top = points[apex]!.y;
  const drop = points[samples]!.y - top;
  for (let i=apex+1; i<samples; i++) {
    // al invertir el barrido lateral deja de perder altura. Así el giro no es un tramo de caída vertical.
    const across = cross[i-apex]!/sweep;
    const level = across + .83*Math.sin(across*4*Math.PI)/(4*Math.PI);
    const point = points[i]!;
    point.y = mix(point.y, top + drop*level, .93*descent);
  }
}

/** el reloj recorre longitud de arco: una bajada larga conserva la misma cadencia que un tramo horizontal. */
export function planFlight(from: ButterflyPoint, to: ButterflyPoint, width: number, height: number, now: number,
  fade: boolean, approach?: Approach, visit = false): Flight {
  const span = distance(from, to);
  const pad = Math.max(from.size, to.size) / 2;
  const withinX = (x: number): number => clamp(x, pad, width - pad);
  const withinY = (y: number): number => clamp(y, pad, height - pad);
  const dx = to.x - from.x;
  const direction = Math.abs(dx) > Math.max(24, span * .32) ? Math.sign(dx) : from.x < width / 2 ? 1 : -1;
  // si dos títulos coinciden en pantalla, el cambio de vista tiene su propio vuelo alrededor del posadero.
  const nearby = visit ? clamp(1-span/115) : 0;
  const lift = Math.min(90, height * .11, 12 + span * .18 + 24*nearby);
  const top = Math.min(from.y, to.y);
  const crest = { x: withinX(mix(from.x, to.x, .43) + direction * Math.min(width * .15, 135, span * .25 + 55*nearby)),
    y: withinY(top < pad+lift && nearby > .5 ? top + lift : top - lift) };
  const entrySpeed = approach ? Math.hypot(approach.velocity.x, approach.velocity.y) : 0;
  const reach = Math.min(80, 10 + span * .12);
  const first = approach && entrySpeed > .015
    ? { x: withinX(from.x + reach * approach.velocity.x / entrySpeed), y: withinY(from.y + reach * approach.velocity.y / entrySpeed) }
    : { x: withinX(from.x + dx * .045), y: withinY(from.y - lift * .84) };
  const shoulder = Math.min(width * .10, 7 + span * .18);
  const climb: Curve = [from, first, { x: withinX(crest.x - direction * shoulder), y: crest.y }, crest];
  const glide: Curve = [crest, { x: withinX(crest.x + direction * shoulder), y: crest.y },
    { x: withinX(to.x - dx * .08), y: withinY(to.y - lift * .75) }, to];
  const descent = smooth(clamp((to.y - crest.y - 85)/190));
  const room = direction > 0 ? width - pad - Math.max(...glide.map(p => p.x)) : Math.min(...glide.map(p => p.x)) - pad;
  const drift = direction * Math.min(155, width*.23, Math.abs(to.y - crest.y) * .29, Math.max(0, room));
  const lengths = [0];
  const headings: number[] = [];
  const points = Array.from({ length:samples+1 }, (_,i) => path(climb, glide, drift, descent, i/samples));
  supportTurns(points, descent);
  let previous: Vector = from;
  for (let i = 1; i <= samples; i++) {
    const point = points[i]!;
    // presupuestar la pérdida de altura aparte evita que la pendiente acelere a la mascota tras el viraje.
    lengths.push(lengths[i-1]! + distance(previous, point) + 1.65*descent*Math.max(0, point.y-previous.y));
    const heading = Math.atan2(point.x - previous.x, previous.y - point.y) * 180/Math.PI;
    const last = headings.at(-1) ?? heading;
    // conserva el sentido al pasar por el sur, donde atan2 cambia de signo.
    headings.push(last + ((heading - last + 540) % 360) - 180);
    previous = point;
  }
  const entry = clamp(entrySpeed / cruise, 0, 1);
  const duration = fade ? 340 : Math.max(850, lengths[samples]! / (cruise * (1 - ramp + ramp * entry / 2)));
  return { from, to, started: now, duration, fade, points, descent, side:direction, lengths, headings, entry, approach };
}

// integra una rampa suave al despegar y al tomar tierra. La zona central conserva el ritmo de crucero.
function travel(t: number, entry: number): number {
  const integrated = (v: number): number => v*v*v*(1 - v/2);
  const area = 1 - ramp + ramp*entry/2;
  if (t < ramp) return ramp * (entry*t/ramp + (1-entry)*integrated(t/ramp)) / area;
  if (t > 1-ramp) return 1 - ramp*integrated((1-t)/ramp) / area;
  return (t - ramp*(1-entry)/2) / area;
}

function along(flight: Flight, progress: number): Vector & { heading: number; fraction: number } {
  const length = flight.lengths[samples]! * progress;
  let index = 1;
  while (index < samples && flight.lengths[index]! < length) index++;
  const before = flight.lengths[index-1]!;
  const local = (length - before) / (flight.lengths[index]! - before || 1);
  const heading = mix(flight.headings[index-1]!, flight.headings[index] ?? flight.headings[index-1]!, local);
  const fraction = (index - 1 + local) / samples;
  const a = flight.points[index-1]!, b = flight.points[index]!;
  const end = flight.points[samples]!;
  const follow = smooth(progress);
  return { x:mix(a.x,b.x,local) + (flight.to.x-end.x)*follow,
    y:mix(a.y,b.y,local) + (flight.to.y-end.y)*follow, heading, fraction };
}

export function flightFrame(flight: Flight, now: number): FlightFrame {
  const { from, to, approach } = flight;
  const t = now >= flight.started + flight.duration ? 1 : clamp((now - flight.started) / flight.duration);
  const rest = { bank: 0, roll: 0, fold: 0, hindFold: 0, flex: 0, strength: 0, support: 0, beat: 0, done: t === 1 };
  if (flight.fade) return { ...(t < .5 ? from : to), ...rest, opacity: Math.abs(1 - 2*t) };
  if (t === 1) return { ...to, ...rest, opacity: 1 };
  const progress = travel(t, flight.entry);
  const base = along(flight, progress);
  const takeoff = smooth(clamp(t * flight.duration / 310));
  const landing = smooth(clamp((1-t) * flight.duration / 560));
  const strength = mix(approach?.frame.strength ?? 0, 1, takeoff) * landing;
  const support = mix(approach?.frame.support ?? 0, flight.descent*smooth(clamp((base.fraction-.38)/.18)), takeoff);
  const scaleProgress = mix(progress, progress**2.2, flight.descent);
  const baseSize = mix(from.size, to.size, smooth(scaleProgress));
  const broad = smooth(clamp(progress/.15))*smooth(clamp((1-progress)/.23));
  const size = baseSize + Math.max(0, 54-baseSize)*flight.descent*broad;
  const beat = (approach?.frame.beat ?? 0) + t * flight.duration;
  const stroke = wingbeat(beat, support);
  const inherited = approach && takeoff < 1 ? wingbeat(approach.frame.beat, approach.frame.support) : undefined;
  const push = (stroke.advance - (inherited?.advance ?? 0) * (1-takeoff)) * size * .15 * strength;
  const rise = (stroke.lift - (inherited?.lift ?? 0) * (1-takeoff)) * size * .11;
  const length = flight.lengths[samples]! || 1;
  const station = clamp(progress + push/length);
  const position = along(flight, station);
  const ahead = along(flight, clamp(station + 16/length));
  const behind = along(flight, clamp(station - 16/length));
  const verticalRate = clamp(cruise*(ahead.y-behind.y)/32, .045, .15);
  const supportLift = (stroke.liftTime - (inherited?.liftTime ?? 0)*(1-takeoff))*verticalRate;
  const freeHeading = clamp(position.heading * .83, -166, 166);
  // en descenso acompaña el barrido lateral en tres cuartos. Un cambio de pendiente no lo pone de cabeza.
  const steering = (ahead.x-behind.x) / (8 + distance(ahead,behind));
  const hoverHeading = flight.side*12 + 44*steering;
  const heading = mix(freeHeading, hoverHeading, support) + stroke.flex * .55;
  const turn = clamp((ahead.heading - behind.heading) * .85, -20, 20);
  const roll = (turn + 14 * Math.sin(heading*Math.PI/180))*(1-.63*support);
  const straighten = smooth(clamp((1-t)*flight.duration / Math.min(850, flight.duration*.35)));
  return { x: position.x, y: position.y - (rise+supportLift)*strength, size,
    bank: mix(approach?.frame.bank ?? 0, heading, takeoff) * straighten,
    roll: mix(approach?.frame.roll ?? 0, roll, takeoff) * landing,
    fold: stroke.fold * strength, hindFold: stroke.hindFold * strength, flex: stroke.flex * strength,
    beat, support, strength, opacity: 1, done: false };
}

/** conserva dirección, velocidad, inclinación y fase del ala desde el último fotograma pintado. */
export function approachAt(flight: Flight, paintedAt: number): Approach | undefined {
  if (flight.fade) return undefined;
  const frame = flightFrame(flight, paintedAt);
  const next = flightFrame(flight, paintedAt + 8);
  return { frame, velocity: { x: (next.x-frame.x)/8, y: (next.y-frame.y)/8 } };
}
