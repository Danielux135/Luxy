// recorrido de la pantalla real con historial y catálogos en memoria, sin agente ni servicios.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { buildCatalogSnapshot, buildModelEvaluationPrompt, configurableProviderIdSchema, evaluateModelEvaluationCompletion, storedAgentConfigSchema } from '@luxy/shared';
import { ModelsPage } from '../../src/renderer/pages/Config.js';
import { workspaceJob } from '../../src/renderer/workspace-job.fixture.js';
import '../../src/renderer/styles.css';

const machineId = '11111111-1111-4111-8111-111111111111';
const date = '2026-11-18T08:15:00Z', fetchedAt = '2026-11-19T15:30:00Z';
const providers = ['first','second'].map(id => ({ id, displayName: id, enabled: true, model: 'A',
  apiKeyEnv: `connection:${id}`, baseUrl: `https://${id}.example.invalid/v1` }));
const config = storedAgentConfigSchema.parse({ machineId, machineName: 'test', gatewayUrl: 'https://example.invalid', providers: { http: providers } });
const summary = { configured: true, configPath: '', config, secrets: { encryptionAvailable: true, configured: Object.fromEntries(providers.map(p => [p.apiKeyEnv,true])) } };
const snapshots = new Map(providers.map(p => [p.id, { ...buildCatalogSnapshot({ connectionId: p.id, fetchedAt,
  modelsPayload: { data: [{ id: 'A', context_length: 65536, capabilities: { tools: true } },
    ...Array.from({length: 20}, (_, i) => ({ id: 'B-' + i }))] }, pricingPayload: null }), source: 'http' as const }]));
const meta = { studioMode: 'evaluation', evaluationId: 'speed-exact-v1', evaluationVersion: 1, evaluationPromptVersion: 1,
  evaluationFixtureId: null, evaluationValidationMode: 'automatic', evaluationScoring: 'timing', evaluationConfirmed: true };
const prompt = buildModelEvaluationPrompt(meta.evaluationId);
if (!prompt) throw Error('Sin prueba de rapidez');
const job = workspaceJob({ targetMachineId: machineId, provider: configurableProviderIdSchema.parse('first'), model: 'A', prompt: prompt.text,
  metadata: { ...meta, evaluationValidatedAt: date, evaluationResult: evaluateModelEvaluationCompletion({ metadata: meta, output: 'LISTO',
    responseOutcome: 'completed', model: 'A', durationMs: 500, usage: { inputTokens: 10, outputTokens: 2 } }) } });
let reads = 0, fail = false;
let ready: (() => void) | undefined;
const firstRead = new Promise<void>(resolve => { ready = resolve; });
Object.assign(window, { luxy: {
  readCatalog: async ({ connectionId }: { connectionId: string }) => ({ ok: true, value: { snapshot: snapshots.get(connectionId) } }),
  listStudioJobs: async () => { reads++; await firstRead; return fail ? { ok: false, error: 'Historial de prueba inaccesible' } : { ok: true, value: { jobs: [job] } }; },
} });
function check(value: unknown, label: string): asserts value { if (!value) throw Error(label); }
const host = document.getElementById('root'); if (!host) throw Error('Sin contenedor');
const root = createRoot(host);
const wait = () => new Promise<void>(done => setTimeout(done, 20));
function button(text: string) { const b = [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === text); check(b, 'Sin botón: ' + text); return b; }
async function open() { for (let i=0;i<100&&!document.querySelector('.catalog-directory');i++) await wait(); button('Abrir atlas de modelos 3D').click(); await wait(); }

Object.assign(window, { async verifyAtlas() {
  flushSync(() => root.render(<ModelsPage summary={summary}/>)); await open();
  const body = () => document.querySelector('.ma-sheet');
  check(document.querySelector('.ma-status')?.textContent?.includes('Leyendo') && !document.querySelector('.ma-orbit'), 'Carga no equivale a medidas ausentes');
  ready?.(); await wait();
  check(document.querySelectorAll('.ma-star').length === 1 && document.querySelectorAll('.ma-hollow').length === 17, 'Puntos de la primera página');
  check(body()?.textContent?.includes('4 tokens/s') && body()?.querySelector(`time[datetime="${date}"]`) && body()?.querySelector(`time[datetime="${fetchedAt}"]`),'Medida y fechas de ambas fuentes');
  const svg = document.querySelector<SVGSVGElement>('.ma-map > svg'); check(svg,'Sin mapa');
  const x = () => document.querySelector('.ma-star')?.getAttribute('cx'); const initial = x();
  const y = () => document.querySelector('.ma-star')?.getAttribute('cy'); const initialY = y();
  svg.dispatchEvent(new KeyboardEvent('keydown',{ key: 'ArrowUp', bubbles:true })); await wait(); check(y() !== initialY,'La inclinación no movió el punto');
  svg.dispatchEvent(new KeyboardEvent('keydown',{ key: 'ArrowRight', bubbles:true })); await wait(); check(x() !== initial,'El giro no movió el punto');
  button('Centrar').click(); await wait(); check(x() === initial && y() === initialY,'No restauró la orientación');
  button('B-0').click(); await wait(); check(body()?.querySelector('h4')?.textContent === 'B-0' && body()?.textContent?.includes('Sin dato'),'Selección hueca');
  button('Siguiente').click(); await wait(); check(document.querySelectorAll('.ma-hollow').length === 3,'Paginación');
  button('Ir a un punto sólido').click(); await wait(); check(document.querySelectorAll('.ma-star').length === 1 && body()?.querySelector('h4')?.textContent === 'A','Salto a la página con medidas');
  const origin = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'http:second')); check(origin,'Sin selector de origen');
  origin.value='http:second'; origin.dispatchEvent(new Event('change',{ bubbles:true })); await wait(); await open();
  check(document.querySelectorAll('.ma-star').length === 0 && body()?.textContent?.includes('65.536 tokens'),'La velocidad cruzó de origen o perdió el contexto');
  check(reads === 1,'El atlas repitió la lectura de trabajos');
  document.documentElement.dataset.theme='light'; const container = document.getElementById('root'); check(container, 'Sin contenedor'); container.style.width='325px'; await wait();
  const view = document.querySelector<HTMLElement>('.model-atlas'); const layout = document.querySelector<HTMLElement>('.ma-layout'); check(view && layout,'Sin panel');
  check(view.scrollWidth <= view.clientWidth + 1 && getComputedStyle(layout).gridTemplateColumns.split(' ').length === 1,'Desbordamiento o columnas en estrecho');
  fail = true; flushSync(() => root.render(<ModelsPage key="fallo" summary={summary}/>)); await open();
  check(document.querySelector('.ma-status[role=alert]')?.textContent?.includes('Historial de prueba inaccesible'),'El fallo se confundió con falta de datos');
  flushSync(() => root.unmount()); return 'Atlas: puntos sólidos y huecos, teclado, centrado, selección, fechas, origen, paginación, error y ancho estrecho verificados.';
} });