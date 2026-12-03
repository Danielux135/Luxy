import { agentEventSchema, storedAgentConfigSchema, studioJobCreateRequestSchema, type AgentEvent, type StudioJob } from '@luxy/shared';
import { workspaceJob } from '../../src/renderer/workspace-job.fixture.js';

const machine = { id: '11111111-1111-4111-8111-111111111111', name: 'equipo-demo', online: true,
  enabled: true, projects: ['taller'], providers: ['codex'] };
const config = storedAgentConfigSchema.parse({ machineId: machine.id, machineName: machine.name, gatewayUrl: 'https://example.invalid' });
const ok = <T,>(value: T) => ({ ok: true as const, value });
const jobs: StudioJob[] = [];
const listeners = new Set<(event: AgentEvent) => void>();
let hold: Promise<void> | null = null;
let configured = true;
const bridge = {
  getConfig: async () => ok({ configured, configPath: '', config: configured ? config : null, secrets: { encryptionAvailable: true, configured: {} } }),
  getAgentStatus: async () => ok({ runState: 'running', lastError: null, agent: { machineName: machine.name,
    gatewayConnected: true, lastHeartbeatAt: null, activeJob: null, startedAt: new Date().toISOString(),
    projects: machine.projects, providers: machine.providers, pendingEvents: 0 } }),
  getVaultStatus: async () => ({ ok: false, error: 'Bóveda de prueba cerrada' }),
  getAppInfo: async () => ({ ok: false, error: 'Sin datos de instalación en la muestra' }),
  onVaultLocked: () => () => {}, onHordeProgress: () => () => {},
  readCatalog: async () => ok({ snapshot: null }),
  onAgentEvent: (fn: (event: AgentEvent) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
  getStudioOptions: async () => { await hold; return ok({ machines: [machine] }); },
  listStudioJobs: async () => { await hold; return ok({ jobs: structuredClone(jobs) }); },
  getStudioJob: async (id: string) => {
    const job = jobs.find(row => row.id === id);
    return job ? ok({ job: structuredClone(job), events: [] }) : { ok: false, error: 'Trabajo desconocido' };
  },
  createStudioJob: async (input: unknown) => {
    const request = studioJobCreateRequestSchema.parse(input);
    const job = workspaceJob({ id: crypto.randomUUID(), shortId: 'LUX-' + (jobs.length + 1), targetMachineId: machine.id,
      projectAlias: 'taller', provider: request.provider, model: request.model ?? null, prompt: request.prompt, status: 'queued',
      resultSummary: null, createdAt: new Date().toISOString(), metadata: { studioMode: 'conversation',
        conversationId: request.conversationId, conversationTurnId: request.conversationTurnId,
        conversationTitle: request.conversationTitle, conversationUserMessage: request.conversationUserMessage, comparisonIndex: request.comparisonIndex ?? 0 } });
    jobs.unshift(job); return ok({ job: structuredClone(job) });
  },
};
Object.assign(window, { luxy: bridge });
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
function check(value: unknown, label: string): asserts value { if (!value) throw Error(label); }
function el<T extends HTMLElement = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  check(node, 'Falta ' + selector); return node;
}
async function until(test: () => boolean, label: string): Promise<void> {
  const end = Date.now() + 14000;
  while (!test() && Date.now() < end) await delay(12);
  check(test(), label + ' · ' + pet()?.dataset.pose + ' · ' + pet()?.dataset.place);
}
const pet = () => document.querySelector<HTMLElement>('.butterfly');
const atPose = (pose: string) => until(() => pet()?.dataset.pose === pose, 'Se esperaba ' + pose);
const settled = (place: string) => until(() => pet()?.dataset.place === place && pet()?.dataset.pose !== 'flying', 'Aterrizar en ' + place);
const home = () => el('[aria-label="Luxy · Inicio"]').click();
const chat = () => el('[aria-label="Escribir un mensaje"]').click();
const settings = () => el('[aria-label="Ajustes de Luxy"]').click();
async function mount(): Promise<void> { await import('../../src/renderer/main.js'); await until(() => Boolean(pet()), 'Mariposa al abrir'); }
function emit(job: StudioJob, event: Record<string, unknown>): void {
  const value = agentEventSchema.parse({ at: new Date().toISOString(), jobId: job.id, shortId: job.shortId, ...event });
  listeners.forEach(fn => fn(value));
}
function center(rect: DOMRect): [number, number] { return [rect.x + rect.width / 2, rect.y + rect.height / 2]; }
function distance(a: DOMRect, b: DOMRect): number {
  const [x,y] = center(a), [u,v] = center(b);
  return Math.hypot(x-u,y-v);
}
function placed(place: string): void {
  const butterfly = el('.butterfly');
  const box = butterfly.getBoundingClientRect();
  const perch = el('[data-butterfly-perch="' + place + '"]');
  check(document.querySelectorAll('.butterfly').length === 1, 'Una sola mascota');
  check(box.width > 0 && box.left >= -1 && box.top >= -1 && box.right <= innerWidth+1 && box.bottom <= innerHeight+1, 'Dentro de la ventana');
  check(distance(box, perch.getBoundingClientRect()) < 4, 'Centrada en ' + place + ': ' +
    JSON.stringify([box.toJSON(), perch.getBoundingClientRect().toJSON(), butterfly.dataset.place, innerWidth,
      getComputedStyle(butterfly).transform, getComputedStyle(butterfly).left, butterfly.outerHTML.substring(0,240)]));
  check(!butterfly.matches(':focus-within'), 'El foco pertenece a la página');
  for (const control of document.querySelectorAll('textarea,input,button,select')) {
    if (control.closest('.butterfly') || !control.checkVisibility()) continue;
    const rect = control.getBoundingClientRect();
    const overlap = Math.min(box.right,rect.right)-Math.max(box.left,rect.left) > 2 &&
      Math.min(box.bottom,rect.bottom)-Math.max(box.top,rect.top) > 2;
    check(!overlap, 'Solape con ' + (control.getAttribute('aria-label') ?? control.textContent ?? control.tagName));
  }
}
async function sendTurn(message: string): Promise<StudioJob> {
  const count = jobs.length;
  const field = el<HTMLTextAreaElement>('#chat-message');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field,message);
  field.dispatchEvent(new Event('input',{bubbles:true}));
  const send = el<HTMLButtonElement>('[aria-keyshortcuts="Control+Enter"]');
  await until(() => !send.disabled, 'Enviar habilitado'); send.click();
  await until(() => jobs.length === count+1, 'Turno aceptado');
  const job = jobs[0]!;
  job.status = 'running'; job.startedAt = new Date().toISOString();
  emit(job,{type:'job.claimed',provider:job.provider,projectAlias:job.projectAlias});
  await atPose('working');
  return job;
}
function finish(job: StudioJob, outcome: 'success' | 'error' | 'cancelled'): void {
  job.completedAt = new Date().toISOString();
  if (outcome === 'success') {
    job.status = 'completed'; job.resultSummary = 'Azul cobalto y violeta.';
    emit(job,{type:'job.completed',summary:job.resultSummary,filesChanged:0,testsPassed:0,testsFailed:0,durationMs:900,
      worktreePath:null,branch:null,projectAlias:job.projectAlias});
  } else if (outcome === 'error') {
    job.status = 'failed'; job.errorMessage = 'El modelo de muestra interrumpió la conexión.';
    emit(job,{type:'job.failed',errorMessage:job.errorMessage,worktreePath:null});
  } else {
    job.status = 'cancelled'; emit(job,{type:'job.cancelled',modifiedFiles:0,worktreePath:null});
  }
}
async function sampleTurns(): Promise<void> {
  const first = await sendTurn('¿Qué colores tienen las alas?');
  const butterfly = el('.butterfly');
  const beat = butterfly.querySelector('.butterfly-wing--left')?.getAnimations()[0];
  check(beat, 'Aleteo de trabajo');
  for (const message of ['Azul cobalto','Azul cobalto y violeta.']) {
    emit(first,{type:'job.output',message}); await delay(180);
    check(butterfly.getAnimations({subtree:true}).includes(beat), 'Streaming continuo');
  }
  await delay(480); finish(first,'success'); await atPose('success'); await atPose('idle');
  await until(() => document.body.innerText.includes('Azul cobalto'), 'Respuesta real en el lector');
  const second = await sendTurn('Abre el catálogo de muestra.');
  await delay(650); finish(second,'error'); await atPose('error');
  check(butterfly.textContent?.includes('!'), 'Signo de error');
  await until(() => Boolean(document.querySelector('.chat-response-error')), 'Aviso real de fallo');
  const details = el<HTMLDetailsElement>('.chat-response-error details'); details.open = true;
  check(details.innerText.includes('interrumpió la conexión'), 'Causa del fallo');
  await atPose('idle');
  finish(second,'error'); await delay(40); check(pet()?.dataset.pose === 'idle','Fallo repetido');
}
async function checkVisibilityDuring(job: StudioJob): Promise<void> {
  Object.defineProperty(document,'hidden',{ configurable:true, get:() => true });
  document.dispatchEvent(new Event('visibilitychange')); await delay(60);
  check(pet()?.dataset.paused === 'true','Pausa al ocultar');
  check(el('.butterfly').getAnimations({subtree:true}).every(animation => animation.playState === 'paused'), 'Alas detenidas');
  Reflect.deleteProperty(document,'hidden'); document.dispatchEvent(new Event('visibilitychange'));
  await delay(30); check(pet()?.dataset.paused === 'false','Reanudar al mostrar');
  emit(job,{type:'job.output',message:'Sigue en marcha'}); await atPose('working');
}
async function flyToChat() {
  const visual = el('.butterfly');
  const departure = visual.getBoundingClientRect();
  const started = Date.now();
  let previous = departure;
  let previousTime = performance.now();
  let steps = 0;
  let peakSpeed = 0;
  const forewing = el('.butterfly-wing--right .butterfly-forewing');
  const hindwing = el('.butterfly-wing--right .butterfly-hindwing');
  const left = visual.querySelector<SVGGraphicsElement>('.butterfly-wing--left .butterfly-forewing');
  const right = visual.querySelector<SVGGraphicsElement>('.butterfly-wing--right .butterfly-forewing');
  const thorax = visual.querySelector<SVGGraphicsElement>('.butterfly-body > g');
  const painted: { y:number; span:number; size:number; at:number }[] = [];
  let folded = false;
  let trailing = false;
  let turned = false;
  chat(); await atPose('flying'); el('#workspace[data-place="conversaciones"]');
  check(!document.elementFromPoint(...center(el('.butterfly').getBoundingClientRect()))?.closest('.butterfly'),'Vuelo permeable');
  check(el<HTMLButtonElement>('.butterfly-hit').disabled,'Vuelo fuera del foco');
  while (pet()?.dataset.pose === 'flying' && Date.now() - started < 14000) {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const now = performance.now();
    const rect = visual.getBoundingClientRect();
    // dos observadores de rAF se pueden intercalar. Una muestra abarca al menos un cuadro del vídeo.
    if (now - previousTime < 32) continue;
    const shift = distance(previous, rect);
    check(shift < 18 + (now-previousTime)*.44, 'Salto entre cuadros de ' + shift.toFixed(1) + ' px');
    peakSpeed = Math.max(peakSpeed, shift / (now-previousTime));
    if (visual.dataset.pose === 'flying') {
      const fore = new DOMMatrix(getComputedStyle(forewing).transform);
      const hind = new DOMMatrix(getComputedStyle(hindwing).transform);
      const body = new DOMMatrix(getComputedStyle(el('.butterfly-body')).transform);
      folded ||= fore.a < .67 && Math.abs(fore.b) > .14;
      trailing ||= fore.a - hind.a > .08;
      turned ||= Math.abs(Math.atan2(body.b, body.a)) > .65;
      const l = left?.getScreenCTM(), r = right?.getScreenCTM(), center = thorax?.getScreenCTM();
      if (l && r && center) {
        const a = new DOMPoint(6,13).matrixTransform(l), b = new DOMPoint(94,13).matrixTransform(r);
        painted.push({ y:new DOMPoint(50,53).matrixTransform(center).y, span:Math.hypot(a.x-b.x,a.y-b.y), size:rect.width, at:now });
      }
    }
    previousTime = now; previous = rect; steps++;
  }
  const ended = Date.now();
  await settled('composer'); placed('composer');
  const elapsed = ended - started;
  check(elapsed > 1400 && elapsed < 14000 && steps > 18, 'Duración y continuidad del vuelo: '+elapsed+' ms');
  check(folded && trailing && turned, 'Ala anterior plegada, posterior retrasada y cuerpo orientado en vuelo');
  const top = Math.min(...painted.map(frame => frame.y));
  const drop = painted[painted.length-1]!.y - top;
  const descent = painted.filter(frame => frame.y > top+drop*.27 && frame.y < top+drop*.88);
  let low = 0, narrow = Infinity, supports = 0, maxSink = 0;
  for (let i=0; i<descent.length; i++) {
    const frame = descent[i]!;
    const past = descent[i-2];
    if (past && frame.at-past.at < 165) maxSink = Math.max(maxSink, (frame.y-past.y)*1000/(frame.at-past.at));
    if (frame.span < .53*frame.size) { low = Math.max(low, frame.y); narrow = Math.min(narrow,frame.span); }
    if (low) {
      low = Math.max(low,frame.y);
      if (frame.span > .70*frame.size && frame.span-narrow > 10 && low-frame.y > 1.2) {
        supports++; low = 0; narrow = Infinity;
      }
    }
  }
  check(supports >= 2 && maxSink < 220, 'Descenso sostenido: '+supports+' batidos, máximo '+Math.round(maxSink)+' px CSS/s');
  return { started, ended, elapsed, steps, supports, maxSink:Math.round(maxSink), peakPxPerSecond:Math.round(1000*peakSpeed) };
}
async function verifyButterfly(): Promise<string> {
  await mount(); await atPose('welcome'); await atPose('idle'); placed('home');
  for (const pose of ['wave','bow','hop']) {
    el('button.butterfly-hit').click(); await atPose(pose); await atPose('idle');
  }
  const flight = await flyToChat();
  const field = el('#chat-message'); field.focus();
  const hit = el('button.butterfly-hit');
  check(!hit.dispatchEvent(new MouseEvent('mousedown',{ bubbles:true, cancelable:true })), 'El saludo de ratón conserva el foco del editor');
  hit.click(); await atPose('wave'); check(document.activeElement === field,'Foco conservado'); await atPose('idle');
  await sampleTurns();
  const third = await sendTurn('Prueba de cancelación.'); await checkVisibilityDuring(third);
  settings(); await atPose('flying'); await atPose('working'); placed('header');
  chat(); await atPose('flying'); await delay(80);
  const old = el('.butterfly').getBoundingClientRect(); home(); await delay(22);
  check(distance(old,el('.butterfly').getBoundingClientRect()) < Math.max(100,innerWidth*.15),'Redirección desde posición visible');
  finish(third,'cancelled'); await atPose('cancelled'); check(!pet()?.textContent?.includes('!'),'Cancelación suave');
  await atPose('idle'); placed('home');
  const late = workspaceJob({id:crypto.randomUUID(),shortId:'LUX-F'});
  chat(); await atPose('flying'); finish(late,'error'); await delay(35);
  check(pet()?.dataset.pose === 'flying','El fallo espera al aterrizaje');
  await atPose('error'); await atPose('idle');
  const pending = workspaceJob({id:crypto.randomUUID(),shortId:'LUX-P',metadata:{}});
  settings(); await atPose('flying');
  emit(pending,{type:'job.completed',summary:'Prueba de aprobación',projectAlias:'taller',worktreePath:'C:/prueba/taller',
    branch:'luxy/demo',filesChanged:1,testsPassed:1,testsFailed:0,durationMs:800});
  await atPose('approval'); check(pet()?.textContent?.includes('?'),'Aprobación al posarse'); home();
  await until(() => Boolean(document.querySelector('[data-butterfly-perch=approval]')), 'Aviso de aprobación');
  await settled('home');
  el('[data-butterfly-perch=approval]').scrollIntoView({block:'center'});
  await settled('approval'); await atPose('approval'); placed('approval');
  emit(pending,{type:'approval.resolved',action:'discard',ok:true,message:'Descartado en la muestra'}); await atPose('idle');
  settings(); await settled('header');
  let release = (): void => {};
  hold = new Promise<void>(resolve => { release = resolve; });
  // el IPC del historial queda pendiente, pero el cambio de página ya se ha pintado.
  chat(); await until(() => Boolean(document.querySelector('#workspace[data-place="conversaciones"]')), 'Chat durante la carga');
  await settled('header');
  await delay(540); placed('header'); check(pet()?.dataset.pose === 'idle','Espera sin bucle');
  release(); hold = null; await settled('composer'); placed('composer');
  document.documentElement.dataset.motion = 'reduced'; await delay(30);
  settings(); await settled('header'); placed('header');
  check(!el('.butterfly').getAnimations({subtree:true}).length,'Preferencia de movimiento de Luxy');
  return 'Recorrido y tareas verificados en ' + innerWidth + ' × ' + innerHeight + ' · vuelo ' + flight.elapsed +
    ' ms, ' + flight.steps + ' muestras, máximo ' + flight.peakPxPerSecond + ' px CSS/s, ' + flight.supports +
    ' batidos con recuperación, bajada máxima ' + flight.maxSink + ' px CSS/s';
}
async function reducedButterfly(): Promise<string> {
  await mount(); check(matchMedia('(prefers-reduced-motion: reduce)').matches, 'Preferencia del sistema');
  let flew = false;
  const observer = new MutationObserver(() => { if (pet()?.dataset.pose === 'flying') flew = true; });
  observer.observe(el('.butterfly'),{attributes:true,attributeFilter:['data-pose']});
  chat(); await settled('composer'); placed('composer');
  const job = await sendTurn('Prueba estática.'); finish(job,'error'); await atPose('error');
  check(pet()?.textContent?.includes('!') && !el('.butterfly').getAnimations({subtree:true}).length,'Fallo estático');
  const pending = workspaceJob({id:crypto.randomUUID(),shortId:'LUX-Q'});
  emit(pending,{type:'approval.pending',approvalId:'uno',action:'commit'}); await atPose('approval');
  check(pet()?.textContent?.includes('?') && !el('.butterfly').getAnimations({subtree:true}).length,'Aprobación estática');
  observer.disconnect(); check(!flew,'El traslado reducido fue inmediato');
  return 'Movimiento reducido verificado';
}
let faded = false;
let observeMove: MutationObserver | undefined;
Object.assign(window, { verifyButterfly, reducedButterfly,
  resizeStart: async () => { await mount(); await atPose('idle'); chat(); await atPose('flying'); },
  resizeEnd: async () => { await settled('composer'); placed('composer'); return 'Destino recalculado'; },
  nativeMoveStart: async () => {
    await mount(); await atPose('idle'); chat(); await settled('composer');
    const visual = el('.butterfly');
    observeMove = new MutationObserver(() => {
      if (Number(visual.style.opacity) < .99) faded = true;
    });
    observeMove.observe(visual,{attributes:true});
    settings(); await atPose('flying');
    return true;
  },
  nativeMoveEnd: async () => {
    await settled('header'); placed('header'); observeMove?.disconnect();
    check(faded, 'Fundido al recibir el cambio de coordenadas');
    return 'Fundido con coordenadas de la ventana simuladas en el renderer';
  },
  remoteDuringNavigation: async () => {
    const remote = workspaceJob({ id: crypto.randomUUID(), targetMachineId:'22222222-2222-4222-8222-222222222222', status:'running' });
    jobs.push(remote); await mount(); await atPose('working');
    settings(); await settled('header'); await atPose('working');
    remote.status = 'completed'; remote.completedAt = new Date().toISOString();
    await atPose('success'); await atPose('idle');
    return 'Trabajo de otro equipo terminado en Ajustes';
  },
  setupButterfly: async () => {
    configured = false; await mount(); await until(() => Boolean(document.querySelector('.setup')), 'Configuración inicial');
    await settled('header'); placed('header'); return 'Primeros pasos en ventana estrecha';
  },
  demoReady: async () => { await mount(); await atPose('idle'); placed('home'); },
  demoButterfly: async () => {
    await delay(850);
    const flight = await flyToChat();
    await delay(600); await sampleTurns(); await delay(450);
    return flight;
  },
});
