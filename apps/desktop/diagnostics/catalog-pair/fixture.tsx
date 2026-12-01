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
import { LaboratoryPage } from '../../src/renderer/pages/Laboratory.js';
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
const remote = { ...machine, id: '22222222-2222-4222-8222-222222222222', name: 'remoto' };
let machines = [machine, remote];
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
function Workspace({ laboratory = false }: { laboratory?: boolean }) {
  const catalog = useDetectedCatalog(summary);
  return (
    <ModelCatalogContext.Provider value={{ catalog, summary, agent: null }}>
      {laboratory ? <LaboratoryPage summary={summary} /> : <ModelsPage summary={summary} />}
    </ModelCatalogContext.Provider>
  );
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
let lostReplyIndex: 0 | 1 | null = null;
let activeIndividual = false;
const cancellations: string[] = [];
let firstResponse: Promise<void> | null = null;
let releaseRead: (() => void) | undefined;
const optionsReady = new Promise<void>((resolve) => {
  releaseRead = resolve;
});

Object.assign(window, {
  luxy: {
    readCatalog: async ({ connectionId }: { connectionId: string }) =>
      connectionId === 'second'
        ? { ok: false, error: 'Otro catálogo está dañado', hint: null }
        : { ok: true, value: { snapshot: snapshots.get(connectionId) } },
    listStudioJobs: async () => ({ ok: true, value: { jobs: [...jobs] } }),
    getStudioOptions: async () => {
      await optionsReady;
      return failOptions
        ? { ok: false, error: 'Equipo inaccesible', hint: null }
        : { ok: true, value: { machines } };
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
      if (activeIndividual && trial.comparisonIndex === undefined) {
        job.status = 'running';
        job.resultSummary = null;
        delete job.metadata['evaluationResult'];
      }
      jobs.push(job);
      if (trial.comparisonIndex === 0) await firstResponse;
      if (trial.comparisonIndex === lostReplyIndex) throw Error('Confirmación de entrega perdida');
      return { ok: true, value: { job } };
    },
    cancelStudioJob: async (id: string) => {
      const job = jobs.find((item) => item.id === id);
      if (!job) throw Error('Trabajo desconocido');
      cancellations.push(id);
      job.status = 'cancelled';
      return { ok: true, value: {} };
    },
  },
});

function check(value: unknown, label: string): asserts value {
  if (!value) throw Error(label);
}
function checkCount(items: readonly unknown[], expected: number, label: string): void {
  if (items.length !== expected)
    throw Error(`${label}: se esperaban ${expected}, se registraron ${items.length}`);
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
async function until(predicate: () => boolean, label: string, timeout = 2000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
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
  check(
    !control.disabled,
    'Está bloqueado: ' + label + ' · ' + dialog()?.querySelector('.lab-verification')?.textContent,
  );
  control.focus();
  control.click();
  await tick();
}
const dialog = () => document.querySelector<HTMLDialogElement>('.catalog-pair-dialog[open]');
const confirmation = () => document.querySelector<HTMLDialogElement>('.lab-confirmation[open]');
const consent = () => {
  const field = (dialog() ?? document).querySelector<HTMLInputElement>(
    '.lab-verification input[type=checkbox]',
  );
  check(field, 'Falta la confirmación de consumo');
  return field;
};
async function confirmRun(individual = false) {
  consent().click();
  await tick();
  await click(individual ? 'Ejecutar prueba individual' : 'Ejecutar comparación controlada');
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
    flushSync(() => root.render(<Workspace />));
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
    check(!confirmation() && dialog(), 'Cancelar cerró la ficha');
    checkCount(requests, 0, 'Cancelar envió trabajos');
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
    await click('Probar estos dos modelos');
    await click('Resultados guardados');
    releaseFirst?.();
    await tick();
    check(
      requests.length === before + 1,
      'El segundo envío continuó después de cerrar la comparación',
    );
    await click('Actualizar');
    const justCreated = 'LUX-' + (before + 1);
    check(
      dialog()?.querySelector('.lab-session select')?.textContent?.includes(justCreated),
      'Al reabrir durante el primer envío se perdió el parcial incluso después de actualizar',
    );

    await click('Preparar comparación');
    await click('Ver equipo y proyecto');
    await click('Revisar ensayo');
    lostReplyIndex = 0;
    await confirmRun();
    await click('Resultados guardados');
    check(
      requests.length === before + 2 &&
        dialog()
          ?.querySelector('.lab-session select')
          ?.textContent?.includes('LUX-' + (before + 2)),
      'Perder la respuesta de transporte ocultó el trabajo guardado o duplicó el envío',
    );
    await click('Preparar comparación');
    await click('Ver equipo y proyecto');
    await click('Revisar ensayo');
    lostReplyIndex = 1;
    await confirmRun();
    lostReplyIndex = null;
    check(
      dialog()?.querySelectorAll('.lab-specimen').length === 2 && requests.length === before + 4,
      'Al perder el acuse del segundo envío quedaron trabajos ocultos o duplicados',
    );
    machines = [remote];
    await click('Actualizar');
    await click('Preparar comparación');
    await click('Ver equipo y proyecto');
    check(
      dialog()?.querySelector<HTMLSelectElement>('.lab-models select')?.value === '',
      'La ficha muestra un equipo remoto cuando el equipo de su catálogo está ausente',
    );
    await click('Volver a las fichas');
    machines = [machine, remote];
    flushSync(() => root.render(<Workspace key="laboratory" laboratory />));
    await tick();
    await click('Catálogo de pruebas');
    await click('Diseñar ensayo');
    await click('Elegir modelos');
    const selects = () => document.querySelectorAll<HTMLSelectElement>('.lab-models select');
    const choose = async (position: number, value: string) => {
      const field = selects()[position];
      check(field, 'Falta selector de destino');
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      await tick();
    };
    await choose(0, remote.id);
    await choose(1, 'sur');
    await click('Resultados guardados');
    failOptions = true;
    await click('Actualizar');
    await click('Diseñar ensayo');
    await click('Revisar ensayo');
    check(
      button('Ejecutar prueba individual').disabled,
      'Se permite lanzar sin datos válidos de equipo',
    );
    failOptions = false;
    await click('Volver a consultar el equipo');
    await click('Anterior');
    check(
      selects()[0]?.value === remote.id && selects()[1]?.value === 'sur',
      'La consulta de equipos fallida cambió el equipo o el proyecto elegidos',
    );
    check(
      selects()[0]?.labels?.[0]?.textContent?.includes('Máquina') &&
        selects()[1]?.labels?.[0]?.textContent?.includes('Proyecto'),
      'Los selectores de destino carecen de rótulo asociado',
    );
    await click('Revisar ensayo');
    activeIndividual = true;
    await confirmRun(true);
    const single = jobs.at(-1);
    check(
      single?.targetMachineId === remote.id &&
        single.projectAlias === 'sur' &&
        single.status === 'running',
      'El ensayo individual cambió de destino',
    );
    await click('Cancelar');
    await click('Volver');
    checkCount(cancellations, 0, 'Volver envió una cancelación');
    await click('Cancelar');
    await click('Cancelar evaluacion');
    check(
      cancellations.length === 1 && cancellations[0] === single.id,
      'La cancelación no corresponde al ensayo individual',
    );
    await confirmRun(true);
    const finished = jobs.at(-1);
    check(finished?.status === 'running', 'Falta el segundo ensayo individual activo');
    await click('Cancelar');
    finished.status = 'completed';
    // el sondeo actualiza la lista mientras el diálogo de cancelación sigue abierto.
    await until(
      () => !document.querySelector('.lab-workspace .list button'),
      'El sondeo no retiró el trabajo terminado',
      7000,
    );
    await click('Cancelar evaluacion');
    check(
      cancellations.length === 1 &&
        document.querySelector('.notice[role="alert"]')?.textContent?.includes(finished.shortId),
      'Un trabajo terminado durante el diálogo se canceló de nuevo o quedó sin explicación',
    );
    await click('Resultados guardados');
    await click('Historial');
    check(
      document.querySelector('.lab-workspace')?.textContent?.includes(single.shortId),
      'Falta el ensayo individual en el historial',
    );
    await click('Comparaciones');
    await click('Preparar comparación');
    await click('Elegir modelos');
    await click('Revisar ensayo');
    const startPair = requests.length;
    await confirmRun();
    const [left, right] = requests.slice(startPair);
    check(
      left &&
        right &&
        left.model !== right.model &&
        left.evaluation?.comparisonIndex === 0 &&
        right.evaluation?.comparisonIndex === 1,
      'El Laboratorio independiente no creó su pareja libre',
    );
    await click('Resultados guardados');
    check(
      document.querySelectorAll('.lab-specimen').length === 2,
      'Falta el resultado de la comparación libre',
    );
    flushSync(() => root.unmount());
    return 'Modelos y Laboratorio: pareja fija y libre, ensayo individual, confirmaciones, destino, cancelación, pérdida de respuesta, reapertura y resultados verificados.';
  },
});
