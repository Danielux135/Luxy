// Catalogo y ejecucion controlada del Laboratorio. Nunca hace red ni ejecuta
// modelos hasta que exista una confirmacion explicita.
import {
  EXECUTABLE_MODEL_EVALUATIONS,
  MODEL_EVALUATIONS,
  buildModelEvaluationPrompt,
  getModelEvaluationFixture,
  modelDeclaresEvaluationCapabilities,
  type ModelDefinition,
  type ModelEvaluationDefinition,
  type StudioJob,
  type StudioJobCreateRequest,
  type StudioMachine,
} from '@luxy/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { createControlledEvaluationPair } from '../evaluation-comparison.js';
import { assessModelEvaluationRecommendation } from '../evaluation-recommendation.js';
import {
  MIN_EVALUATION_EVIDENCE_SAMPLES,
  aggregateModelEvaluationEvidence,
  collectActiveModelEvaluations,
  collectModelEvaluationComparisons,
  collectModelEvaluationHistory,
  collectUnscoredTerminalEvaluations,
  type ActiveModelEvaluationEntry,
  type ModelEvaluationComparison,
  type ModelEvaluationHistoryEntry,
  type UnscoredTerminalEvaluationEntry,
} from '../evaluation-history.js';
import {
  evaluationComparisonBlockReason,
  evaluationExecutionBlockReason,
  evaluationProvider,
} from '../evaluation-run-policy.js';
import { executionChoices, providerForModel } from '../../shared/model-selection.js';
import { Empty, Field, Notice, Panel, Readout, Tag } from '../ui/primitives.js';
import { StudioDialog } from '../ui/StudioDialog.js';
import { EvaluationPairReader } from './EvaluationPairReader.js';
import { RESULT_LABELS, durationLabel, responseTime, resultTone, when } from './evaluation-format.js';
import './laboratory.css';
import './operations.css';
import { DESIGN_STEPS, resultStation, type DesignStep, type ResultStation } from './lab-design.js';
import { ModelPicker } from '../ui/ModelPicker.js';
import { isLongModelList } from '../model-picker.js';
import type { ConfigSummary } from '../useConfig.js';
import { useExecutionCatalog, useModelCatalog, useStudioMachines } from '../provider-catalog.js';
import { CatalogOriginRefresh } from '../ui/CatalogRefresh.js';
import { isLocalMachine } from '../../shared/studio-machines.js';
import { preferredMachineForProject } from '../project-context.js';

/**
 * lo que se lee en el desplegable de modelo.
 *
 * Lleva QUIEN lo ejecutaria porque el nombre ya no basta: las cuatro conexiones
 * de Daniel a AI Horde sirven los mismos veintisiete nombres y el `displayName`
 * de un modelo servido ES su `apiModel`, asi que las opciones eran identicas.
 * Y no es cosmetico: cada conexion lleva su clave, su tope de tokens y su
 * limite de llamadas, o sea que ahi se decide quien paga la prueba.
 */
function evaluationOptionLabel(model: ModelDefinition, providers: readonly string[]): string {
  const quien = providerForModel(model, providers) ?? 'sin proveedor';
  const nombre =
    model.displayName === model.apiModel
      ? model.apiModel
      : `${model.displayName} · ${model.apiModel}`;
  return `${nombre} · ${quien}`;
}

const CATEGORY_LABELS: Record<ModelEvaluationDefinition['category'], string> = {
  speed: 'Rapidez',
  coding: 'Codigo',
  frontend: 'Frontend',
  spanish: 'Español',
  instructions: 'Instrucciones',
  json: 'JSON',
  long_context: 'Contexto largo',
  tool_calling: 'Tool calling',
};

const VALIDATION_LABELS: Record<ModelEvaluationDefinition['validationMode'], string> = {
  automatic: 'validador local',
  manual: 'revision manual',
  sandbox: 'runner aislado pendiente',
  trace: 'traza pendiente',
};

