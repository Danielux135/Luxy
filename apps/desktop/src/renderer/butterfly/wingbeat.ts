const phraseMs = 1130;
const radians = Math.PI / 180;
// dos impulsos y una apertura más larga dejan avanzar al cuerpo entre correcciones.
const supportingStrokes = [
  { duration: 360, amplitude: 1, glide: 0 },
  { duration: 440, amplitude: .89, glide: .04 },
  { duration: 640, amplitude: .96, glide: .17 },
] as const;
const supportingPhrase = supportingStrokes.reduce((total, stroke) => total + stroke.duration, 0);

const smooth = (t: number): number => t*t*(3 - 2*t);
const ramp = (t: number): number => smooth(Math.min(1, Math.max(0, t)));
const blend = (from: number, to: number, t: number): number => from + (to-from)*t;

// integral de una rampa suave: la velocidad vertical cambia de forma continua, incluso entre batidos.
function accumulatedRamp(t: number, start: number, end: number): number {
  const width = end - start;
  const phase = Math.min(1, Math.max(0, (t-start)/width));
  return width * phase**3 * (1 - phase/2) + Math.max(0, t-end);
}

function supportingBeat(ms: number) {
  let elapsed = ((ms % supportingPhrase) + supportingPhrase) % supportingPhrase;
  let stroke: typeof supportingStrokes[number] = supportingStrokes[0];
  for (const candidate of supportingStrokes) {
    stroke = candidate;
    if (elapsed < stroke.duration) break;
    elapsed -= stroke.duration;
  }
  const phase = elapsed / stroke.duration;
  // adelanta la reapertura del batido de planeo sin romper la fase ni su pendiente en los extremos.
  const glide = stroke.glide * Math.sin(Math.PI*phase)**2;
  const t = phase + glide;
  const closure = (phase: number): number => ramp((phase-.02)/.30) - ramp((phase-.45)/.30);
  const fore = closure(t);
  const hind = closure(t-.085);
  // mientras abre las alas sostiene y recupera altura. El integral vuelve a cero en cada ciclo.
  const supportArea = (.72+.88-.44-.56)/2;
  const integral = accumulatedRamp(t,.44,.56) - accumulatedRamp(t,.72,.88);
  const liftTime = stroke.duration*1.95*(integral - supportArea*t)/(1 + 3*glide);
  // el cierre impulsa el tórax, que sigue avanzando al extender las alas para sostener el peso.
  const advance = .45*stroke.amplitude*pulse(t,.13,.50,.98);
  return { fold:6+70*fore*stroke.amplitude, hindFold:5+51*hind*stroke.amplitude,
    flex:6*(hind-fore), advance, liftTime };
}

// el ala se recoge despacio, abre de un golpe y permanece extendida durante el planeo.
function pulse(time: number, start: number, peak: number, end: number): number {
  if (time <= start || time >= end) return 0;
  const t = time <= peak ? (time - start) / (peak - start) : (end - time) / (end - peak);
  return t*t*(3 - 2*t);
}

function stroke(time: number) {
  const close = pulse(time, 0, .50, .83);
  const trailing = pulse(time, .10, .60, .98);
  const push = pulse(time, .48, .90, 1.65);
  return { close, trailing, advance:push - .42*close, lift:pulse(time, .53, 1.02, 1.72), recoil:trailing - push };
}

/** dos golpes distintos y un planeo abierto. El impulso llega al abrir, después de la recuperación. */
export function wingbeat(elapsedMs: number, support = 0) {
  const time = ((elapsedMs % phraseMs) + phraseMs) % phraseMs;
  const first = stroke(time / 330);
  const second = stroke((time - 382) / 400);
  const hovering = supportingBeat(elapsedMs);
  return {
    fold: blend(12 + 59*(first.close + second.close*.92), hovering.fold, support),
    hindFold: blend(8 + 50*(first.trailing + second.trailing*.90), hovering.hindFold, support),
    advance: blend(first.advance + second.advance*.92, hovering.advance, support),
    lift: (first.lift + second.lift*.92)*(1-support),
    flex: blend(7*(first.recoil + second.recoil*.92), hovering.flex, support),
    liftTime: hovering.liftTime*support,
  };
}

/** proyección sobre la pantalla de un lóbulo que sube y barre hacia atrás desde el tórax. */
export function wingProjection(angle: number, roll: number, side: -1 | 1, depth: number): string {
  const tilt = Math.max(-18, Math.min(82, angle + side*roll)) * radians;
  const span = Math.cos(tilt);
  const sweep = -side * Math.sin(tilt) * depth;
  return `matrix(${span},${sweep},0,1,0,0)`;
}
