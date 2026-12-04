import { agentEventSchema, buildCatalogSnapshot, storedAgentConfigSchema, studioJobCreateRequestSchema, type AgentEvent, type StudioJob } from '@luxy/shared';
import { workspaceJob } from '../../src/renderer/workspace-job.fixture.js';
import { desktopSections, type DesktopSection } from '../../src/renderer/desktop-navigation.js';

const machine = { id: '11111111-1111-4111-8111-111111111111', name: 'equipo-demo', online: true,
  enabled: true, projects: ['taller'], providers: ['codex'] };
const catalogSource = { id:'muestra',displayName:'Catálogo de muestra',enabled:true,model:'Azul',
  apiKeyEnv:'connection:muestra',baseUrl:'https://example.invalid/v1' };
const config = storedAgentConfigSchema.parse({ machineId: machine.id, machineName: machine.name, gatewayUrl: 'https://example.invalid',
  providers:{http:[catalogSource]} });
const snapshot = { ...buildCatalogSnapshot({connectionId:catalogSource.id,fetchedAt:'2026-12-03T08:00:00Z',
  modelsPayload:{data:[{id:'Azul'},{id:'Violeta'}]}, pricingPayload:null}),source:'http' };
const ok = <T,>(value: T) => ({ ok: true as const, value });
const jobs: StudioJob[] = [];
const listeners = new Set<(event: AgentEvent) => void>();
let hold: Promise<void> | null = null;
let configured = true;
let unlocked = false;
const bridge = {
  getConfig: async () => ok({ configured, configPath: '', config: configured ? config : null, secrets: { encryptionAvailable: true, configured: {} } }),
  getAgentStatus: async () => ok({ runState: 'running', lastError: null, agent: { machineName: machine.name,
    gatewayConnected: true, lastHeartbeatAt: null, activeJob: null, startedAt: new Date().toISOString(),
    projects: machine.projects, providers: machine.providers, pendingEvents: 0 } }),
  getVaultStatus: async () => ok({configured:true,unlocked,methods:{password:true,recovery:false,device:false},
    autoLockMinutes:5,lockingInMs:null,account:{email:null,signedIn:false,expiresAt:null,openedWithRecoveryKey:false},
    mediaProviderConfigured:false,hordeConfigured:false,hordeAnonymous:false}),
  getAppInfo: async () => ok({appVersion:'1.0.0',electronVersion:'test',nodeVersion:'test',platform:'win32',
    hostname:machine.name,logsDirectory:'',encryptionAvailable:true,agentBuild:null}),
  onVaultLocked: () => () => {}, onHordeProgress: () => () => {},
  cliAccounts: async () => ok({accounts:[],login:null,agentRefreshed:null}), onCliLoginUpdate: () => () => {},
  getIslandSettings: async () => ({ enabled:true, visibility:'shortcut', positioned:false, corner:null,
    shortcutAvailable:true, shortcutLabel:'Ctrl + Mayús + Espacio', pausedBy:null }),
  onIslandSettingsChanged: () => () => {},
  tailLogs: async () => { await hold; return ok({ lines:[] }); },
  readCatalog: async () => ok({ snapshot }),
  refreshCatalog: async () => ({ok:false,error:'El catálogo de muestra está desconectado.',hint:null}),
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
const greetings = ['wave','bow','hop','curious','stretch','twirl'];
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
  const perch = butterfly.closest<HTMLElement>('[data-butterfly-perch]');
  check(perch?.dataset.butterflyPerch === place, 'Posadero activo en ' + place);
  check(document.querySelectorAll('.butterfly').length === 1, 'Una sola mascota');
  check(box.width > 0 && box.left >= -1 && box.top >= -1 && box.right <= innerWidth+1 && box.bottom <= innerHeight+1, 'Dentro de la ventana');
  check(distance(box, perch.getBoundingClientRect()) < 4, 'Centrada en ' + place + ': ' +
    JSON.stringify([box.toJSON(), perch.getBoundingClientRect().toJSON(), butterfly.dataset.place, innerWidth,
      getComputedStyle(butterfly).transform, getComputedStyle(butterfly).left, butterfly.outerHTML.substring(0,240)]));
  check(!butterfly.matches(':focus-within'), 'El foco pertenece a la página');
  for (const control of document.querySelectorAll('textarea,input,button,select')) {
    if (control.closest('.butterfly') || !control.checkVisibility()) continue;
    if (control.closest('dialog') !== butterfly.closest('dialog')) continue;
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
  const painted: { x:number; y:number; span:number; size:number; at:number }[] = [];
  let folded = false;
  let trailing = false;
  let turned = false;
  const action = el<HTMLButtonElement>('.daily-actions button.btn--primary');
  check(action.textContent?.trim() === 'Nueva conversación', 'Acceso principal de Inicio');
  action.click(); await atPose('flying'); el('#workspace[data-place="conversaciones"]');
  el('#chat-message');
  const lettering = ['.chat-title-switch > span','.chat-flow__location','.chat-empty-reader h3','.chat-empty-reader p'].map(selector => {
    const range = document.createRange();
    range.selectNodeContents(el(selector));
    return range;
  });
  const silhouette = Array.from(visual.querySelectorAll('svg path'));
  const checkClearance = (): void => {
    const labels = lettering.map(range => range.getBoundingClientRect());
    const toolbarBottom = el('.flow-bar').getBoundingClientRect().bottom;
    for (const part of silhouette) {
      const box = part.getBoundingClientRect();
      check(box.top >= toolbarBottom,'El ala invade la barra superior');
      check(box.left >= -1 && box.right <= innerWidth+1,'El ala sale por el lateral de la ventana: '+box.x);
      const overlap = labels.findIndex(ink => box.right > ink.left && box.left < ink.right &&
        box.bottom > ink.top && box.top < ink.bottom);
      if (overlap !== -1) throw Error('La silueta tapa «'+lettering[overlap]!.toString()+'» a '+(Date.now()-started)+' ms '+JSON.stringify({box,text:labels[overlap]}));
    }
  };
  checkClearance();
  check(!document.elementFromPoint(...center(el('.butterfly').getBoundingClientRect()))?.closest('.butterfly'),'Vuelo permeable');
  check(el<HTMLButtonElement>('.butterfly-hit').disabled,'Vuelo fuera del foco');
  while (pet()?.dataset.pose === 'flying' && Date.now() - started < 14000) {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const now = performance.now();
    const rect = visual.getBoundingClientRect();
    checkClearance();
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
        const bodyCenter = new DOMPoint(50,53).matrixTransform(center);
        painted.push({ x:bodyCenter.x, y:bodyCenter.y, span:Math.hypot(a.x-b.x,a.y-b.y), size:rect.width, at:now });
      }
    }
    previousTime = now; previous = rect; steps++;
  }
  const ended = Date.now();
  const landedAt = performance.now();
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
  const lastStroke = painted.filter(p => landedAt-p.at < 720 && landedAt-p.at > 420);
  const glide = painted.find(p => landedAt-p.at < 250);
  const tucked = lastStroke.reduce((a,b) => a.span/a.size < b.span/b.size ? a : b);
  check(glide && tucked.span/tucked.size < .56 && glide.span/glide.size > .76, 'Batido final antes del contacto');
  const lateral = Math.abs(tucked.x-glide.x);
  check(lateral > glide.size*.28, 'Avance lateral mientras abre las alas: '+lateral.toFixed(1));
  check(Math.abs(glide.y-painted.at(-1)!.y) < 4,'Planeo final hasta el posadero');
  return { viewport:[innerWidth,innerHeight], started, ended, elapsed, steps, supports,
    lateral:Math.round(lateral), maxSink:Math.round(maxSink), peakPxPerSecond:Math.round(1000*peakSpeed) };
}
async function verifyButterfly(): Promise<string> {
  await mount(); await atPose('welcome'); await atPose('idle'); placed('home');
  for (const pose of greetings) {
    const button = el('button.butterfly-hit');
    button.click(); button.click();
    await atPose(pose);
    const animation = el('.butterfly').getAnimations({subtree:true})[0];
    check(animation,'Animación visible de '+pose);
    await delay(190); button.click();
    check(el('.butterfly').getAnimations({subtree:true}).includes(animation),'Clic repetido conserva la animación de '+pose);
    if (pose === 'twirl') {
      check(distance(el('.butterfly-figure').getBoundingClientRect(),button.getBoundingClientRect()) > 4,'Vueltecita lateral');
    }
    await atPose('idle');
  }
  const flight = await flyToChat();
  const field = el('#chat-message');
  check(document.activeElement === field,'Nueva conversación enfoca el editor');
  const hit = el('button.butterfly-hit');
  check(!hit.dispatchEvent(new MouseEvent('mousedown',{ bubbles:true, cancelable:true })), 'El saludo de ratón conserva el foco del editor');
  hit.click(); await atPose('wave'); check(document.activeElement === field,'Foco conservado'); await atPose('idle');
  for (const pose of greetings.slice(1,-1)) { hit.click(); await atPose(pose); await atPose('idle'); }
  hit.click(); await atPose('twirl'); await delay(365);
  const orbit = el('.butterfly-figure').getBoundingClientRect();
  el('[aria-label="Volver"]').click(); await atPose('flying');
  check(distance(orbit,el('.butterfly-figure').getBoundingClientRect()) < 8,'La vuelta parte del dibujo en movimiento');
  await settled('home'); placed('home'); await atPose('idle');
  el<HTMLButtonElement>('.daily-actions button.btn--primary').click(); await settled('composer');
  hit.click(); await atPose('wave');
  await sampleTurns();
  const third = await sendTurn('Prueba de cancelación.'); await checkVisibilityDuring(third);
  settings(); await atPose('flying'); await atPose('working'); placed('section');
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
  settings(); await settled('section'); home(); await settled('home');
  let release = (): void => {};
  hold = new Promise<void>(resolve => { release = resolve; });
  // el IPC del historial queda pendiente, pero el cambio de página ya se ha pintado.
  el<HTMLButtonElement>('.daily-actions button.btn--primary').click();
  await until(() => Boolean(document.querySelector('#workspace[data-place="conversaciones"]')), 'Chat durante la carga');
  await settled('header');
  await delay(540); placed('header'); check(pet()?.dataset.pose === 'idle','Espera sin bucle');
  release(); hold = null; await settled('composer'); placed('composer');
  el('[aria-label="Volver"]').click(); await settled('home');
  const departure = performance.now();
  settings(); await settled('section');
  const shortMs = Math.round(performance.now()-departure);
  check(shortMs >= 450 && shortMs <= 660,'Traslado corto a Ajustes: '+shortMs+' ms');
  document.documentElement.dataset.motion = 'reduced'; await delay(30);
  settings(); await settled('section'); placed('section');
  check(!el('.butterfly').getAnimations({subtree:true}).length,'Preferencia de movimiento de Luxy');
  return 'Recorrido y tareas verificados en ' + innerWidth + ' × ' + innerHeight + ' · vuelo ' + flight.elapsed +
    ' ms, ' + flight.steps + ' muestras, máximo ' + flight.peakPxPerSecond + ' px CSS/s, ' + flight.supports +
    ' batidos con recuperación, bajada máxima ' + flight.maxSink + ' px CSS/s, avance lateral final ' + flight.lateral + ' px, a Ajustes '+shortMs+' ms';
}
async function reducedButterfly(): Promise<string> {
  await mount(); check(matchMedia('(prefers-reduced-motion: reduce)').matches, 'Preferencia del sistema');
  let flew = false;
  const observer = new MutationObserver(() => { if (pet()?.dataset.pose === 'flying') flew = true; });
  observer.observe(el('.butterfly'),{attributes:true,attributeFilter:['data-pose']});
  settings(); await settled('section'); placed('section');
  const tab = [...el('[aria-label="Secciones de ajustes"]').querySelectorAll('button')].find(b => b.textContent === 'Seguridad');
  check(tab, 'Seguridad con movimiento reducido'); tab.click();
  await until(() => tab.getAttribute('aria-pressed') === 'true','Cambio de pestaña estático');
  check(pet()?.dataset.pose === 'idle' && !el('.butterfly').getAnimations({subtree:true}).length,'Pestaña sin vuelo ni gesto');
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
async function travel(action: () => void, arrived: () => boolean, place: string, label: string, checkCircle = false) {
  const points: [number, number][] = [];
  const origin = el('.butterfly').getBoundingClientRect();
  const [x,y] = center(origin);
  let started = 0, folds = 0, maxBank = 0, folded = false;
  let raf = 0;
  const sample = (): void => {
    const node = pet();
    if (node?.dataset.pose === 'flying' && Number(getComputedStyle(node).opacity) > .95) {
      if (!started) started = Date.now();
      points.push(center(node.getBoundingClientRect()));
      if (checkCircle) {
        const body = new DOMMatrix(getComputedStyle(el('.butterfly-body')).transform);
        const foldsOfWings = ['left','right'].map(side => {
          const matrix = new DOMMatrix(getComputedStyle(el('.butterfly-wing--'+side+' .butterfly-forewing')).transform);
          return Math.acos(Math.min(1,Math.max(-1,matrix.a)))*180/Math.PI;
        });
        const fold = (foldsOfWings[0]!+foldsOfWings[1]!)/2;
        maxBank = Math.max(maxBank,Math.abs(Math.atan2(body.b,body.a)*180/Math.PI));
        if (!folded && fold > 42) folds++;
        if (fold > 42) folded = true;
        if (fold < 27) folded = false;
      }
    }
    raf = requestAnimationFrame(sample);
  };
  raf = requestAnimationFrame(sample);
  try {
    action();
    await until(arrived, 'Contenido de ' + label);
    await atPose('flying');
    await settled(place); placed(place);
    const ended = Date.now();
    check(points.length > 2 && points.some(p => Math.hypot(p[0]-points[0]![0],p[1]-points[0]![1]) > 15),
      'Faltó un arco visible en ' + label);
    check(!el('#workspace').innerText.toLowerCase().includes('no se pudo pintar'), 'Panel averiado en ' + label);
    const area = Math.abs(points.slice(1).reduce((sum,p,i) => sum + (points[i]![0]-x)*(p[1]-y)-(p[0]-x)*(points[i]![1]-y),0))/2;
    if (checkCircle) {
      check(distance(origin,el('.butterfly').getBoundingClientRect()) < 2,'Regresa al mismo posadero');
      check(area > origin.width**2*.55 && maxBank < 40 && folds >= 3, 'Vuelta redonda con el cuerpo erguido y tres batidos: '+JSON.stringify({area,maxBank,folds}));
      check(pet()?.dataset.pose === 'idle','Queda posada después de la vuelta');
    }
    return { started,ended,elapsed:ended-started,area:Math.round(area),maxBank:Math.round(maxBank),folds };
  } finally { cancelAnimationFrame(raf); }
}
async function findSection(id: DesktopSection, label: string, place = id === 'inicio' ? 'home' : id === 'conversaciones' ? 'composer' : 'section'): Promise<void> {
  el('.flow-launch').click();
  await settled('dialog'); placed('dialog');
  const input = el<HTMLInputElement>('dialog[open] input[aria-controls="finder-results"]');
  check(document.activeElement === input, 'El buscador conserva el foco');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set?.call(input,label);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  const option = () => [...document.querySelectorAll<HTMLButtonElement>('#finder-results [data-kind="Espacio"]')]
    .find(button => button.querySelector('strong')?.textContent?.trim() === label);
  await until(() => !!option(), 'Destino ' + label);
  const hit = option(); check(hit, 'Resultado de ' + label);
  await travel(() => hit.click(), () => el('#workspace').dataset.place === id,place,label);
  if (id !== 'inicio') {
    check(pet()?.dataset.pose === 'arrival', 'Faltó el gesto de llegada en ' + label);
    check(el('.butterfly-body').getAnimations().length > 0, 'Cuerpo animado en ' + label);
  }
}
async function verifyRoutes(): Promise<string> {
  await mount(); await atPose('idle'); placed('home');
  for (const section of [...desktopSections.slice(1),desktopSections[0]]) {
    await findSection(section.id,section.label);
    if (section.id === 'modelos') {
      const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('#workspace button')];
      const atlas = buttons().find(b => b.textContent?.includes('Abrir atlas'));
      check(atlas, 'Abrir atlas del catálogo ficticio'); atlas.click();
      await until(() => !!document.querySelector('.model-atlas'), 'Atlas montado');
      el('.model-atlas h3').scrollIntoView({block:'center'});
      await settled('panel'); placed('panel'); atlas.click();
      const compare = buttons().find(b => b.textContent === 'Comparar con otro modelo');
      check(compare,'Comparar las dos fichas'); compare.click();
      const other = [...document.querySelectorAll<HTMLButtonElement>('.catalog-row')].find(b => b.getAttribute('aria-pressed') !== 'true');
      check(other,'Segunda ficha de modelo'); other.click();
      await until(() => !!document.querySelector('.model-comparison'), 'Comparación de fichas');
      el('.model-comparison h3').scrollIntoView({block:'center'}); await settled('panel'); placed('panel');
      const open = buttons().find(b => b.textContent === 'Probar estos dos modelos');
      check(open,'Banco de pruebas del catálogo'); open.focus(); open.click();
      await settled('dialog'); placed('dialog');
      const dialog = el<HTMLDialogElement>('.catalog-pair-dialog');
      dialog.scrollTop = dialog.scrollHeight;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      check(getComputedStyle(el('.butterfly')).visibility === 'visible' && pet()?.closest('dialog') === dialog, 'Posadero durante el scroll del diálogo');
      const back = [...dialog.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Volver a las fichas');
      check(back,'Volver a las fichas'); back.click();
      await until(() => document.activeElement === open, 'Restaurar foco en el catálogo');
      const refresh = buttons().find(b => b.textContent === 'Actualizar modelos');
      check(refresh, 'Actualizar modelos'); refresh.scrollIntoView({block:'center'}); refresh.click();
      await atPose('error'); check(el('#workspace').innerText.includes('desconectado'), 'Causa del fallo de catálogo');
      await atPose('idle');
    }
    if (section.id === 'registros') {
      let release = ():void => {};
      hold = new Promise<void>(resolve => { release = resolve; });
      const refresh = [...document.querySelectorAll<HTMLButtonElement>('.tool-actions button')].find(b => b.textContent === 'Actualizar');
      check(refresh, 'Actualizar registros'); refresh.click(); await atPose('working');
      release(); hold = null; await atPose('success'); await atPose('idle');
    }
    const groups: Partial<Record<DesktopSection,string>> = { ajustes:'Secciones de ajustes',laboratorio:'Áreas de Laboratorio',registros:'Nivel del registro' };
    const group = groups[section.id];
    if (!group) continue;
    const rail = el('[aria-label="'+group+'"]');
    const tabs = [...rail.querySelectorAll<HTMLButtonElement>(':scope > button[aria-pressed]')];
    const initial = tabs.find(tab => tab.getAttribute('aria-pressed') === 'true');
    check(initial && tabs.length >= 3, 'Pestañas de ' + group);
    let circleMs = 0;
    for (const tab of [...tabs.filter(button => button !== initial),initial]) {
      const circle = section.id === 'ajustes' && tab.textContent === 'Seguridad';
      const result = await travel(() => tab.click(), () => tab.getAttribute('aria-pressed') === 'true','section',section.label + ' · ' + tab.textContent,circle);
      if (circle) circleMs = result.elapsed;
    }
    if (circleMs) {
      const [first,last] = tabs.filter(button => button !== initial);
      check(first && last,'Dos destinos internos de Ajustes');
      const flight = travel(() => first.click(), () => last.getAttribute('aria-pressed') === 'true','section','Cambio durante la vuelta',true);
      await atPose('flying'); await delay(circleMs*.46); last.click();
      const result = await flight;
      check(Math.abs(result.elapsed-circleMs)<300,'Las dos pestañas compartieron un único vuelo');
    }
  }
  await travel(() => el('[aria-label="Volver"]').click(), () => el('#workspace').dataset.place === 'ajustes','section','Volver');
  await travel(() => el('[aria-label="Adelante"]').click(), () => el('#workspace').dataset.place === 'inicio','home','Adelante');
  return desktopSections.length + ' secciones, Explorar, Atlas, pestañas de Ajustes, Laboratorio y Registros, actualización, fallo de catálogo e historial en ' + innerWidth + ' × ' + innerHeight;
}
let observeMove: MutationObserver | undefined;
async function checkGreetingMotion(pose: string): Promise<void> {
  const matrix = (part: string) => new DOMMatrix(getComputedStyle(el('.butterfly-'+part)).transform);
  const button = el('.butterfly-hit').getBoundingClientRect();
  const untilTime = performance.now()+390;
  let observed = false;
  do {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const body = matrix('body'), left = matrix('wing--left'), right = matrix('wing--right');
    const figure = el('.butterfly-figure').getBoundingClientRect();
    switch (pose) {
      case 'wave': observed ||= right.a < .75 && left.a === 1; break;
      case 'bow': observed ||= body.b > .16 && body.f > 1; break;
      case 'hop': observed ||= body.f < -9 && Math.abs(figure.x-button.x) < 1; break;
      case 'curious': observed ||= body.b < -.30 && Math.abs(body.f) < 1; break;
      case 'stretch': observed ||= Math.abs(right.a-left.a) > .05; break;
      case 'twirl': observed ||= Math.abs(figure.x-button.x) > button.width*.15 && figure.y < button.y-2; break;
    }
  } while (!observed && performance.now()<untilTime);
  check(observed,'Movimiento visible de '+pose);
}
Object.assign(window, { verifyButterfly, verifyRoutes, reducedButterfly,
  keyboardReady: async () => {
    await mount(); await settled('home'); await atPose('idle');
    const button = el<HTMLButtonElement>('button.butterfly-hit');
    await until(() => !button.disabled && button.checkVisibility() && !!button.closest('[data-butterfly-perch=home]'),'Saludo de Inicio accesible');
    await until(() => !el('#workspace').getAnimations().some(animation => animation.playState === 'running'),'Fin de entrada de Inicio');
    button.focus();
    check(document.activeElement === button,'Foco de teclado en la mascota');
    document.dispatchEvent(new Event('scroll'));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    check(document.activeElement === button && pet()?.dataset.place === 'home','El posadero sigue visible después de medir el anillo de foco');
  },
  keyboardGreeted: async () => {
    await atPose('still');
    document.dispatchEvent(new Event('scroll'));
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    check(document.activeElement === el('button.butterfly-hit'),'El saludo conserva el foco del botón');
    check(!el('.butterfly').getAnimations({subtree:true}).length,'Saludo estático sin movimiento');
    await atPose('idle');
  },
  verifyApproach: async () => {
    await mount(); await atPose('idle');
    const start = center(el('.butterfly').getBoundingClientRect());
    settings(); await atPose('flying');
    const at = performance.now();
    const title = el('[data-butterfly-perch=section]').parentElement?.querySelector('h1,h2');
    check(title,'Título de Ajustes');
    const ink = document.createRange();
    ink.selectNodeContents(title);
    let crossings = 0;
    while (pet()?.dataset.pose === 'flying') {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const [x,y] = center(el('.butterfly').getBoundingClientRect());
      const box = ink.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) crossings++;
    }
    const elapsed = Math.round(performance.now()-at);
    const end = center(el('.butterfly').getBoundingClientRect());
    check(!crossings,'Cruce con el título: '+JSON.stringify({start,end,elapsed,crossings,title:ink.getBoundingClientRect().toJSON()}));
    check(elapsed >= 450 && elapsed <= 660,'Duración en Ajustes: '+elapsed);
    home(); await settled('home');
    let release = ():void => {};
    hold = new Promise<void>(resolve => { release = resolve; });
    el<HTMLButtonElement>('.daily-actions button.btn--primary').click();
    await atPose('flying'); await delay(110);
    el('[aria-label="Volver"]').click(); await until(() => el('#workspace').dataset.place === 'inicio','Volver con carga pendiente');
    release(); hold = null; await settled('home'); await delay(120); placed('home');
    check(!document.querySelector('[data-butterfly-perch=composer]'),'La carga antigua conserva Inicio');
    hold = new Promise<void>(resolve => { release = resolve; });
    el<HTMLButtonElement>('.daily-actions button.btn--primary').click();
    await atPose('flying'); await delay(240);
    const before = el('.butterfly').getBoundingClientRect();
    release(); hold = null;
    await until(() => pet()?.dataset.place === 'composer','Redirección al terminar la carga');
    const first = el('.butterfly').getBoundingClientRect();
    check(distance(before,first) < 14,'El posadero definitivo recibe el vuelo en curso');
    await settled('composer'); placed('composer');
    await atPose('idle');
    for (const pose of greetings) {
      el('button.butterfly-hit').click(); await atPose(pose);
      await checkGreetingMotion(pose);
      if (pose !== 'twirl') await atPose('idle');
    }
    el('.flow-launch').click(); await settled('dialog'); placed('dialog');
    check(pet()?.dataset.pose !== 'twirl' && document.activeElement?.matches('dialog input'),'El buscador toma el relevo de la vueltecita');
    return 'Inicio → Ajustes '+elapsed+' ms, título libre; carga liberada durante el vuelo y después de volver en '+innerWidth+' × '+innerHeight;
  },
  privateRoutes: async () => {
    unlocked = true; await mount(); await atPose('idle'); await findSection('privado','Privado','panel');
    const visit = async (group: string,name: string,title: string): Promise<void> => {
      const tab = [...el('[aria-label="'+group+'"]').querySelectorAll('button')].find(b => b.textContent?.trim() === name);
      check(tab,'Pestaña privada ' + name); tab.click();
      const heading = el('.private-room__head h2');
      await until(() => heading.textContent === title, 'Abrir ' + name);
      await atPose('flying');
      await until(() => ['arrival','idle'].includes(pet()?.dataset.pose ?? ''),'Llegada a ' + name);
      placed(pet()?.dataset.place ?? '');
      check(document.activeElement === heading, 'Foco del encabezado privado de ' + name);
    };
    const group = 'Secciones de Privado';
    await visit(group,'Visión','Prueba de visión'); await visit(group,'Cuenta','Cuenta y sincronización');
    await visit(group,'Conversación','Conversación privada');
    await visit('Dentro de la conversación','Archivos','Archivos del hilo');
    await visit(group,'Biblioteca','Biblioteca privada');
    return 'Biblioteca, Visión, Cuenta, conversación y archivos ficticios en ' + innerWidth + ' × ' + innerHeight;
  },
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
    await settled('section'); placed('section'); observeMove?.disconnect();
    check(faded, 'Fundido al recibir el cambio de coordenadas');
    return 'Fundido con coordenadas de la ventana simuladas en el renderer';
  },
  remoteDuringNavigation: async () => {
    const remote = workspaceJob({ id: crypto.randomUUID(), targetMachineId:'22222222-2222-4222-8222-222222222222', status:'running' });
    jobs.push(remote); await mount(); await atPose('working');
    settings(); await settled('section'); await atPose('working');
    remote.status = 'completed'; remote.completedAt = new Date().toISOString();
    await atPose('success'); await atPose('idle');
    return 'Trabajo de otro equipo terminado en Ajustes';
  },
  setupButterfly: async () => {
    configured = false; await mount(); await until(() => Boolean(document.querySelector('.setup')), 'Configuración inicial');
    await settled('section'); placed('section'); return 'Primeros pasos en ventana estrecha';
  },
  demoReady: async () => { await mount(); await atPose('idle'); placed('home'); },
  demoLanding: async () => {
    await delay(650);
    const flight = await flyToChat();
    await delay(600);
    return flight;
  },
  tourReady: async () => { await mount(); await atPose('idle'); await findSection('proyectos','Proyectos'); await atPose('idle'); },
  demoRouteTour: async () => {
    await delay(350);
    await travel(settings, () => el('#workspace').dataset.place === 'ajustes','section','Ajustes');
    await atPose('idle');
    const tab = [...el('[aria-label="Secciones de ajustes"]').querySelectorAll('button')].find(b => b.textContent === 'Seguridad');
    check(tab,'Seguridad');
    const circle = await travel(() => tab.click(), () => tab.getAttribute('aria-pressed') === 'true','section','Seguridad',true);
    await atPose('idle'); await delay(500);
    await findSection('registros','Registros'); await atPose('idle'); await delay(400);
    return circle;
  },
  demoButterfly: async () => {
    await delay(850);
    const flight = await flyToChat();
    await delay(600); await sampleTurns(); await delay(450);
    return flight;
  },
});
