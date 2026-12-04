import { wingbeat } from './wingbeat.js';

interface Vector { x: number; y: number }
interface ReaderMessage { left: number; right: number; top: number; bottom: number }
export interface ButterflyPoint extends Vector { size: number }
interface FlightFrame extends ButterflyPoint {
  bank: number; roll: number; fold: number; hindFold: number; flex: number;
  beat: number; support: number; strength: number; opacity: number; done: boolean;
}
interface Approach { frame: FlightFrame; velocity: Vector }
type Destination = 'composer' | 'reader-edge' | 'nearby' | 'handoff';
type Curve = [Vector, Vector, Vector, Vector];
export interface Flight {
  from: ButterflyPoint; to: ButterflyPoint; started: number; duration: number; fade: boolean;
  points: Vector[]; descent: number; side: number; circle: { top: number; bottom: number } | null;
  finalSweep: number;
  lengths: number[]; headings: number[]; bends: number[]; entry: number; approach: Approach | undefined;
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

/** cuatro curvas tangentes dejan aire entre la subida y la vuelta. Junto al techo el giro se abre por debajo. */
function circlePoints(from: ButterflyPoint, to: ButterflyPoint, width: number, bounds: NonNullable<Flight['circle']>, side: number): Vector[] {
  const radius = Math.max(from.size,to.size)/2;
  const room = side > 0 ? width-radius-Math.max(from.x,to.x) : Math.min(from.x,to.x)-radius;
  const reach = Math.min(110,4.5*radius,Math.max(0,room));
  const idealLift = reach*.72;
  const lift = clamp(Math.min(from.y,to.y)-bounds.top-radius-4,0,idealLift);
  const below = clamp(bounds.bottom-radius-Math.max(from.y,to.y)-4,0,Math.max(0,idealLift*.75-2.5*lift));
  const local = (x: number,y: number): Vector => ({ x:side*reach*x, y });
  const foot = local(0,0);
  const top = local(.52,-lift);
  const turn = local(1,-.52*lift+.4*below);
  const low = local(.46,-.08*lift+.65*below);
  const curves: Curve[] = [
    [foot,local(.04,-.48*lift),local(.23,-lift),top],
    [top,local(.81,-lift),local(1,turn.y-.32*idealLift),turn],
    [turn,local(1,turn.y+.32*idealLift),local(.70,-.02*lift+below),low],
    [low,local(.22,-.14*lift+.30*below),local(.10,-.18*lift),foot],
  ];
  return Array.from({length:samples+1},(_,i) => {
    const t = i/samples;
    const index = Math.min(curves.length-1,Math.floor(t*curves.length));
    const offset = cubic(curves[index]!,curves.length*t-index);
    return { x:mix(from.x,to.x,smooth(t))+offset.x, y:mix(from.y,to.y,smooth(t))+offset.y };
  });
}

function transferPath(from: ButterflyPoint, to: ButterflyPoint, width: number, height: number, direction: number,
  approach: Approach | undefined, entrySpeed: number, readerTop?: number) {
  const span = distance(from, to);
  const pad = Math.max(from.size, to.size) / 2;
  const withinX = (x: number): number => clamp(x, pad, width - pad);
  // la envergadura y la oscilación del tórax caben bajo la barra incluso en la cima del arco.
  const ceiling = readerTop === undefined ? pad : Math.min(from.y,to.y,readerTop + 1.4*pad);
  const withinY = (y: number): number => clamp(y, ceiling, height - pad);
  const dx = to.x - from.x;
  const lift = Math.min(90, height * .11, 12 + span * .18);
  const top = Math.min(from.y, to.y);
  const crestStart = readerTop !== undefined ? from.x : mix(from.x, to.x, .43);
  const crest = { x: withinX(crestStart + direction * Math.min(width * .15, 135, span * .25)),
    y: withinY(top - lift) };
  const reach = Math.min(80, 10 + span * .12);
  const first = approach && entrySpeed > .015
    ? { x: withinX(from.x + reach * approach.velocity.x / entrySpeed), y: withinY(from.y + reach * approach.velocity.y / entrySpeed) }
    : { x: withinX(from.x + (readerTop !== undefined ? reach*.50 : dx*.045)), y: withinY(from.y - lift * .84) };
  const shoulder = Math.min(width * .10, 7 + span * .18);
  const climb: Curve = [from, first, { x: withinX(crest.x - direction * shoulder), y: crest.y }, crest];
  const glide: Curve = [crest, { x: withinX(crest.x + direction * shoulder), y: crest.y },
    { x: withinX(to.x - dx * .08), y: withinY(to.y - lift * .75) }, to];
  const descent = smooth(clamp((to.y - crest.y - 85)/190));
  const room = direction > 0 ? width - pad - Math.max(...glide.map(p => p.x)) : Math.min(...glide.map(p => p.x)) - pad;
  const drift = direction * Math.min(155, width*.23, Math.abs(to.y - crest.y) * .29, Math.max(0, room));
  const points = Array.from({ length:samples+1 }, (_,i) => path(climb, glide, drift, descent, i/samples));
  supportTurns(points, descent);
  return { points, descent };
}

// estrecha gradualmente los barridos junto al mensaje. El cuerpo sigue la tangente de la curva resultante.
function skirtMessage(points: Vector[], message: ReaderMessage, from: ButterflyPoint, to: ButterflyPoint, width: number): void {
  const radius = Math.max(from.size,to.size)*.60;
  const landingRoom = to.size*.65;
  const leftRoom = message.left-landingRoom, rightRoom = width-message.right;
  const nearLeft = from.x < (message.left+message.right)/2;
  const fitsLeft = leftRoom >= 2*radius, fitsRight = rightRoom >= 2*radius;
  const left = fitsLeft && fitsRight ? nearLeft : leftRoom >= rightRoom;
  const edge = left ? radius : width-radius;
  const boundary = left ? message.left-radius-landingRoom : message.right+radius;
  const top = message.top-radius;
  const bottom = message.bottom+radius;
  const beside = (p: Vector): boolean => p.y >= top && p.y <= bottom;
  const first = points.findIndex(beside), last = points.findLastIndex(beside);
  // si un posadero ya está dentro de la franja, apartarlo rompería el despegue o la llegada.
  if (first < 1 || last >= points.length-1) return;
  const reach = Math.max(...points.slice(first,last+1).map(p => Math.abs(p.x-edge)));
  const scale = clamp((left ? boundary-edge : edge-boundary)/Math.max(1,reach));
  if (scale === 1) return;
  const arc = [0];
  for (let i=1; i<points.length; i++) arc.push(arc[i-1]! + distance(points[i-1]!,points[i]!));
  // la longitud del arco da tiempo a ladearse aunque el título esté justo encima de la pregunta.
  const transition = Math.max(2*radius,1.5*reach*(1-scale));
  const start = Math.max(0,arc[first]!-transition);
  const end = Math.min(arc[arc.length-1]!,arc[last]!+transition);
  for (let i=1; i<points.length-1; i++) {
    const enter = smooth(clamp((arc[i]!-start)/Math.max(1,arc[first]!-start)));
    const leave = smooth(clamp((end-arc[i]!)/Math.max(1,end-arc[last]!)));
    const p = points[i]!;
    p.x = mix(p.x,edge+(p.x-edge)*scale,enter*leave);
  }
}

// desde Inicio se bordea el título de Ajustes por debajo hasta quedar a su derecha.
// desde la espera del chat basta salir en horizontal y enlazar con el descenso.
function directPath(from: ButterflyPoint, to: ButterflyPoint, width: number, height: number, nearby: boolean, approach?: Approach): Vector[] {
  const inward = from.x < width/2 ? 1 : -1;
  const reach = nearby ? .55*(to.x-from.x) : inward*Math.min(42,width*.08);
  const radius = Math.max(from.size,to.size)/2;
  const inside = (p: Vector): Vector => ({x:clamp(p.x,radius,width-radius),y:clamp(p.y,radius,height-radius)});
  const speed = approach && Math.hypot(approach.velocity.x,approach.velocity.y);
  const first = approach && speed && speed > .015 ?
    {x:from.x + 14*approach.velocity.x/speed,y:from.y + 14*approach.velocity.y/speed} :
    {x:from.x+reach,y:from.y+(nearby ? 4 : 0)};
  const last = nearby ? {x:to.x+3,y:from.y} : {x:to.x+reach,y:to.y-18};
  const curve: Curve = [from, inside(first), inside(last), to];
  return Array.from({length:samples+1},(_,i) => cubic(curve,i/samples));
}

/** el reloj recorre longitud de arco: una bajada larga conserva la misma cadencia que un tramo horizontal. */
export function planFlight(from: ButterflyPoint, to: ButterflyPoint, width: number, height: number, now: number,
  fade: boolean, approach?: Approach, visit = false, contentTop = 0, destination?: Destination, message?: ReaderMessage): Flight {
  const span = distance(from,to);
  const dx = to.x-from.x;
  const nearby = destination === 'nearby' && span < 340 && !approach;
  const direct = nearby || destination === 'handoff';
  const circle = !direct && visit && !fade && !approach && span <= Math.max(from.size,to.size)*1.5 ? { top:Math.max(0,contentTop), bottom:height } : null;
  const innerSide = (circle ? (from.x+to.x)/2 : from.x) < width/2 ? 1 : -1;
  // desde la mesa sale al aire libre, a la derecha del rótulo que ocupa su antigua cabecera.
  const clearHeading = destination === 'reader-edge';
  const side = clearHeading ? 1 : !circle && Math.abs(dx)>Math.max(24,span*.32) ? Math.sign(dx) : innerSide;
  const entrySpeed = approach ? Math.hypot(approach.velocity.x,approach.velocity.y) : 0;
  const { points,descent } = direct ? {points:directPath(from,to,width,height,nearby,approach),descent:nearby ? 0 : .7} :
    circle ? { points:circlePoints(from,to,width,circle,side),descent:0 } :
    transferPath(from,to,width,height,side,approach,entrySpeed,clearHeading ? contentTop : undefined);
  if (clearHeading && message) skirtMessage(points,message,from,to,width);
  const lengths = [0];
  const headings: number[] = [];
  const bends = [0];
  let previous: Vector = from;
  for (let i = 1; i <= samples; i++) {
    const point = points[i]!;
    // presupuestar la pérdida de altura aparte evita que la pendiente acelere a la mascota tras el viraje.
    const step = distance(previous,point);
    lengths.push(lengths[i-1]! + step + 1.65*descent*Math.max(0, point.y-previous.y));
    const heading = Math.atan2(point.x - previous.x, previous.y - point.y) * 180/Math.PI;
    const last = headings.at(-1) ?? heading;
    // conserva el sentido al pasar por el sur, donde atan2 cambia de signo.
    const change = ((heading - last + 540) % 360) - 180;
    headings.push(last + change);
    // el esfuerzo de virar se acumula por distancia para que una cúspide no salte un batido.
    bends.push(bends[i-1]! + Math.min(Math.abs(change),step*.9));
    previous = point;
  }
  const entry = clamp(entrySpeed / cruise, 0, 1);
  const speed = circle ? .145 : cruise;
  const duration = fade ? 340 : nearby ? clamp(452+span*.52,452,560) :
    Math.max(circle ? 2100 : 850, lengths[samples]! / (speed * (1 - ramp + ramp * entry / 2)));
  const inward = to.x < width/2 ? 1 : -1;
  const room = inward > 0 ? width-to.x-to.size/2 : to.x-to.size/2;
  const finalSweep = (destination === 'composer' || clearHeading || destination === 'handoff') && to.y-from.y > 120 ?
    inward*Math.min(room,width*.11,1.55*to.size) : 0;
  return { from, to, started: now, duration, fade, points, descent, side, circle, finalSweep, lengths, headings, bends, entry, approach };
}

// integra una rampa suave al despegar y al tomar tierra. La zona central conserva el ritmo de crucero.
function travel(t: number, entry: number): number {
  const integrated = (v: number): number => v*v*v*(1 - v/2);
  const area = 1 - ramp + ramp*entry/2;
  if (t < ramp) return ramp * (entry*t/ramp + (1-entry)*integrated(t/ramp)) / area;
  if (t > 1-ramp) return 1 - ramp*integrated((1-t)/ramp) / area;
  return (t - ramp*(1-entry)/2) / area;
}

function along(flight: Flight, progress: number): Vector & { heading: number; fraction: number; bend: number } {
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
    y:mix(a.y,b.y,local) + (flight.to.y-end.y)*follow, heading, fraction,
    bend:mix(flight.bends[index-1]!,flight.bends[index]!,local) };
}