function ResultHistory({
  entries,
}: {
  entries: readonly ModelEvaluationHistoryEntry[];
}): JSX.Element {
  const [openedJobId, setOpenedJobId] = useState<string | null>(null);
  return (
    <ul className="list evaluation-history">
      {entries.slice(0, 12).map((entry) => {
        const definition = MODEL_EVALUATIONS.find((item) => item.id === entry.result.evaluationId);
        const passedChecks = entry.result.checks.filter((check) => check.passed).length;
        return (
          <li key={entry.jobId} className="evaluation-history__entry">
            <div className="evaluation-history__header">
              <strong className="evaluation-history__title">
                {definition?.title ?? entry.result.evaluationId}
              </strong>
              <span className="row">
                <Tag tone={resultTone(entry.result.status)}>
                  {RESULT_LABELS[entry.result.status]}
                </Tag>
                <Tag>{entry.result.model}</Tag>
              </span>
            </div>
            <div className="evaluation-history__metrics list__meta">
              <span>
                {entry.shortId} · {when(entry.validatedAt ?? entry.createdAt)}
              </span>
              <span>
                {durationLabel(entry.result)}: {responseTime(entry.result.durationMs)}
              </span>
              <span>{entry.result.outputChars.toLocaleString()} caracteres</span>
              <span>
                {entry.result.inputTokens === null || entry.result.outputTokens === null
                  ? 'Tokens no disponibles'
                  : `${entry.result.inputTokens} entrada / ${entry.result.outputTokens} salida`}
              </span>
              {entry.result.checks.length > 0 && (
                <span>
                  Checks: {passedChecks}/{entry.result.checks.length}
                </span>
              )}
            </div>
            {entry.result.reason !== null && (
              <div className="evaluation-history__reason list__meta">{entry.result.reason}</div>
            )}
            <details className="evaluation-history__evidence" open={openedJobId === entry.jobId}>
              <summary onClick={(event) => {
                event.preventDefault();
                setOpenedJobId((current) => current === entry.jobId ? null : entry.jobId);
              }}>Ver evidencia reproducible</summary>
              {openedJobId === entry.jobId && <>
              <div className="list__meta">
                {entry.provider} · {entry.projectAlias} · máquina{' '}
                {entry.targetMachineId ?? 'no registrada'} · {entry.result.validationMode} ·{' '}
                {entry.result.scoring}
              </div>
              <p className="silk">Prompt guardado</p>
              <pre className="mono prewrap">{entry.prompt}</pre>
              <p className="silk">Respuesta guardada</p>
              <pre className="mono prewrap">{entry.response ?? 'Sin respuesta persistida'}</pre>
              </>}
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function UnscoredTerminalHistory({
  entries,
}: {
  entries: readonly UnscoredTerminalEvaluationEntry[];
}): JSX.Element {
  return (
    <ul className="list evaluation-history">
      {entries.slice(0, 12).map((entry) => (
        <li key={entry.jobId} className="evaluation-history__entry">
          <div className="evaluation-history__header">
            <strong className="evaluation-history__title">
              {MODEL_EVALUATIONS.find((item) => item.id === entry.evaluationId)?.title ??
                entry.evaluationId}
            </strong>
            <span className="row">
              <Tag tone="warn">Sin resultado validado</Tag>
              <Tag>{entry.model}</Tag>
            </span>
          </div>
          <div className="evaluation-history__metrics list__meta">
            <span>{entry.shortId}</span>
            <span>{entry.status}</span>
            <span>{when(entry.createdAt)}</span>
          </div>
          <div className="evaluation-history__reason list__meta">{entry.reason}</div>
        </li>
      ))}
    </ul>
  );
}

function EvaluationCard({ evaluation }: { evaluation: ModelEvaluationDefinition }): JSX.Element {
  const fixture =
    evaluation.fixtureId === null ? null : getModelEvaluationFixture(evaluation.fixtureId);

  return (
    <Panel
      title={evaluation.title}
      actions={
        <>
          <Tag>{CATEGORY_LABELS[evaluation.category]}</Tag>
          <Tag tone={evaluation.executionEnabled ? 'ok' : 'warn'}>
            v{evaluation.version} ·{' '}
            {evaluation.executionEnabled ? 'individual disponible' : 'pendiente'}
          </Tag>
        </>
      }
    >
      <p>{evaluation.summary}</p>
      <p className="list__meta mono">{evaluation.id}</p>
      <p className="silk">Prompt versionado</p>
      <p className="mono prewrap">{evaluation.prompt}</p>
      <p className="silk">Criterios</p>
      <ul className="list">
        {evaluation.successCriteria.map((criterion) => (
          <li key={criterion}>
            <div className="list__main">{criterion}</div>
          </li>
        ))}
      </ul>
      {fixture !== null && (
        <p className="list__meta mono">
          {fixture.id} · {fixture.kind} · {fixture.content.length.toLocaleString()} caracteres
        </p>
      )}
      <div className="row">
        {evaluation.requiredCapabilities.map((capability) => (
          <Tag key={capability}>{capability}</Tag>
        ))}
        {fixture !== null && <Tag tone="busy">fixture disponible</Tag>}
        <Tag tone={evaluation.validationMode === 'automatic' ? 'ok' : 'warn'}>
          {VALIDATION_LABELS[evaluation.validationMode]}
        </Tag>
      </div>
    </Panel>
  );
}

export function LaboratoryPage({ summary }: { summary: ConfigSummary }): JSX.Element {
  const [workspace, setWorkspace] = useState<'prepare' | 'results' | 'catalog'>('prepare');
  const [step, setStep] = useState<DesignStep>('trial');
  const [seenModels, setSeenModels] = useState(false);
  const [lastStation, setLastStation] = useState<ResultStation | null>(null);
  const [pointerMove, setPointerMove] = useState(false);
  const designPane = useRef<HTMLDivElement>(null);
  function advance(next: DesignStep, pointer: boolean): void {
    if (next === 'models') setSeenModels(true);
    setPointerMove(pointer);
    setStep(next);
    requestAnimationFrame(() => designPane.current?.focus({ preventScroll: true }));
  }
  const cancelFocus = useRef<HTMLButtonElement>(null);
  const [evaluationId, setEvaluationId] = useState(EXECUTABLE_MODEL_EVALUATIONS[0]!.id);
  const [modelId, setModelId] = useState('');
  const [secondModelId, setSecondModelId] = useState('');
  const [executionMode, setExecutionMode] = useState<'individual' | 'comparison'>('individual');
  const [confirmed, setConfirmed] = useState(false);
  const [history, setHistory] = useState<ModelEvaluationHistoryEntry[]>([]);
  const [unscoredTerminal, setUnscoredTerminal] = useState<UnscoredTerminalEvaluationEntry[]>([]);
  const [comparisons, setComparisons] = useState<ModelEvaluationComparison[]>([]);
  const [studioJobs, setStudioJobs] = useState<StudioJob[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const station = resultStation(lastStation, comparisons.length, history.length + unscoredTerminal.length);
  const [announced, setMachines] = useState<StudioMachine[]>([]);
  const machines = useStudioMachines(announced);
  const [machineId, setMachineId] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [activeEvaluation, setActiveEvaluation] = useState(false);
  const [activeEntries, setActiveEntries] = useState<ActiveModelEvaluationEntry[]>([]);
  const [cancellingJobId, setCancellingJobId] = useState<string | null>(null);
  const [cancelRequestedJobIds, setCancelRequestedJobIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdShortId, setCreatedShortId] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<
    { kind: 'execute' } | { kind: 'cancel'; entry: ActiveModelEvaluationEntry } | null
  >(null);
  const evaluation =
    EXECUTABLE_MODEL_EVALUATIONS.find((item) => item.id === evaluationId) ??
    EXECUTABLE_MODEL_EVALUATIONS[0]!;
  const { catalog: { loading: catalogLoading } } = useModelCatalog();
  const preview = buildModelEvaluationPrompt(evaluation.id)!;
  // la maquina se resuelve ANTES de la lista, y no es orden estetico: quien
  // ejecuta cada ficha depende de lo que ESA maquina tenga en marcha, y el
  // filtro de abajo lo necesita
  const machine = machines.find((item) => item.id === machineId) ?? null;
  // una opcion por EJECUCION y no por nombre. Esto deduplicaba por `apiModel`
  // quedandose con la primera ficha, con un comentario que decia «aqui el
  // origen da igual, porque la prueba se ejecuta por FAMILIA»: con la regla
  // nueva el origen ES el ejecutor, asi que eso elegia en silencio cual de las
  // cuatro conexiones de Daniel a AI Horde pagaba la prueba, y bloqueaba el
  // modelo entero si la que caia primera estaba sin clave
  //
  // Memoizado porque el selector ordena y agrupa esta lista (F38). La clave y
  // no el array: con una prueba en marcha las maquinas se releen cada 5 s y
  // llega un array nuevo con lo mismo
  const machineProviders = machine?.providers ?? [];
  const machineProvidersKey = machineProviders.join(',');
  const models = useExecutionCatalog(machineProviders, isLocalMachine(machine, summary.config));
  const compatibleModels = useMemo(
    () =>
      executionChoices(
        models.filter((model) => modelDeclaresEvaluationCapabilities(model, evaluation)),
        machineProviders,
      ),
    [models, evaluation, machineProvidersKey],
  );
  // lo que se lee en cada opcion, y tambien lo que se busca: quien ejecuta es lo
  // unico que distingue cuatro opciones con el mismo nombre
  const modelOptionLabel = useCallback(
    (model: ModelDefinition): string => evaluationOptionLabel(model, machineProviders),
    [machineProvidersKey],
  );
  const selectedModel =
    compatibleModels.find((model) => model.id === modelId) ?? compatibleModels[0] ?? null;
  const selectedSecondModel =
    compatibleModels.find(
      (model) => model.id === secondModelId && model.id !== selectedModel?.id,
    ) ??
    // un segundo modelo con el mismo `apiModel` lo rechaza la comparacion, y
    // ahora el desplegable puede tener el mismo nombre por dos conexiones: se
    // busca uno que de verdad sirva como segundo
    compatibleModels.find(
      (model) => model.id !== selectedModel?.id && model.apiModel !== selectedModel?.apiModel,
    ) ??
    null;
  const secondChoices = useMemo(
    () => compatibleModels.filter((model) => model.id !== selectedModel?.id),
    [compatibleModels, selectedModel?.id],
  );
  // quien lo ejecuta depende de la maquina elegida: sin ella no hay respuesta
  const provider = evaluationProvider(selectedModel, machine?.providers ?? []);
  const evidence = aggregateModelEvaluationEvidence(history);
  const recommendation = assessModelEvaluationRecommendation({
    evaluation,
    entries: history,
    jobs: studioJobs,
    // el mismo nombre servido por dos conexiones es una opcion cada uno, pero
    // aqui se compara contra el modelo de un trabajo: repetido no añade nada
    allowedModels: [...new Set(compatibleModels.map((model) => model.apiModel))],
    projectAlias,
  });

  useEffect(() => {
    setConfirmed(false);
  }, [evaluation.id, executionMode, selectedModel?.id, selectedSecondModel?.id]);

  useEffect(() => {
    if (machines.length === 0) {
      setMachineId('');
      return;
    }
    if (!machines.some((item) => item.id === machineId && item.enabled && item.online)) {
      setMachineId(preferredMachineForProject(machines, '', null, summary.config)?.id ?? '');
    }
  }, [machineId, machines, summary.config]);

  useEffect(() => {
    const projects = machine?.projects ?? [];
    if (!projects.includes(projectAlias)) setProjectAlias(projects[0] ?? '');
  }, [machine, projectAlias]);

  const loadHistory = useCallback(async (): Promise<void> => {
    setHistoryLoading(true);
    const [historyResult, optionsResult] = await Promise.all([
      window.luxy.listStudioJobs({ limit: 100 }),
      window.luxy.getStudioOptions(),
    ]);
    if (historyResult.ok && optionsResult.ok) {
      const jobs = historyResult.value.jobs;
      setHistory(collectModelEvaluationHistory(jobs));
      setUnscoredTerminal(collectUnscoredTerminalEvaluations(jobs));
      setComparisons(collectModelEvaluationComparisons(jobs));
      setStudioJobs(jobs);
      setMachines(optionsResult.value.machines);
      const active = collectActiveModelEvaluations(jobs);
      setActiveEntries(active);
      setActiveEvaluation(active.length > 0);
      setHistoryError(null);
    } else if (!historyResult.ok) {
      setHistoryError(historyResult.error);
    } else if (!optionsResult.ok) {
      setHistoryError(optionsResult.error);
    }
    setHistoryLoading(false);
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (activeEntries.length === 0) return;
    const timer = window.setInterval(() => void loadHistory(), 5_000);
    return () => window.clearInterval(timer);
  }, [activeEntries.length, loadHistory]);

  const executionPolicy = {
    evaluation,
    model: selectedModel,
    machine,
    projectAlias,
    activeEvaluation,
    confirmed,
    busy: creating,
  };
  const blockReason =
    executionMode === 'comparison'
      ? evaluationComparisonBlockReason({
          ...executionPolicy,
          secondModel: selectedSecondModel,
        })
      : evaluationExecutionBlockReason(executionPolicy);

  const execute = async (): Promise<void> => {
    const secondProvider = evaluationProvider(selectedSecondModel, machine?.providers ?? []);
    if (
      blockReason !== null ||
      selectedModel === null ||
      machine === null ||
      provider === null ||
      (executionMode === 'comparison' && (selectedSecondModel === null || secondProvider === null))
    ) {
      return;
    }
    const comparison = executionMode === 'comparison' && selectedSecondModel !== null;
    setCreating(true);
    setCreateError(null);
    setCreatedShortId(null);
    const buildRequest = (
      model: typeof selectedModel,
      requestProvider: typeof provider,
      comparisonGroupId?: string,
      comparisonIndex?: 0 | 1,
    ): StudioJobCreateRequest => ({
      targetMachineId: machine.id,
      provider: requestProvider,
      model: model.apiModel,
      projectAlias,
      prompt: preview.text,
      priority: 0,
      mode: 'evaluation',
      evaluation: {
        evaluationId: evaluation.id,
        evaluationVersion: evaluation.version,
        promptVersion: 1,
        fixtureId: evaluation.fixtureId,
        validationMode: evaluation.validationMode,
        scoring: evaluation.scoring,
        confirmed: true,
        ...(comparisonGroupId === undefined ? {} : { comparisonGroupId, comparisonIndex }),
      },
    });

    if (comparison && secondProvider !== null) {
      const comparisonGroupId = crypto.randomUUID();
      const result = await createControlledEvaluationPair(
        (request) => window.luxy.createStudioJob(request),
        buildRequest(selectedModel, provider, comparisonGroupId, 0),
        buildRequest(selectedSecondModel, secondProvider, comparisonGroupId, 1),
      );
      setCreatedShortId(result.shortIds.length === 0 ? null : result.shortIds.join(' + '));
      setCreateError(result.error);
      if (result.shortIds.length > 0) await loadHistory();
      if (result.status === 'complete') setConfirmed(false);
    } else {
      const result = await window.luxy.createStudioJob(buildRequest(selectedModel, provider));
      if (result.ok) {
        setCreatedShortId(result.value.job.shortId);
        setConfirmed(false);
        await loadHistory();
      } else {
        setCreateError(result.error);
      }
    }
    setCreating(false);
  };

  const cancelEvaluation = async (entry: ActiveModelEvaluationEntry): Promise<void> => {
    setCancellingJobId(entry.jobId);
    setCreateError(null);
    const result = await window.luxy.cancelStudioJob(entry.jobId);
    if (!result.ok) setCreateError(result.error);
    else setCancelRequestedJobIds((current) => [...new Set([...current, entry.jobId])]);
    await loadHistory();
    setCancellingJobId(null);
  };

  return (
    <div className="lab-workspace">
      <header className="op-heading"><h1 className="page__title">Laboratorio</h1></header>
      <nav className="lab-ports" aria-label="Áreas de Laboratorio">
        <button type="button" aria-pressed={workspace === 'prepare'} onClick={() => setWorkspace('prepare')}>
          <strong>Diseñar ensayo</strong><span>{EXECUTABLE_MODEL_EVALUATIONS.length} pruebas ejecutables</span>
        </button>
        <button type="button" aria-pressed={workspace === 'results'} onClick={() => setWorkspace('results')}>
          <strong>Resultados guardados</strong><span>{historyLoading ? 'Leyendo historial…' : historyError ? 'Historial sin actualizar' :
            `${comparisons.length} pares · ${history.length + unscoredTerminal.length} ejecuciones`}</span>
        </button>
        <button type="button" aria-pressed={workspace === 'catalog'} onClick={() => setWorkspace('catalog')}>
          <strong>Catálogo de pruebas</strong><span>{MODEL_EVALUATIONS.length} definiciones</span>
        </button>
      </nav>
      {workspace === 'results' && <nav className="lab-subnav" aria-label="Colecciones de resultados">
        <button type="button" className="btn" aria-pressed={station === 'pairs'} onClick={() => setLastStation('pairs')}>Comparaciones</button>
        <button type="button" className="btn" aria-pressed={station === 'history'} onClick={() => setLastStation('history')}>Historial</button>
      </nav>}
      {workspace === 'results' && station === 'pairs' && (
        <Panel title="Comparar resultados" actions={
          <>
          <button type="button" className="btn btn--primary" onClick={() => {
            setExecutionMode('comparison');
            setConfirmed(false);
            setWorkspace('prepare');
            advance('trial', false);
          }}>Preparar comparación</button>
          <button type="button" className="btn" disabled={historyLoading}
            onClick={() => void loadHistory()}>Actualizar</button>
          </>
        }>
          {historyError !== null ? <Notice tone="fault">{historyError}</Notice>
            : historyLoading && comparisons.length === 0 ? <Notice tone="idle">Leyendo comparaciones…</Notice>
            : <EvaluationPairReader groups={comparisons} history={history} />}
        </Panel>
      )}
      <section className="lab-designer" hidden={workspace !== 'prepare'} aria-label="Diseño del ensayo" data-pointer-move={pointerMove}>
        <nav className="lab-steps" aria-label="Pasos del ensayo" data-step={step}>
          {DESIGN_STEPS.map((item,index) => <button type="button" key={item.id}
            aria-current={step === item.id ? 'step' : undefined} onClick={(e) => advance(item.id,e.detail > 0)}>
            <span>{index + 1}</span>{item.title}</button>)}
          <i aria-hidden="true"/>
        </nav>
        <div ref={designPane} tabIndex={-1} className="lab-drawing" aria-label={DESIGN_STEPS.find((item) => item.id === step)?.title}>
          <div className="lab-protocol" hidden={step !== 'trial'}>
            <div className="lab-protocol-list" role="group" aria-label="Prueba reproducible">
              {EXECUTABLE_MODEL_EVALUATIONS.map((item) => <button type="button" key={item.id} aria-pressed={evaluation.id === item.id}
                onClick={() => setEvaluationId(item.id)}><strong>{item.title}</strong><span>v{item.version}</span></button>)}
            </div>
            <article className="lab-protocol-sheet">
              <span className="lab-category">{CATEGORY_LABELS[evaluation.category]} · v{evaluation.version}</span>
              <h2>{evaluation.title}</h2><p>{evaluation.summary}</p>
              <details><summary>Criterios de la prueba</summary><ul>{evaluation.successCriteria.map((item) => <li key={item}>{item}</li>)}</ul></details>
              <fieldset className="lab-mode"><legend>Modo de ejecución</legend>
                <label><input type="radio" name="lab-mode" checked={executionMode === 'individual'}
                  onChange={() => setExecutionMode('individual')}/> Un modelo</label>
                <label><input type="radio" name="lab-mode" checked={executionMode === 'comparison'}
                  onChange={() => setExecutionMode('comparison')}/> Comparar dos modelos</label>
              </fieldset>
            </article>
          </div>
          <div hidden={step !== 'models'} className="lab-models">
            {seenModels && <><h2>Equipo y modelos</h2><div className="form-grid">
          <Field label="Maquina">
            <select value={machineId} onChange={(event) => setMachineId(event.target.value)}>
              {machines.length === 0 ? (
                <option value="">Sin maquinas disponibles</option>
              ) : (
                machines.map((item) => (
                  <option key={item.id} value={item.id} disabled={!item.enabled || !item.online}>
                    {item.name} · {item.online ? 'conectada' : 'desconectada'}
                  </option>
                ))
              )}
            </select>
          </Field>
          <Field label="Proyecto" hint="Solo identifica el contexto local; la evaluacion no edita.">
            <select value={projectAlias} onChange={(event) => setProjectAlias(event.target.value)}>
              {(machine?.projects ?? []).map((project) => (
                <option key={project} value={project}>
                  {project}
                </option>
              ))}
            </select>
          </Field>
          <CatalogOriginRefresh />
          {machine && !isLocalMachine(machine, summary.config) && (
            <p className="field__hint">Las capacidades proceden del catálogo de este equipo. La disponibilidad del proveedor corresponde a la máquina elegida.</p>
          )}
          <Field
            label={executionMode === 'comparison' ? 'Modelo A compatible' : 'Modelo compatible'}
            hint="Filtrado por capacidades declaradas; todavia no demuestra que funcionen."
          >
            {compatibleModels.length === 0 ? (
              <select value="" disabled>
                <option value="">{catalogLoading ? 'Leyendo los modelos guardados…' : 'Sin modelos declarados compatibles'}</option>
              </select>
            ) : (
              // la lista la recortan las capacidades de la prueba, no el
              // catalogo guardado: mandar a actualizarlo seria una pista falsa.
              // La `key` vacia la busqueda al cambiar de prueba
              <ModelPicker
                key={machineId + ':' + evaluation.id}
                models={compatibleModels}
                value={selectedModel?.id ?? ''}
                valueField="id"
                onChange={setModelId}
                optionLabel={modelOptionLabel}
                emptyOption={null}
                scope="compatible con esta prueba"
                catalogHint={false}
                label={executionMode === 'comparison' ? 'Modelo A compatible' : 'Modelo compatible'}
              />
            )}
          </Field>
          {executionMode === 'comparison' && (
            <Field
              label="Modelo B compatible"
              hint="Debe ser un modelo exacto distinto y estar disponible en la misma maquina."
            >
              <ModelPicker
                key={machineId + ':' + evaluation.id}
                models={secondChoices}
                value={selectedSecondModel?.id ?? ''}
                valueField="id"
                onChange={setSecondModelId}
                optionLabel={modelOptionLabel}
                emptyOption={null}
                // su lista es la de A sin el elegido: buscar el nombre de A no
                // lo encuentra aqui, y «ningun compatible» seria falso
                scope="compatible con esta prueba, aparte del modelo A,"
                // por la misma razon tiene uno menos: con 40 compatibles A
                // salia con buscador y B, con 39, sin el
                long={isLongModelList(compatibleModels.length)}
                catalogHint={false}
                label="Modelo B compatible"
                disabled={compatibleModels.length < 2}
              />
            </Field>
          )}
            </div></>}
          </div>
          <div hidden={step !== 'review'} className="lab-verification">
            <h2>Revisar el ensayo</h2>
            <p><strong>{evaluation.title}</strong> · {machine?.name ?? 'Sin máquina'} · {projectAlias || 'Sin proyecto'}</p>
            <Notice tone="warn">Cada ejecución puede consumir tokens de los modelos elegidos.</Notice>
        <Readout
          items={[
            {
              label: executionMode === 'comparison' ? 'Modelo A' : 'Modelo',
              value: selectedModel?.apiModel ?? 'ninguno compatible',
            },
            ...(executionMode === 'comparison'
              ? [
                  {
                    label: 'Modelo B',
                    value: selectedSecondModel?.apiModel ?? 'ninguno compatible',
                  },
                ]
              : []),
            { label: 'Prompt final', value: `${preview.text.length.toLocaleString()} caracteres` },
            { label: 'Fixture', value: preview.fixtureId ?? 'no necesaria' },
          ]}
        />
        <details>
          <summary>Ver prompt final completo</summary>
          <pre className="mono prewrap">{preview.text}</pre>
        </details>
        <Field
          label="Confirmacion de consumo"
          hint="Se reinicia al cambiar de prueba, modo o modelo y por si sola no envia nada."
        >
          <label className="row">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={selectedModel === null || !evaluation.executionEnabled}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            Confirmo que esta ejecucion puede consumir tokens del modelo o modelos seleccionados
          </label>
        </Field>
        {blockReason !== null && <Notice tone="idle">{blockReason}</Notice>}
        {createError !== null && <Notice tone="fault">{createError}</Notice>}
        {createdShortId !== null && (
          <Notice tone="busy">
            {createdShortId} creado. Puedes seguirlo en Trabajos y actualizar este historial al
            terminar. En una comparacion, ambos identificadores comparten prompt y grupo.
          </Notice>
        )}
        <button
          className="btn btn--primary"
          type="button"
          disabled={blockReason !== null}
          onClick={() => setPendingConfirmation({ kind: 'execute' })}
        >
          {creating
            ? 'Creando evaluacion…'
            : executionMode === 'comparison'
              ? 'Ejecutar comparacion controlada'
              : 'Ejecutar prueba individual'}
        </button>
          </div>
        </div>
        <div className="lab-step-actions">
          {step !== 'trial' && <button type="button" className="btn" onClick={(e) => advance(step === 'review' ? 'models' : 'trial', e.detail > 0)}>Anterior</button>}
          {step !== 'review' && <button type="button" className="btn btn--primary"
            onClick={(e) => advance(step === 'trial' ? 'models' : 'review', e.detail > 0)}>{step === 'trial' ? 'Elegir modelos' : 'Revisar ensayo'}</button>}
        </div>
      </section>

      {activeEntries.length > 0 && (
        <Panel title="Evaluacion activa" actions={<Tag tone="busy">actualizacion cada 5 s</Tag>}>
          <ul className="list">
            {activeEntries.map((entry) => (
              <li key={entry.jobId}>
                <div className="list__main">
                  <span>
                    {entry.shortId} ·{' '}
                    {MODEL_EVALUATIONS.find((item) => item.id === entry.evaluationId)?.title ??
                      entry.evaluationId}
                  </span>
                  <button
                    className="btn"
                    type="button"
                    disabled={
                      cancellingJobId !== null || cancelRequestedJobIds.includes(entry.jobId)
                    }
                    onClick={() => setPendingConfirmation({ kind: 'cancel', entry })}
                  >
                    {cancellingJobId === entry.jobId
                      ? 'Cancelando…'
                      : cancelRequestedJobIds.includes(entry.jobId)
                        ? 'Cancelacion solicitada'
                        : 'Cancelar'}
                  </button>
                </div>
                <div className="list__meta">
                  {entry.model} · {entry.status} · iniciada {when(entry.createdAt)}
                </div>
              </li>
            ))}
          </ul>
          <p className="list__meta">
            Se actualiza mientras haya evaluaciones activas. Tambien puedes pulsar Actualizar.
          </p>
        </Panel>
      )}

      {workspace === 'results' && station === 'history' && evidence.length > 0 && (
        <details className="op-evidence"><summary>Evidencia descriptiva por prueba y modelo</summary><Panel actions={<Tag>sin ranking</Tag>}>
          <p className="list__meta">
            Agrupada por prueba, version y modelo. Luxy necesita al menos{' '}
            {MIN_EVALUATION_EVIDENCE_SAMPLES} resultados puntuados para mostrar una tasa.
          </p>
          <ul className="list">
            {evidence.map((summary) => (
              <li key={`${summary.evaluationId}:${summary.evaluationVersion}:${summary.model}`}>
                <div className="list__main">
                  <span>
                    {MODEL_EVALUATIONS.find((item) => item.id === summary.evaluationId)?.title ??
                      summary.evaluationId}{' '}
                    · v{summary.evaluationVersion}
                  </span>
                  <Tag>{summary.model}</Tag>
                </div>
                <div className="list__meta">
                  {summary.passRate === null
                    ? `Muestra insuficiente: ${summary.scored}/${MIN_EVALUATION_EVIDENCE_SAMPLES} puntuados`
                    : `${Math.round(summary.passRate * 100)}% validado · ${summary.passed}/${summary.scored}`}
                  {` · ${summary.notScored} sin puntuar`}
                  {summary.medianDurationMs === null
                    ? ''
                    : ` · mediana de respuesta ${responseTime(summary.medianDurationMs)}`}
                  {summary.medianOutputTokens === null
                    ? ''
                    : ` · ${summary.medianOutputTokens.toLocaleString()} tokens salida`}
                </div>
              </li>
            ))}
          </ul>
          <Notice tone="idle">
            Estos datos describen ejecuciones locales; no recomiendan un modelo ni comparan pruebas
            distintas.
          </Notice>
        </Panel></details>
      )}

      {workspace === 'prepare' && step === 'models' && <details className="op-evidence"><summary>Recomendación local</summary><Panel
        title="Evidencia de modelos"
        actions={<Tag tone={recommendation.status === 'recommended' ? 'ok' : 'warn'}>prudente</Tag>}
      >
        {recommendation.recommendation !== null ? (
          <>
            <div className="list__main">
              <span>{recommendation.recommendation.model}</span>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const model = compatibleModels.find(
                    (item) => item.apiModel === recommendation.recommendation?.model,
                  );
                  if (model !== undefined) setModelId(model.id);
                }}
              >
                Seleccionar modelo
              </button>
            </div>
            <p className="list__meta">{recommendation.recommendation.reason}</p>
            <Notice tone="idle">
              Recomendación provisional para esta prueba y versión. Seleccionarla no ejecuta nada ni
              sustituye tu confirmación.
            </Notice>
          </>
        ) : recommendation.status === 'insufficient_samples' ? (
          <Notice tone="idle">
            Sin recomendación: hacen falta al menos dos modelos con tres resultados puntuados cada
            uno para esta misma prueba y versión.
          </Notice>
        ) : (
          <Notice tone="idle">
            Sin recomendación: la evidencia suficiente continúa empatada y Luxy no fuerza un
            ganador.
          </Notice>
        )}
      </Panel></details>}

      {workspace === 'results' && station === 'history' && <Panel
        title="Resultados guardados"
        actions={
          <button
            className="btn"
            type="button"
            disabled={historyLoading}
            onClick={() => void loadHistory()}
          >
            Actualizar
          </button>
        }
      >
        <p className="list__meta">
          Una lectura de los últimos 100 trabajos; no ejecuta modelos y no se actualiza por sondeo.
        </p>
        {historyLoading ? (
          <Notice tone="idle">Leyendo historial…</Notice>
        ) : historyError !== null ? (
          <Notice tone="fault">{historyError}</Notice>
        ) : history.length === 0 && unscoredTerminal.length === 0 ? (
          <Empty title="Todavía no hay evaluaciones guardadas">
            El Laboratorio sigue en preparacion. No hace falta ejecutar nada para validar esta
            pantalla.
          </Empty>
        ) : (
          <>
            {history.length > 0 && <ResultHistory entries={history} />}
            {unscoredTerminal.length > 0 && <UnscoredTerminalHistory entries={unscoredTerminal} />}
          </>
        )}
      </Panel>}

      {pendingConfirmation !== null && (
        <StudioDialog className="confirm-dialog lab-confirmation" labelledBy="evaluation-confirm-title"
          initialFocus={cancelFocus} onCancel={() => setPendingConfirmation(null)}>
            <div className="silk" id="evaluation-confirm-title">
              Confirmar accion
            </div>
            {pendingConfirmation.kind === 'execute' ? (
              <>
                <p>
                  ¿Ejecutar {executionMode === 'comparison' ? 'la comparacion' : 'la prueba'}{' '}
                  <strong>{evaluation.title}</strong>?
                </p>
                <div className="list__meta">
                  Modelo A: {selectedModel?.apiModel ?? 'ninguno'}
                  {executionMode === 'comparison'
                    ? ` · Modelo B: ${selectedSecondModel?.apiModel ?? 'ninguno'}`
                    : ''}
                  {' · '}Maquina: {machine?.name ?? 'ninguna'}
                </div>
                <Notice tone="warn">
                  Puede consumir tokens. Luxy no consulta ni conoce el precio.
                </Notice>
              </>
            ) : (
              <p>
                ¿Cancelar <strong>{pendingConfirmation.entry.shortId}</strong>? La salida quedara
                sin puntuar.
              </p>
            )}
            <div className="confirm-dialog__actions">
              <button className="btn" type="button" ref={cancelFocus} onClick={() => setPendingConfirmation(null)}>
                Volver
              </button>
              <button
                className="btn btn--primary"
                type="button"
                onClick={() => {
                  const pending = pendingConfirmation;
                  setPendingConfirmation(null);
                  if (pending.kind === 'execute') void execute();
                  else void cancelEvaluation(pending.entry);
                }}
              >
                {pendingConfirmation.kind === 'execute' ? 'Ejecutar' : 'Cancelar evaluacion'}
              </button>
            </div>
        </StudioDialog>
      )}

      {workspace === 'catalog' && MODEL_EVALUATIONS.map((evaluation) => (
        <EvaluationCard key={evaluation.id} evaluation={evaluation} />
      ))}
    </div>
  );
}
