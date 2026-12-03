// primer corte vertical de Luxy Studio: crear, seguir y cancelar trabajos.
import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { TERMINAL_JOB_STATUSES } from '@luxy/shared';
import type { JobStatus, ProviderId, StudioJob, StudioJobAction } from '@luxy/shared';
import { Empty, Field, Notice, Panel, Readout, Tag } from '../ui/primitives.js';
import { FormattedResponse } from '../formatted-response.js';
import { callMetricsOf } from '../studio-detail.js';
import { StudioDialog } from '../ui/StudioDialog.js';
import { JobReview } from './JobReview.js';
import { JobQueue } from './JobQueue.js';
import { ButterflyPerch, ButterflyTitle } from '../butterfly/ButterflyPerch.js';
import { useModelCatalog, useProviderCatalog } from '../provider-catalog.js';
import { ProviderSelect } from '../ui/ProviderSelect.js';
import { ProviderModelField } from '../ui/ProviderModelField.js';
import { isLocalMachine } from '../../shared/studio-machines.js';
import { preferredMachineForProject } from '../project-context.js';
import { canDecideStudioJob, parseStudioDecision } from '../studio-decision.js';
import {
  continueNotice,
  discardedWorktreePaths,
  runnerFromJob,
  workspaceFromJob,
  type PreparedWorkspace,
} from '../studio-workspace.js';
import { ProjectScopeBar } from '../ui/ProjectScopeBar.js';
import { useStudio } from '../useStudio.js';
import { Worksite } from '../worksite/Worksite.js';
import { worksiteExample } from '../worksite/worksite-example.js';
import { recordedEvents } from '../worksite/recorded-events.js';

const WORKSPACE_STORAGE_KEY = 'luxy:studio-workspace';

function readStoredWorkspace(): PreparedWorkspace | null {
  try {
    const value = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (value === null) return null;
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as PreparedWorkspace).machineId !== 'string' ||
      typeof (parsed as PreparedWorkspace).projectAlias !== 'string' ||
      typeof (parsed as PreparedWorkspace).path !== 'string' ||
      typeof (parsed as PreparedWorkspace).branch !== 'string'
    ) {
      return null;
    }
    return parsed as PreparedWorkspace;
  } catch {
    return null;
  }
}

const STATUS: Record<JobStatus, string> = {
  queued: 'En cola',
  waiting_for_machine: 'Esperando máquina',
  claimed: 'Preparando',
  running: 'Ejecutando',
  waiting_for_approval: 'Esperando aprobación',
  completed: 'Completado',
  failed: 'Fallido',
  cancelled: 'Cancelado',
  interrupted: 'Interrumpido',
};

function tone(status: JobStatus): 'ok' | 'fault' | 'busy' | 'warn' | undefined {
  if (status === 'completed') return 'ok';
  if (status === 'failed' || status === 'interrupted') return 'fault';
  if (status === 'cancelled') return 'warn';
  if (status === 'running' || status === 'claimed') return 'busy';
  return undefined;
}

function isTerminal(job: StudioJob): boolean {
  return (TERMINAL_JOB_STATUSES as readonly string[]).includes(job.status);
}

