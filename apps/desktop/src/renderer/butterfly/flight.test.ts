import { expect, it } from 'vitest';
import { approachAt, flightFrame, planFlight, samePoint } from './flight.js';

const start = { x: 94, y: 139, size: 78 };
const end = { x: 71, y: 628, size: 36 };
const distance = (a: typeof start, b: typeof start): number => Math.hypot(a.x - b.x, a.y - b.y);

it.each([[390,600],[1440,900]])('frena con las alas abiertas y llega de lado al editor en %i × %i', (width,height) => {
  const perch = {...end,y:Math.min(height-24,end.y)};
  const flight = planFlight(start,perch,width,height,0,false,undefined,true,0,'composer');
  const original = planFlight(start,perch,width,height,0,false,undefined,true);
  const before = (ms: number) => flightFrame(flight,flight.duration-ms);
  expect(flight.duration).toBe(original.duration);
  for (const ms of [100,350,700]) expect(flightFrame(flight,ms)).toEqual(flightFrame(original,ms));
  const tucked = before(545), open = before(260);
  expect(tucked.fold).toBeGreaterThan(60);
  expect(open.fold).toBeLessThan(3);
  expect(tucked.x-open.x).toBeGreaterThan(perch.size*.35);
  expect(before(545).y-before(750).y).toBeGreaterThan(3*(open.y-before(400).y));
  let last = tucked;
  for (let ms=530;ms>=0;ms-=10) {
    const frame = before(ms);
    expect(frame.x).toBeLessThanOrEqual(last.x);
    expect(frame.y).toBeGreaterThanOrEqual(last.y);
    expect(frame.y).toBeLessThanOrEqual(perch.y);
    last = frame;
  }
  expect(distance(before(16),perch)).toBeLessThan(.25);
  const at = flight.duration-530;
  const approach = approachAt(flight,at);
  if (!approach) throw Error('Se esperaba el batido de llegada');
  const away = planFlight(approach.frame,start,width,height,at,false,approach);
  expect(flightFrame(away,at)).toMatchObject({fold:approach.frame.fold, x:approach.frame.x, y:approach.frame.y});
});

it('cruza entre cabeceras próximas por un arco bajo y conserva la vuelta para el mismo posadero', () => {
  const section = {x:146,y:129,size:40};
  const flight = planFlight(start,section,1120,720,0,false,undefined,true,52,'nearby');
  expect(flight.duration).toBeGreaterThanOrEqual(450);
  expect(flight.duration).toBeLessThanOrEqual(600);
  expect(Math.min(...flight.points.map(p => p.y))).toBeGreaterThan(section.y-14);
  expect(flight.circle).toBeNull();
  expect(planFlight(section,section,1120,720,0,false,undefined,true,52).circle).toBeTruthy();
});

it('retoma el descenso desde el punto de espera junto al borde derecho dentro de la ventana', () => {
  const flight = planFlight({x:375,y:48,size:30},{x:340,y:500,size:36},390,600,0,false,undefined,false,0,'handoff');
  for (let ms=0;ms<flight.duration;ms+=16) {
    const frame = flightFrame(flight,ms);
    // la escala continua se redondea a subpíxeles al componer la ventana.
    expect(frame.x+frame.size/2).toBeLessThanOrEqual(390 + 1/64);
  }
});

it.each([[390,600],[1440,900]])('despega, planea y frena en %i × %i sin concentrar la bajada en unos fotogramas', (width,height) => {
  const target = { ...end, y: Math.min(end.y, height - 24) };
  const flight = planFlight(start, target, width, height, 0, false);
  expect(flight.duration).toBeGreaterThan(2000);
  expect(flight.duration).toBeLessThan(10000);
  const frames = Array.from({ length: Math.ceil(flight.duration * 30/1000) + 1 },
    (_, index) => flightFrame(flight, index * 1000/30));
  const steps = frames.slice(1).map((frame,i) => distance(frame,frames[i]!));
  expect(Math.max(...steps)).toBeLessThan(15.5);
  expect(steps[0]).toBeLessThan(1);
  expect(steps.at(-1)).toBeLessThan(1);
  expect(Math.max(...frames.map(frame => frame.x))).toBeGreaterThan(start.x + 32);
  expect(Math.min(...frames.map(frame => frame.y))).toBeLessThan(start.y - 20);
  expect(frames.every(frame => frame.y >= frame.size/2 && frame.x >= frame.size/2)).toBe(true);
  const closures = frames.filter((frame,i) => frame.fold > 45 && i > 0 && frames[i-1]!.fold <= 45);
  expect(closures.length).toBeGreaterThanOrEqual(3);
  expect(frames.at(-1)).toMatchObject({ ...target, done: true, fold: 0, bank: 0 });
  expect(frames.at(-2)!.fold).toBeLessThan(2);
  const descending = frames.filter(frame => frame.support > .98 && frame.strength > .95);
  expect(descending.some(frame => frame.size > 50)).toBe(true);
  expect(Math.max(...descending.map(frame => Math.abs(frame.bank)))).toBeLessThan(65);
  let lifted = 0, recovering = 0, maxSink = 0;
  for (let i=1; i<descending.length; i++) {
    const change = descending[i]!.y - descending[i-1]!.y;
    if (change < 0) recovering -= change;
    else { if (recovering > 2) lifted++; recovering = 0; }
    if (i >= 3) maxSink = Math.max(maxSink, descending[i]!.y - descending[i-3]!.y);
  }
  expect(lifted).toBeGreaterThanOrEqual(2);
  expect(maxSink).toBeLessThan(20);
  for (let i=9; i<descending.length; i++) {
    if (descending[i]!.y - descending[i-9]!.y <= 34) continue;
    let sweep = 0;
    for (let j=i-8; j<=i; j++) sweep += Math.abs(descending[j]!.x - descending[j-1]!.x);
    expect(sweep).toBeGreaterThan(5);
  }
});

