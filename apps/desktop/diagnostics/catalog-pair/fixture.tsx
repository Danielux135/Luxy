// recorre la selección real de las fichas y los dos diálogos con un gateway en memoria.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  buildCatalogSnapshot,
  evaluateModelEvaluationCompletion,
  storedAgentConfigSchema,
  studioJobCreateRequestSchema,
  type StudioJob,
  type StudioJobCreateRequest,
} from '@luxy/shared';
import { ModelsPage } from '../../src/renderer/pages/Config.js';
import { ModelCatalogContext } from '../../src/renderer/provider-catalog.js';
import { useDetectedCatalog } from '../../src/renderer/useCatalog.js';
import { workspaceJob } from '../../src/renderer/workspace-job.fixture.js';
import '../../src/renderer/styles.css';

const machine = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'local',
  online: true,
  enabled: true,
  projects: ['norte', 'sur'],
  providers: ['first', 'second'],
};
const accounts = machine.providers.map((id) => ({
  id,
  displayName: id,
  enabled: true,
  model: 'A',
  apiKeyEnv: 'connection:' + id,
  baseUrl: 'https://example.invalid/v1',
}));
const config = storedAgentConfigSchema.parse({
  machineName: machine.name,
  machineId: machine.id,
  gatewayUrl: 'https://example.invalid',
  providers: { http: accounts },
});
const summary = {
  configured: true,
  configPath: '',
  config,
  secrets: {
    encryptionAvailable: true,
    configured: Object.fromEntries(accounts.map((account) => [account.apiKeyEnv, true])),
  },
};
const names = ['A', 'B', 'C'];
function Workspace() {
  const catalog = useDetectedCatalog(summary);
  return <ModelCatalogContext.Provider value={{ catalog, summary, agent: null }}>
    <ModelsPage summary={summary} />
  </ModelCatalogContext.Provider>;
}
const snapshots = new Map(
  accounts.map((account) => [
    account.id,
    {
      ...buildCatalogSnapshot({
        connectionId: account.id,
        fetchedAt: '2026-11-18T08:15:00Z',
        pricingPayload: null,
        modelsPayload: { data: names.map((id) => ({ id })) },
      }),
      source: 'http' as const,
    },
  ]),
);
const requests: StudioJobCreateRequest[] = [];
const jobs: StudioJob[] = [];
let failSecond = false;
let failOptions = false;
let firstResponse: Promise<void> | null = null;
let releaseRead: (() => void) | undefined;
const optionsReady = new Promise<void>((resolve) => {
  releaseRead = resolve;
});

Object.assign(window, {
  luxy: {
    readCatalog: async ({ connectionId }: { connectionId: string }) => connectionId === 'second'
      ? { ok: false, error: 'Otro catálogo está dañado', hint: null }
      : { ok: true, value: { snapshot: snapshots.get(connectionId) } },
    listStudioJobs: async () => ({ ok: true, value: { jobs: [...jobs] } }),
    getStudioOptions: async () => {
      await optionsReady;
      return failOptions
        ? { ok: false, error: 'Equipo inaccesible', hint: null }
        : { ok: true, value: { machines: [machine] } };
    },
    createStudioJob: async (input: unknown) => {
      const request = studioJobCreateRequestSchema.parse(input);
      requests.push(request);
      const trial = request.evaluation;
      if (!trial || !request.model) throw Error('Solicitud sin ensayo o modelo');
      if (failSecond && trial.comparisonIndex === 1)
        return { ok: false, error: 'Rechazo simulado del segundo modelo', hint: null };
      const metadata = {
        studioMode: 'evaluation',
        evaluationId: trial.evaluationId,
        evaluationVersion: trial.evaluationVersion,
        evaluationPromptVersion: trial.promptVersion,
        evaluationFixtureId: trial.fixtureId,
        evaluationValidationMode: trial.validationMode,
        evaluationScoring: trial.scoring,
        evaluationConfirmed: trial.confirmed,
        evaluationComparisonGroupId: trial.comparisonGroupId,
        evaluationComparisonIndex: trial.comparisonIndex,
      };
      const job = workspaceJob({
        id: crypto.randomUUID(),
        shortId: 'LUX-' + requests.length,
        provider: request.provider,
        model: request.model,
        targetMachineId: request.targetMachineId,
        projectAlias: request.projectAlias,
        prompt: request.prompt,
        resultSummary: 'LISTO',
        metadata: {
          ...metadata,
          evaluationResult: evaluateModelEvaluationCompletion({
            metadata,
            output: 'LISTO',
            responseOutcome: 'completed',
            model: request.model,
            durationMs: 200,
            usage: { inputTokens: 10, outputTokens: 2 },
          }),
        },
      });
      jobs.push(job);
      if (trial.comparisonIndex === 0) await firstResponse;
      return { ok: true, value: { job } };
    },
  },
});

function check(value: unknown, label: string): asserts value {
  if (!value) throw Error(label);
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
async function until(predicate: () => boolean, label: string) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await tick();
  }
  throw Error(label);
}
function button(label: string, scope: ParentNode = confirmation() ?? dialog() ?? document) {
  const found = [...scope.querySelectorAll('button')].find(
    (item) => item.textContent?.trim().startsWith(label) && item.getClientRects().length,
  );
  check(found, 'Falta el botón ' + label);
  return found;
}
async function click(label: string) {
  const control = button(label);
  check(!control.disabled, 'Está bloqueado: ' + label + ' · ' + dialog()?.querySelector('.lab-verification')?.textContent);
  control.focus();
  control.click();
  await tick();
}
const dialog = () => document.querySelector<HTMLDialogElement>('.catalog-pair-dialog[open]');
const confirmation = () => document.querySelector<HTMLDialogElement>('.lab-confirmation[open]');
const consent = () => {
  const field = dialog()?.querySelector<HTMLInputElement>('.lab-verification input[type=checkbox]');
  check(field, 'Falta la confirmación de consumo');
  return field;
};
async function confirmRun() {
  consent().click();
  await tick();
  await click('Ejecutar comparación controlada');
  const modal = confirmation();
  check(modal, 'Falta la confirmación final');
  button('Ejecutar', modal).click();
  await tick();
}