export function StudioPage({
  initialJobId = null,
  initialCompose = false,
  projectScope = null,
  projectLabel = projectScope ?? '',
  onClearProjectScope = () => {},
  localMachineId = null,
}: {
  initialJobId?: string | null;
  initialCompose?: boolean;
  projectScope?: string | null;
  projectLabel?: string;
  onClearProjectScope?: () => void;
  /** la maquina de este equipo: solo en ella se puede continuar un worktree */
  localMachineId?: string | null;
}): JSX.Element {
  const { summary } = useModelCatalog();
  const studio = useStudio(projectScope, initialJobId);
  const [composing, setComposing] = useState(initialCompose);
  const [inspecting, setInspecting] = useState(initialJobId !== null);
  const [sampleOpen, setSampleOpen] = useState(false);
  const worksitePanel = useRef<HTMLDivElement>(null);
  const [includeSessions, setIncludeSessions] = useState(false);
  const requestedDetail = useRef(initialJobId);
  const detailPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (requestedDetail.current && studio.detail?.job.id === requestedDetail.current) {
      requestedDetail.current = null;
      (worksitePanel.current ?? detailPanel.current)?.focus();
    }
  }, [studio.detail?.job.id]);
  const [machineId, setMachineId] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [provider, setProvider] = useState<ProviderId | ''>('');
  const [model, setModel] = useState('');
  const [prompt, setPrompt] = useState('');
  const [worktreeError, setWorktreeError] = useState<string | null>(null);
  const [workspaceLabel, setWorkspaceLabel] = useState('trabajo continuo');
  const [workspace, setWorkspace] = useState<PreparedWorkspace | null>(readStoredWorkspace);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  // el texto se compone al pintar (`continueNotice`), con el proveedor y el
  // modelo que haya en ese momento; aqui solo queda si hay que decirlo y el
  // proveedor del trabajo de origen si ya no estaba en la maquina
  const [workspaceNotice, setWorkspaceNotice] = useState<{
    missingProvider: string | null;
  } | null>(null);
  // va atado al trabajo: al elegir otro en el historial no debe seguir viendose
  const [continueError, setContinueError] = useState<{ jobId: string; message: string } | null>(
    null,
  );
  const formRef = useRef<HTMLDivElement>(null);
  const taskRef = useRef<HTMLTextAreaElement>(null);
  const cancelDecision = useRef<HTMLButtonElement>(null);
  const [pendingAction, setPendingAction] = useState<
    { kind: 'decide'; jobId: string; action: StudioJobAction } | { kind: 'retry'; jobId: string } | null
  >(null);

  const machine = studio.machines.find((item) => item.id === machineId) ?? null;
  const projects = useMemo(() => machine?.projects ?? [], [machine]);
  const providers = useMemo(() => machine?.providers ?? [], [machine]);

  const catalog = useProviderCatalog(provider, providers);

  useEffect(() => {
    const preferred = preferredMachineForProject(studio.machines, machineId, projectScope, summary.config);
    const next = preferred?.id ?? '';
    if (next !== machineId) {
      setMachineId(next);
      setModel('');
    }
  }, [machineId, projectScope, studio.machines, summary.config]);

  useEffect(() => {
    if (projectScope !== null && projects.includes(projectScope)) {
      if (projectAlias !== projectScope) setProjectAlias(projectScope);
      return;
    }
    if (!projects.includes(projectAlias)) setProjectAlias(projects[0] ?? '');
  }, [projectAlias, projectScope, projects]);

  useEffect(() => {
    if (
      workspace !== null &&
      (workspace.projectAlias !== projectAlias || workspace.machineId !== machineId)
    ) {
      setWorkspace(null);
    }
  }, [machineId, projectAlias, workspace]);

  useEffect(() => {
    if (workspace === null) window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    else window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    // el aviso habla de ESTE espacio: si se deja de usar, ya no es verdad
    if (workspace === null) setWorkspaceNotice(null);
  }, [workspace]);

  useEffect(() => {
    if (provider === '' || !providers.includes(provider)) {
      setProvider(providers[0] ?? '');
      setModel('');
    }
  }, [provider, providers]);

  const canCreate =
    machine !== null &&
    machine.enabled &&
    machine.projects.includes(projectAlias) &&
    provider !== '' && providers.includes(provider) &&
    prompt.trim().length > 0 &&
    !studio.busy;

  const metadata = studio.detail?.job.metadata ?? {};
  const reviewJobId = studio.detail?.job.id;
  const decision = parseStudioDecision(metadata);
  const callMetrics = studio.detail === null ? null : callMetricsOf(studio.detail.job);
  const worktreePath =
    typeof metadata['worktreePath'] === 'string' ? metadata['worktreePath'] : null;
  const workspaceInUse =
    workspace !== null && worktreePath !== null && workspace.path === worktreePath;
  const canDecide = studio.detail !== null && canDecideStudioJob(studio.detail.job);
  const publicTask = studio.detail && decision?.state !== 'discarded' &&
    !['conversation','evaluation'].includes(String(metadata['studioMode']));
  const showingWorksite = !composing && (sampleOpen || (inspecting && publicTask));
  const film = useMemo(() => sampleOpen ? worksiteExample : showingWorksite && studio.detail ?
    studio.detail.worksite ?? recordedEvents(studio.detail) : null, [sampleOpen, showingWorksite, studio.detail]);
  const filmNotice = studio.detail?.worksiteNotice ?? (studio.detail?.worksite ? undefined :
    'Vista a partir de los eventos guardados. El resumen final identifica archivos. Los parches por instante se conservan en el equipo que ejecuta los trabajos nuevos.');

  // descartar borra la carpeta: si era el espacio elegido, la proxima tarea iria
  // a una ruta que ya no existe y el boton seguiria diciendo «En uso». El
  // detalle entra aparte porque suele ir por delante de la lista
  const discardedPaths = useMemo(
    () =>
      discardedWorktreePaths(
        studio.detail === null ? studio.jobs : [...studio.jobs, studio.detail.job],
      ),
    [studio.detail, studio.jobs],
  );
  useEffect(() => {
    if (workspace !== null && discardedPaths.has(workspace.path)) setWorkspace(null);
  }, [discardedPaths, workspace]);

  const orderedJobs = useMemo(
    () => studio.jobs.filter((job) => includeSessions || job.id === initialJobId ||
      !['conversation', 'evaluation'].includes(String(job.metadata['studioMode'])))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [studio.jobs, includeSessions, initialJobId],
  );

  const submit = async (): Promise<void> => {
    if (!canCreate || provider === '' || machine === null) return;
    const created = await studio.create({
      targetMachineId: machine.id,
      provider,
      model: model.trim().length === 0 ? null : model.trim(),
      projectAlias,
      prompt: prompt.trim(),
      priority: 0,
      ...(workspace === null ? {} : { workspacePath: workspace.path }),
    });
    if (created) {
      setPrompt('');
      setWorkspaceNotice(null);
      setComposing(false);
      setInspecting(true);
    }
  };

  const decide = async (action: StudioJobAction): Promise<void> => {
    const job = studio.detail?.job;
    if (job === undefined || !canDecideStudioJob(job)) return;
    await studio.decide(job.id, action);
  };

  const retry = async (): Promise<void> => {
    const job = studio.detail?.job;
    if (
      job === undefined ||
      typeof job.targetMachineId !== 'string' ||
      !['failed', 'interrupted', 'cancelled'].includes(job.status) ||
      studio.busy
    ) {
      return;
    }
    const worktreePath = job.metadata['worktreePath'];
    const canResumeExistingWorktree =
      typeof worktreePath === 'string' && worktreePath.trim().length > 0;
    const target = studio.machines.find((item) => item.id === job.targetMachineId);
    if (target === undefined || !target.providers.includes(job.provider)) {
      setContinueError({ jobId: job.id, message: 'El proveedor de este trabajo ya no está disponible en el equipo elegido.' });
      return;
    }
    await studio.create({
      targetMachineId: job.targetMachineId,
      provider: job.provider,
      model: job.model,
      projectAlias: job.projectAlias,
      prompt: job.prompt,
      priority: 0,
      ...(canResumeExistingWorktree ? { resumeJobId: job.id } : {}),
    });
  };

  const openWorktree = async (): Promise<void> => {
    if (worktreePath === null) return;
    const result = await window.luxy.openWorktreeFolder(worktreePath);
    setWorktreeError(result.ok ? null : result.error);
  };

  const prepareWorkspace = async (): Promise<void> => {
    if (projectAlias.length === 0 || workspaceLabel.trim().length === 0 || workspaceBusy) return;
    setWorkspaceBusy(true);
    setWorkspaceError(null);
    setWorkspaceNotice(null);
    const result = await window.luxy.prepareWorkspace(projectAlias, workspaceLabel.trim());
    if (result.ok) setWorkspace({ ...result.value, machineId });
    else setWorkspaceError(result.error);
    setWorkspaceBusy(false);
  };

  const useJobWorkspace = (): void => {
    const job = studio.detail?.job;
    if (job === undefined) return;
    const choice = workspaceFromJob(job, {
      machines: studio.machines,
      localMachineId,
      discardedPaths,
    });
    if (!choice.ok) {
      setContinueError({ jobId: job.id, message: choice.reason });
      return;
    }
    setContinueError(null);
    setMachineId(choice.workspace.machineId);
    setProjectAlias(choice.workspace.projectAlias);
    setWorkspace(choice.workspace);
    setWorkspaceError(null);
    // y con quien la empezo, no con lo que tuviera el formulario: el 22/10 la
    // tarea siguiente a una de minimax la hizo Claude Code sin que se notara
    const target = studio.machines.find((item) => item.id === choice.workspace.machineId);
    const runner = runnerFromJob(job, target?.providers ?? []);
    if (runner !== null) {
      setProvider(runner.provider);
      setModel(runner.model);
    }
    setWorkspaceNotice({ missingProvider: runner === null ? job.provider : null });
    // el boton esta al final del detalle y el formulario arriba del todo: sin
    // llevar alli la vista, el clic cambiaba algo que no se veia y parecia roto
    setComposing(true);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ block: 'start' });
      taskRef.current?.focus({ preventScroll: true });
    });
  };

  return (
    <>
      <div className="op-heading">
        <ButterflyTitle scene={sampleOpen ? 'worksite' : composing ? 'compose' : inspecting ? requestedDetail.current ?? studio.detail?.job.id ?? 'inspect' : 'queue'}>Trabajos</ButterflyTitle>
        <button type="button" className="btn" aria-expanded={sampleOpen} onClick={() => {
          setSampleOpen(!sampleOpen); setComposing(false);
          if (!sampleOpen) requestAnimationFrame(() => worksitePanel.current?.focus());
        }}>{sampleOpen ? 'Cerrar ejemplo' : 'Probar la obra en directo'}</button>
        <button type="button" className={composing ? 'btn' : 'btn btn--primary'} aria-expanded={composing}
          onClick={() => { setSampleOpen(false); setComposing(!composing); }}>{composing ? 'Volver a la cola' : 'Nueva tarea'}</button>
      </div>
      {projectScope !== null && (
        <ProjectScopeBar label={projectLabel} onClear={onClearProjectScope} />
      )}
      {studio.error !== null && <Notice tone="fault">{studio.error}</Notice>}
      {studio.loading && <Notice tone="warn">Cargando el estado del gateway…</Notice>}
      {studio.scopeFallback && (
        <Notice tone="warn">
          El Gateway conectado aún no filtra por proyecto. Luxy ha ocultado localmente los trabajos
          ajenos, pero el historial puede ser incompleto hasta publicar la versión nueva.
        </Notice>
      )}

      {composing && <Panel title="Preparar una tarea">
        {studio.machines.length === 0 ? (
          <Empty title="Sin maquinas disponibles">
            Arranca y registra al menos una maquina para crear trabajos desde Studio.
          </Empty>
        ) : (
          <div className="studio-form" ref={formRef}>
            <Field label="Maquina">
              <select value={machineId} onChange={(event) => { setMachineId(event.target.value); setModel(''); }}>
                {studio.machines.map((item) => (
                  <option key={item.id} value={item.id} disabled={!item.enabled}>
                    {item.name} · {item.online ? 'conectada' : 'desconectada'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Proyecto">
              <select
                value={projectAlias}
                disabled={projectScope !== null}
                onChange={(event) => setProjectAlias(event.target.value)}
              >
                {projects.map((project) => (
                  <option key={project} value={project}>
                    {project}
                  </option>
                ))}
              </select>
            </Field>
            <div className="studio-form__prompt">
              <Field
                label="Espacio de trabajo"
                hint="Prepáralo antes del prompt, añade contexto y reutilízalo en todas las llamadas que quieras."
              >
                {workspace === null ? (
                  <div className="workspace-prepare">
                    <input
                      type="text"
                      value={workspaceLabel}
                      maxLength={120}
                      onChange={(event) => setWorkspaceLabel(event.target.value)}
                      placeholder="nombre del espacio"
                    />
                    <button
                      className="btn"
                      type="button"
                      disabled={workspaceBusy || projectAlias.length === 0}
                      onClick={() => void prepareWorkspace()}
                    >
                      {workspaceBusy ? 'Preparando…' : 'Preparar carpeta'}
                    </button>
                  </div>
                ) : (
                  <div className="workspace-active">
                    <div>
                      <div className="list__name">Reutilizando {workspace.branch}</div>
                      <div className="list__meta mono scroller">{workspace.path}</div>
                    </div>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => void window.luxy.openWorkspaceFolder(workspace.path)}
                    >
                      Abrir carpeta
                    </button>
                    <button className="btn" type="button" onClick={() => setWorkspace(null)}>
                      Dejar de usar
                    </button>
                  </div>
                )}
              </Field>
              {workspaceError !== null && <Notice tone="fault">{workspaceError}</Notice>}
              {workspace !== null && workspaceNotice !== null && (
                <Notice tone={workspaceNotice.missingProvider === null ? 'ok' : 'warn'}>
                  {continueNotice(
                    workspace.branch,
                    provider,
                    model,
                    workspaceNotice.missingProvider,
                  )}
                </Notice>
              )}
            </div>
            <ProviderSelect providers={providers} value={provider} onChange={(next) => {
              setProvider(next);
              setModel('');
            }} />
            <ProviderModelField key={machineId + ':' + provider} catalog={catalog} value={model}
              onChange={setModel} local={isLocalMachine(machine, summary.config)} allowCustom />
            <div className="studio-form__prompt">
              <Field label="Tarea">
                <textarea
                  ref={taskRef}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  rows={5}
                  maxLength={8000}
                  placeholder="Describe exactamente lo que quieres que Luxy haga…"
                />
              </Field>
            </div>
            <div className="studio-form__actions">
              <button
                className="btn btn--primary"
                disabled={!canCreate}
                onClick={() => void submit()}
              >
                Crear y ejecutar
              </button>
              {machine !== null && !machine.online && (
                <span className="list__meta">Quedara en cola hasta que la maquina se conecte.</span>
              )}
            </div>
          </div>
        )}
      </Panel>}
      <div hidden={composing} className="job-queue-wrap">
      {showingWorksite && film && <div ref={worksitePanel} tabIndex={-1} aria-label={sampleOpen ? 'Ejemplo de la obra' : 'Obra de ' + studio.detail?.job.shortId}>
        <Worksite key={sampleOpen ? 'sample' : reviewJobId} recording={film} sample={sampleOpen} reviewId={reviewJobId}
          jobLabel={sampleOpen ? 'Prueba de imprenta' : [studio.detail?.job.shortId, studio.detail?.job.projectAlias].filter(Boolean).join(' · ')}
          live={!sampleOpen && !!studio.detail && !isTerminal(studio.detail.job)}
          busy={studio.busy} canDecide={!sampleOpen && canDecide}
          {...(!sampleOpen && filmNotice ? { notice: filmNotice } : {})}
          decide={action => { if (!sampleOpen && canDecide && reviewJobId && !studio.busy) setPendingAction({kind:'decide', jobId:reviewJobId, action}); }}/>
      </div>}
      <JobQueue jobs={orderedJobs} selected={studio.detail?.job.id ?? null} inspect={inspecting} loading={studio.loading}
        failed={studio.error !== null} includeSessions={includeSessions} changeSessions={setIncludeSessions}
        back={() => { setInspecting(false); setSampleOpen(false); }}
        select={(job) => {
          setSampleOpen(false); setInspecting(true); setPendingAction(null); requestedDetail.current = job.id;
          if (studio.detail?.job.id === job.id) requestAnimationFrame(() => (worksitePanel.current ?? detailPanel.current)?.focus());
          else void studio.select(job.id);
        }}
        badge={(job) => <Tag tone={tone(job.status)}>{STATUS[job.status]}</Tag>}>
        <div ref={detailPanel} tabIndex={-1} className="desk-job-detail">
        <Panel title={studio.detail === null ? 'Detalle del trabajo' : studio.detail.job.shortId}>
          {studio.detail === null ? (
            <p className="op-empty" role="status">{studio.error ? 'El detalle no está disponible.' : 'Leyendo el trabajo…'}</p>
          ) : (
            <>
              <JobReview key={studio.detail.job.id} detail={studio.detail} />
              <details className="desk-technical"><summary>Ficha técnica del trabajo</summary>
              <Readout
                items={[
                  {
                    label: 'Estado',
                    value: STATUS[studio.detail.job.status],
                    tone: tone(studio.detail.job.status),
                  },
                  { label: 'Origen', value: studio.detail.job.origin },
                  { label: 'Proyecto', value: studio.detail.job.projectAlias },
                  { label: 'Proveedor', value: studio.detail.job.provider },
                  { label: 'Modelo', value: studio.detail.job.model ?? 'predeterminado' },
                  {
                    label: 'Rama',
                    value: typeof metadata['branch'] === 'string' ? metadata['branch'] : 'sin rama',
                  },
                  {
                    label: 'Llamadas al modelo',
                    value: callMetrics === null ? 'No registradas' : String(callMetrics.modelCalls),
                    tone: callMetrics === null ? 'idle' : undefined,
                  },
                  {
                    label: 'Herramientas ejecutadas',
                    value: callMetrics === null ? 'No registradas' : String(callMetrics.toolCalls),
                    tone: callMetrics === null ? 'idle' : undefined,
                  },
                ]}
              />
              </details>
              <div className="studio-detail__block">
                <div className="list__meta">Tarea</div>
                <p>{studio.detail.job.prompt}</p>
              </div>
              {studio.detail.job.resultSummary !== null && (
                <div className="studio-detail__block">
                  <div className="list__meta">Resultado</div>
                  <FormattedResponse text={studio.detail.job.resultSummary} />
                </div>
              )}
              {studio.detail.job.errorMessage !== null && (
                <Notice tone="fault">{studio.detail.job.errorMessage}</Notice>
              )}
              {worktreePath !== null && (
                <div className="studio-detail__block">
                  <div className="list__meta">Carpeta de trabajo</div>
                  <p className="mono prewrap">{worktreePath}</p>
                  <button className="btn" onClick={() => void openWorktree()}>
                    Abrir en el Explorador
                  </button>
                  {worktreeError !== null && <Notice tone="fault">{worktreeError}</Notice>}
                </div>
              )}
              {['failed', 'interrupted', 'cancelled'].includes(studio.detail.job.status) && (
                <div className="studio-decision__actions">
                  <button
                    className="btn btn--primary"
                    disabled={studio.busy}
                    onClick={() => reviewJobId && setPendingAction({ kind: 'retry', jobId: reviewJobId })}
                  >
                    Reintentar trabajo
                  </button>
                </div>
              )}
              {typeof studio.detail.job.metadata['worktreePath'] === 'string' &&
                typeof studio.detail.job.metadata['branch'] === 'string' && (
                  <div className="studio-decision__actions">
                    <button
                      className="btn"
                      type="button"
                      // mientras «Preparar carpeta» trabaja, su resultado pisaria esta
                      // eleccion y el aviso hablaria de otra rama
                      disabled={workspaceBusy}
                      onClick={useJobWorkspace}
                    >
                      {workspaceInUse
                        ? 'En uso para la próxima tarea'
                        : 'Continuar en este worktree'}
                    </button>
                    {/* aqui habia un «Abrir carpeta» que abria la misma carpeta
                        que «Abrir en el Explorador», justo encima, y sin avisar
                        si fallaba (22/10) */}
                  </div>
                )}
              {continueError !== null && continueError.jobId === studio.detail.job.id && (
                <Notice tone="fault">{continueError.message}</Notice>
              )}
              {decision !== null && (
                <Notice
                  tone={
                    decision.state === 'applied'
                      ? 'ok'
                      : decision.state === 'failed'
                        ? 'fault'
                        : 'warn'
                  }
                >
                  {decision.state === 'pending' &&
                    'Decision enviada. La maquina la ejecutara en unos segundos.'}
                  {decision.state === 'applied' &&
                    `Cambios aplicados en la rama aislada. ${decision.message ?? 'No se hizo push.'}`}
                  {decision.state === 'discarded' &&
                    (decision.message ?? 'El worktree y sus cambios se descartaron.')}
                  {decision.state === 'failed' &&
                    `No se pudo completar la accion: ${decision.message ?? 'error desconocido'}`}
                </Notice>
              )}
              {canDecide && (
                <div className="studio-decision">
                  <ButterflyPerch place="approval" job={studio.detail.job.id}/>
                  <div>
                    <div className="list__name">Decidir cambios</div>
                    <p className="list__meta">
                      Aplicar crea un commit en la rama aislada. Ninguna accion hace push.
                    </p>
                  </div>
                  <div className="studio-decision__actions">
                    <button
                      className="btn btn--primary"
                      disabled={studio.busy}
                      onClick={() => reviewJobId && setPendingAction({ kind: 'decide', jobId: reviewJobId, action: 'commit' })}
                    >
                      Aplicar cambios
                    </button>
                    <button
                      className="btn btn--danger"
                      disabled={studio.busy}
                      onClick={() => reviewJobId && setPendingAction({ kind: 'decide', jobId: reviewJobId, action: 'discard' })}
                    >
                      Mover archivos a la papelera
                    </button>
                  </div>
                </div>
              )}
              {!isTerminal(studio.detail.job) &&
                studio.detail.job.status !== 'waiting_for_approval' && (
                  <button
                    className="btn btn--danger"
                    disabled={studio.busy}
                    onClick={() => void studio.cancel(studio.detail!.job.id)}
                  >
                    Cancelar trabajo
                  </button>
                )}
            </>
          )}
        </Panel>
        </div>
      </JobQueue>
      </div>

      {pendingAction !== null && studio.detail !== null && pendingAction.jobId === reviewJobId && (
          <StudioDialog className="studio-review-dialog" labelledBy="studio-confirm-title"
            initialFocus={cancelDecision} onCancel={() => setPendingAction(null)}>
            <div className="silk" id="studio-confirm-title">
              Confirmar acción
            </div>
            {pendingAction.kind === 'decide' ? (
              <p>
                {pendingAction.action === 'commit' ? (
                  <>
                    ¿Aplicar los cambios de <strong>{studio.detail.job.shortId}</strong>? Luxy
                    creara un commit en la rama aislada{' '}
                    {String(studio.detail.job.metadata['branch'])}. No hara push ni tocara
                    produccion.
                  </>
                ) : (
                  <>
                    ¿Mover los archivos de <strong>{studio.detail.job.shortId}</strong> a la papelera?
                    Los archivos, los cambios preparados y las grabaciones de obra de esta carpeta irán a tu papelera privada durante siete días.
                    Al recuperarlos, encontrarás los diarios en la carpeta de artefactos, dentro de «Grabaciones de obra».
                  </>
                )}
              </p>
            ) : (
              <>
                <p>
                  ¿Reintentar <strong>{studio.detail.job.shortId}</strong>?
                </p>
                <div className="list__meta">
                  Proveedor: {studio.detail.job.provider} · Modelo:{' '}
                  {studio.detail.job.model ?? 'predeterminado'}
                </div>
                <p className="list__meta">
                  {typeof studio.detail.job.metadata['worktreePath'] === 'string' &&
                  String(studio.detail.job.metadata['worktreePath']).trim().length > 0
                    ? 'Se creará un nuevo intento, pero continuará en el mismo worktree y conservará los archivos ya creados.'
                    : 'Este intento se canceló antes de empezar y no tiene worktree. Se creará uno nuevo desde el proyecto base.'}
                </p>
              </>
            )}
            <div className="confirm-dialog__actions">
              <button ref={cancelDecision} className="btn" type="button" onClick={() => setPendingAction(null)}>
                Volver
              </button>
              <button
                className="btn btn--primary"
                type="button"
                disabled={studio.busy || (pendingAction.kind === 'decide' && !canDecide)}
                onClick={() => {
                  const pending = pendingAction;
                  setPendingAction(null);
                  if (pending.jobId !== studio.detail?.job.id || studio.busy) return;
                  if (pending.kind === 'decide') void decide(pending.action);
                  else void retry();
                }}
              >
                {pendingAction.kind === 'decide'
                  ? pendingAction.action === 'commit'
                    ? 'Aplicar'
                    : 'Descartar'
                  : 'Reintentar'}
              </button>
            </div>
          </StudioDialog>
      )}
    </>
  );
}