it.each([[390,600,350,32],[1280,820,156,113],[390,600,20,20],[390,600,370,581]])('da una vuelta y vuelve a posarse en %i × %i desde (%i,%i)', (width,height,x,y) => {
  const perch = { x,y,size:36 };
  const top = y>100 ? 52 : 0;
  const flight = planFlight(perch,perch,width,height,0,false,undefined,true,top);
  const frames = Array.from({length:121},(_,i) => flightFrame(flight,i*flight.duration/120));
  const area = frames.slice(1).reduce((sum,p,i) => sum + (frames[i]!.x-x)*(p.y-y) - (p.x-x)*(frames[i]!.y-y),0)/2;
  expect(Math.abs(area)).toBeGreaterThan(perch.size**2);
  expect(flight.duration).toBeGreaterThan(1700);
  expect(flight.duration).toBeLessThan(3300);
  expect(Math.max(...frames.map(frame => Math.abs(frame.bank)))).toBeLessThan(40);
  expect(frames.filter((p,i) => i>0 && p.fold>45 && frames[i-1]!.fold<=45).length).toBeGreaterThanOrEqual(3);
  expect(frames.every(p => p.x>=18 && p.x<=width-18 && p.y>=top+18 && p.y<=height-18)).toBe(true);
  expect(distance(perch,flightFrame(flight,flight.duration-100))).toBeLessThan(2);
  expect(frames.at(-1)).toMatchObject({ ...perch, done:true, fold:0, bank:0 });
});

it('redirige desde la posición pintada con la misma inclinación, batido y sentido inicial', () => {
  const flight = planFlight(start, end, 1080, 800, 0, false);
  const at = flight.duration * .54;
  const approach = approachAt(flight, at);
  expect(approach).toBeDefined();
  if (!approach) throw Error('Se esperaba vuelo con impulso');
  const mid = approach.frame;
  const redirected = planFlight(mid, start, 1080, 800, at, false, approach);
  const first = flightFrame(redirected, at);
  expect(samePoint(first, mid)).toBe(true);
  expect(first.fold).toBeCloseTo(mid.fold);
  expect(first.bank).toBeCloseTo(mid.bank);
  expect(first.roll).toBeCloseTo(mid.roll);
  expect(first.hindFold).toBeCloseTo(mid.hindFold);
  const next = flightFrame(redirected, at + 16);
  expect((next.x-mid.x)*approach.velocity.x + (next.y-mid.y)*approach.velocity.y).toBeGreaterThan(0);
  expect(distance(first, next)).toBeLessThan(8);
  expect(flightFrame(redirected, at + redirected.duration)).toMatchObject({ ...start, done: true });
});

it.each([
  { width:1280, launch:{x:425,y:141,size:86}, message:{left:473,right:807,top:296,bottom:354}, side:'left' },
  { width:390, launch:{x:268,y:110,size:54}, message:{left:63,right:327,top:221,bottom:286}, side:'right' },
  { width:390, launch:{x:130,y:110,size:54}, message:{left:15,right:280,top:221,bottom:286}, side:'right' },
])('rodea el mensaje por el lado libre y respeta la barra en $width px', ({width,launch,message,side}) => {
  const toolbar = 52;
  const target = {...end,y:width > 400 ? 724 : 540};
  const flight = planFlight(launch,target,width,820,0,false,undefined,true,toolbar,'reader-edge',message);
  let beside = 0;
  for (let ms=0; ms<flight.duration; ms+=12) {
    const frame = flightFrame(flight,ms);
    expect(frame.y-frame.size/2).toBeGreaterThan(toolbar-1);
    expect(frame.x+frame.size/2).toBeLessThanOrEqual(width+1);
    expect(frame.x-frame.size/2).toBeGreaterThanOrEqual(-1);
    if (frame.y < message.top || frame.y > message.bottom) continue;
    beside++;
    if (side === 'left') expect(frame.x+frame.size*.4).toBeLessThan(message.left);
    else expect(frame.x-frame.size*.4).toBeGreaterThan(message.right);
  }
  expect(beside).toBeGreaterThan(5);
  expect(flightFrame(flight,flight.duration)).toMatchObject(target);
});