Object.assign(window, {
  async verifyCatalogPair() {
    const host = document.getElementById('root');
    check(host, 'Sin contenedor');
    const root = createRoot(host);
    flushSync(() => root.render(<Workspace/>));
    await until(() => !!document.querySelector('.catalog-row'), 'No se abrió el directorio');
    await click('Comparar con otro modelo');
    const row = [...document.querySelectorAll<HTMLButtonElement>('.catalog-row')].find(
      (item) => item.querySelector('strong')?.textContent === 'B',
    );
    check(row, 'Sin modelo B');
    row.click();
    await tick();
    const opener = button('Probar estos dos modelos');
    await click('Probar estos dos modelos');
    await click('Resultados guardados');
    check(
      dialog()?.textContent?.includes('Leyendo comparaciones'),
      'La carga parece un historial vacío',
    );
    releaseRead?.();
    await tick();
    await click('Diseñar ensayo');
    await click('Ver equipo y proyecto');
    check(
      !dialog()?.querySelector('.lab-mode, .model-picker'),
      'La ficha permite sustituir la pareja',
    );
    await click('Revisar ensayo');
    check(button('Ejecutar comparación controlada').disabled, 'Falta la primera barrera');
    consent().click();
    await tick();
    await click('Ejecutar comparación controlada');
    check(
      confirmation()?.textContent?.includes('Modelo A: A · Modelo B: B'),
      'El diálogo no identifica el par',
    );
    confirmation()?.dispatchEvent(new Event('cancel', { cancelable: true }));
    await tick();
    check(
      !confirmation() && dialog() && requests.length === 0,
      'Cancelar cerró la ficha o consumió',
    );
    await click('Anterior');
    const project = dialog()?.querySelector<HTMLSelectElement>(
      '.lab-models select:not([disabled])',
    );
    check(project, 'Sin proyectos');
    project.value = 'sur';
    project.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
    await click('Revisar ensayo');
    check(!consent().checked, 'Se heredó el consentimiento de otro proyecto');
    await confirmRun();
    await until(() => !!dialog()?.querySelector('.lab-pair'), 'Faltan resultados del par creado');
    const [a, b] = requests;
    check(a && b && requests.length === 2, 'El envío no creó exactamente dos trabajos');
    check(
      a.model === 'A' &&
        b.model === 'B' &&
        a.provider === 'first' &&
        b.provider === 'first' &&
        a.projectAlias === 'sur' &&
        b.projectAlias === 'sur' &&
        a.targetMachineId === machine.id &&
        b.targetMachineId === machine.id &&
        a.prompt === b.prompt &&
        a.evaluation?.comparisonIndex === 0 &&
        b.evaluation?.comparisonIndex === 1 &&
        a.evaluation.comparisonGroupId === b.evaluation.comparisonGroupId,
      'Cambió la identidad de la comparación',
    );
    await click('Respuestas');
    check(
      [...document.querySelectorAll('.lab-output pre')].map((p) => p.textContent).join('/') ===
        'LISTO/LISTO',
      'Faltan las dos respuestas guardadas',
    );
    await click('Volver a las fichas');
    check(document.activeElement === opener, 'No volvió el foco a la comparación');
    await click('Probar estos dos modelos');
    await click('Resultados guardados');
    check(
      dialog()?.querySelectorAll('.lab-specimen').length === 2 && requests.length === 2,
      'Reabrir perdió el historial o lanzó otra prueba',
    );
    await click('Preparar comparación');
    await click('Ver equipo y proyecto');
    await click('Revisar ensayo');
    failSecond = true;
    await confirmRun();
    check(
      dialog()?.textContent?.includes('Rechazo simulado del segundo modelo') &&
        dialog()?.querySelectorAll('.lab-specimen').length === 1,
      'No se explicó el rechazo parcial junto al miembro guardado',
    );
    failOptions = true;
    await click('Volver a las fichas');
    await click('Probar estos dos modelos');
    await click('Resultados guardados');
    check(
      dialog()?.querySelectorAll('.lab-session select option').length === 2,
      'Se perdió la pareja del grupo parcial al cerrar el panel',
    );
    failOptions = false;
    failSecond = false;
    await click('Actualizar');
    await click('Preparar comparación');
    await click('Ver equipo y proyecto');
    await click('Revisar ensayo');
    let releaseFirst: (() => void) | undefined;
    firstResponse = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const before = requests.length;
    await confirmRun();
    check(requests.length === before + 1, 'El segundo miembro adelantó al primero');
    await click('Volver a las fichas');
    releaseFirst?.();
    await tick();
    check(
      requests.length === before + 1,
      'El segundo envío continuó después de cerrar la comparación',
    );
    flushSync(() => root.unmount());
    return 'Fichas, carga, par y origen fijos, cambio de proyecto, dos confirmaciones, cancelación, resultados, reapertura, foco y rechazo parcial verificados.';
  },
});