export function flightFrame(flight: Flight, now: number): FlightFrame {
  const { from, to, approach } = flight;
  const t = now >= flight.started + flight.duration ? 1 : clamp((now - flight.started) / flight.duration);
  const rest = { bank: 0, roll: 0, fold: 0, hindFold: 0, flex: 0, strength: 0, support: 0, beat: 0, done: t === 1 };
  if (flight.fade) return { ...(t < .5 ? from : to), ...rest, opacity: Math.abs(1 - 2*t) };
  if (t === 1) return { ...to, ...rest, opacity: 1 };
  const progress = travel(t, flight.entry);
  const base = along(flight, progress);
  const takeoff = smooth(clamp(t * flight.duration / (flight.circle ? 160 : 310)));
  const landing = smooth(clamp((1-t) * flight.duration / (flight.circle ? 440 : 560)));
  const strength = mix(approach?.frame.strength ?? 0, 1, takeoff) * landing;
  const support = mix(approach?.frame.support ?? 0, (flight.circle ? .82 : flight.descent)*smooth(clamp((base.fraction-.38)/.18)), takeoff);
  const scaleProgress = mix(progress, progress**2.2, flight.descent);
  const baseSize = mix(from.size, to.size, smooth(scaleProgress));
  const broad = smooth(clamp(progress/.15))*smooth(clamp((1-progress)/.23));
  const size = baseSize + Math.max(0, 54-baseSize)*flight.descent*broad;
  const beat = (approach?.frame.beat ?? 0) + t*flight.duration + base.bend*1.35;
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
  const heading = (flight.circle ? 31*steering : mix(freeHeading, hoverHeading, support)) + stroke.flex * .55;
  // el cuerpo carga el ala interior antes de cambiar de rumbo y se endereza al salir del giro.
  const lookahead = along(flight, clamp(station + 37/length));
  const turn = clamp((lookahead.heading - position.heading) * .84, -25, 25);
  const roll = turn*(1-.20*support) + 12*Math.sin(heading*Math.PI/180)*(1-.55*support);
  const straighten = smooth(clamp((1-t)*flight.duration / Math.min(850, flight.duration*.35)));
  const heave = (rise+supportLift)*strength;
  const room = flight.circle ? Math.min(position.y-flight.circle.top,flight.circle.bottom-position.y)-size/2 : Infinity;
  const clearance = clamp(room/(10+Math.abs(heave)));
  const frame = { x: position.x, y: position.y - heave*clearance, size,
    bank: mix(approach?.frame.bank ?? 0, heading, takeoff) * straighten,
    roll: mix(approach?.frame.roll ?? 0, roll, takeoff) * landing,
    fold: stroke.fold * strength, hindFold: stroke.hindFold * strength, flex: stroke.flex * strength,
    beat, support, strength, opacity: 1, done: false };
  if (flight.finalSweep) {
    const remaining = (1-t)*flight.duration;
    const descent = smooth(clamp((base.fraction-.5)/.43));
    // reserva el desplazamiento lateral para la aproximación, cuando ya dejó atrás el margen del lector.
    const approachSweep = smooth(clamp((2450-remaining)/1120)) * smooth(clamp(remaining/1240));
    frame.x += flight.finalSweep * descent * approachSweep;
    // la velocidad vertical pasa de descenso a planeo mientras se abren las alas.
    // integrar la misma rampa que abre el ala deja posición y velocidad continuas hasta el contacto.
    const reopening = clamp((remaining-260)/280);
    const braking = 280 * reopening**3 * (1-reopening/2) + Math.max(0,remaining-540);
    const altitude = .010*remaining**2/(remaining+160) + .043*braking;
    const flare = descent*smooth(clamp((1580-remaining)/730));
    frame.y = mix(frame.y,to.y-altitude,flare);
    const closing = smooth(clamp((805-remaining)/220));
    const fold = closing*smooth(reopening);
    const trailing = smooth(clamp((762-remaining)/220))*smooth(clamp((remaining-217)/280));
    frame.fold = mix(frame.fold,68*fold,flare);
    frame.hindFold = mix(frame.hindFold,51*trailing,flare);
    frame.flex = mix(frame.flex,5*(trailing-fold),flare);
  }
  // al redirigir una aproximación también se hereda el batido especial de frenada.
  if (approach && takeoff < 1) {
    frame.fold = mix(approach.frame.fold,frame.fold,takeoff);
    frame.hindFold = mix(approach.frame.hindFold,frame.hindFold,takeoff);
    frame.flex = mix(approach.frame.flex,frame.flex,takeoff);
  }
  return frame;
}

/** conserva dirección, velocidad, inclinación y fase del ala desde el último fotograma pintado. */
export function approachAt(flight: Flight, paintedAt: number): Approach | undefined {
  if (flight.fade) return undefined;
  const frame = flightFrame(flight, paintedAt);
  const next = flightFrame(flight, paintedAt + 8);
  return { frame, velocity: { x: (next.x-frame.x)/8, y: (next.y-frame.y)/8 } };
}