it('conserva ambos posaderos cuando un texto queda a la altura de la salida', () => {
  const launch = {x:338,y:130,size:60}, target = {x:55,y:340,size:36};
  const text = {left:200,right:600,top:150,bottom:240};
  const flight = planFlight(launch,target,840,420,0,false,undefined,true,52,'reader-edge',text);
  expect(flightFrame(flight,0)).toMatchObject(launch);
  expect(distance(flightFrame(flight,16),launch)).toBeLessThan(1);
  expect(flightFrame(flight,flight.duration)).toMatchObject(target);
});

it('acelera la cadencia en las curvas y conserva la fase al cambiar de destino', () => {
  const flight = planFlight({x:395,y:140,size:86},end,1280,820,0,false,undefined,true,0,'reader-edge');
  let slowest = Infinity, fastest = 0;
  for (let at=150; at<flight.duration-150; at+=30) {
    const phase = flightFrame(flight,at).beat;
    const rate = (flightFrame(flight,at+30).beat-phase)/30;
    slowest = Math.min(slowest,rate);
    fastest = Math.max(fastest,rate);
  }
  expect(slowest).toBeCloseTo(1,1);
  expect(fastest).toBeGreaterThan(1.12);
  const at = flight.duration*.47;
  const approach = approachAt(flight,at);
  if (!approach) throw Error('Se esperaba vuelo en curva');
  const next = planFlight(approach.frame,start,1280,820,at,false,approach);
  expect(flightFrame(next,at).beat).toBe(approach.frame.beat);
});

it('un salto corto termina antes que un trayecto largo y ambos llegan con las alas abiertas', () => {
  const near = { ...start, y:start.y + 24 };
  const flight = planFlight(start, near, 1024, 720, 0, false);
  expect(flight.duration).toBeLessThan(1200);
  expect(flightFrame(flight, flight.duration)).toMatchObject({ ...near, fold: 0, bank: 0, done: true });
});

it('sale de una vuelta hacia otra página con la velocidad y la fase de ala que tenía', () => {
  const loop = planFlight(start,start,960,640,0,false,undefined,true);
  const at = loop.duration*.48;
  const approach = approachAt(loop,at);
  if (!approach) throw Error('Se esperaba impulso durante el giro');
  const redirected = planFlight(approach.frame,end,960,640,at,false,approach,true);
  const first = flightFrame(redirected,at);
  const next = flightFrame(redirected,at+16);
  expect(samePoint(first,approach.frame)).toBe(true);
  expect(first.fold).toBeCloseTo(approach.frame.fold);
  expect(first.bank).toBeCloseTo(approach.frame.bank);
  expect((next.x-first.x)*approach.velocity.x+(next.y-first.y)*approach.velocity.y).toBeGreaterThan(0);
});

it('acompaña el destino que se desplaza unos píxeles por cuadro sin corregir todo al aterrizar', () => {
  const flight = planFlight(start,end,1024,720,0,false);
  const last = Math.ceil(flight.duration/32);
  let previous = start;
  for (let i=0; i<=last; i++) {
    flight.to = { ...end, x:end.x + 120*i/last };
    const frame = flightFrame(flight, i*32);
    expect(distance(previous,frame)).toBeLessThan(17);
    previous = frame;
  }
  expect(samePoint(previous,flight.to)).toBe(true);
});

it('el cuerpo acelera después de abrir las alas y continúa por inercia durante el planeo', () => {
  const flight = planFlight({ x:150, y:240, size:75 }, { x:1190, y:240, size:50 }, 1420, 700, 0, false);
  const frames = Array.from({ length: 270 }, (_, i) => flightFrame(flight, 1100 + i*8));
  const speeds = frames.map((frame,i) => distance(frame, frames[i+1] ?? frame)/.008);
  let surges = 0;
  let glide = 0;
  let longestGlide = 0;
  for (let i = 1; i < frames.length-18; i++) {
    const frame = frames[i]!;
    if (frame.fold > 52 && frame.fold >= frames[i-1]!.fold && frame.fold > frames[i+1]!.fold) {
      const stroke = speeds.slice(i, i+18);
      if (Math.max(...stroke) > speeds[i-1]! * 1.26) surges++;
    }
    glide = frame.fold < 13 && frame.hindFold < 10 && speeds[i]! > 160 ? glide + 8 : 0;
    longestGlide = Math.max(longestGlide, glide);
  }
  expect(surges).toBeGreaterThanOrEqual(2);
  expect(longestGlide).toBeGreaterThan(220);
});

it('un cambio de ventana sólo pinta los extremos y hace el cambio con opacidad cero', () => {
  const flight = planFlight(start,end,1024,720,0,true);
  expect(flightFrame(flight, flight.duration * .49)).toMatchObject(start);
  expect(flightFrame(flight, flight.duration / 2)).toMatchObject({ ...end, opacity: 0 });
  expect(flightFrame(flight, flight.duration)).toMatchObject({ ...end, opacity: 1 });
  expect(approachAt(flight, 40)).toBeUndefined();
});
