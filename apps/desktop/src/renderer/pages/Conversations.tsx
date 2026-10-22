// Conversaciones: chat persistente y comparacion de dos modelos sobre trabajos reales.
import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { MAX_CONVERSATION_RECALL, describeArtifactSize } from '@luxy/shared';
import type {
  JobStatus,
  ModelDefinition,
  ProviderId,
  StudioJob,
  StudioMachine,
} from '@luxy/shared';
import { Empty, Field, Notice, Panel, Tag } from '../ui/primitives.js';
import { FormattedResponse } from '../formatted-response.js';
import type { ConfigSummary } from '../useConfig.js';
import {
  conversationArtifactOf,
  conversationDocumentOf,
  conversationFeedbackOf,
  conversationOutcomeView,
  composeConversationPrompt,
  conversationCardTiming,
  continuationMessageFor,
  type ConversationDocument,
  formatConversationCount,
  formatTurnCount,
  filterConversationLibrary,
  groupConversationTurns,
  isConversationRunning,
  latestConversationMemory,
  liveConversationPreview,
  recallCandidates,
  recommendConversationTarget,
  suggestRecall,
  RECALL_FORM_LABELS,
  type LocalJobStream,
  type RecallCandidate,
  type RecallPlanEntry,
} from '../conversation.js';
import { useConversations } from '../useConversations.js';
import { modelsForProvider } from '../../shared/model-selection.js';
import { orderedModelNames } from '../model-picker.js';
import { useDetectedCatalog } from '../useCatalog.js';
import { preferredMachineForProject } from '../project-context.js';
import { ProjectScopeBar } from '../ui/ProjectScopeBar.js';

const STATUS: Record<JobStatus, string> = {
  queued: 'En cola',
  waiting_for_machine: 'Esperando máquina',
  claimed: 'Preparando',
  running: 'Respondiendo',
  waiting_for_approval: 'Esperando aprobación',
  completed: 'Guardado',
  failed: 'Fallido',
  cancelled: 'Cancelado',
  interrupted: 'Interrumpido',
};

function statusTone(status: JobStatus): 'ok' | 'fault' | 'busy' | 'warn' | undefined {
  if (status === 'completed') return 'ok';
  if (status === 'failed' || status === 'interrupted') return 'fault';
  if (status === 'cancelled') return 'warn';
  if (status === 'running' || status === 'claimed') return 'busy';
  return undefined;
}

function formatDuration(milliseconds: number | null): string {
  if (milliseconds === null) return '—';
  if (milliseconds < 1000) return `${milliseconds} ms`;
  return `${(milliseconds / 1000).toFixed(milliseconds < 10_000 ? 1 : 0)} s`;
}

function modelSuggestions(
  provider: ProviderId | '',
  summary: ConfigSummary,
  detectedModels: readonly ModelDefinition[],
  /** los que la maquina elegida tiene en marcha; decide quien ejecuta cada uno */
  registered: readonly string[],
): string[] {
  if (provider === '') return [];
  if (provider === 'claude') return [summary.config?.providers.claude.model ?? 'opus'];
  if (provider === 'codex') {
    const configured = summary.config?.providers.codex.model;
    return configured === undefined ? [] : [configured];
  }

  // la MISMA regla que usa Privado, y por la misma razon: emparejar solo por
  // familia deja sin sugerencias a todo proveedor registrado con nombre propio
  // —`mistral`, `groq`, `ovh-nemo`, `horde-*`—, porque sus modelos no forman
  // ninguna de nuestras familias. El desplegable salia vacio sin decir por que.
  //
  // Ordenadas como el selector de Privado cuando son muchas (F38). Un datalist
  // no admite grupos y ya filtra al escribir: solo falta el orden
  return orderedModelNames(
    modelsForProvider(detectedModels, provider, registered).map((model) => model.apiModel),
  );
}

function useMachineSelection(
  machines: StudioMachine[],
  projectScope: string | null,
): {
  machineId: string;
  setMachineId: (value: string) => void;
  machine: StudioMachine | null;
  projectAlias: string;
  setProjectAlias: (value: string) => void;
} {
  const [machineId, setMachineId] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const machine = machines.find((item) => item.id === machineId) ?? null;

  useEffect(() => {
    const preferred = preferredMachineForProject(machines, machineId, projectScope);
    if (preferred === null) {
      setMachineId('');
      return;
    }
    if (preferred.id !== machineId) setMachineId(preferred.id);
  }, [machineId, machines, projectScope]);

  useEffect(() => {
    const projects = machine?.projects ?? [];
    if (projectScope !== null && projects.includes(projectScope)) {
      if (projectAlias !== projectScope) setProjectAlias(projectScope);
      return;
    }
    if (!projects.includes(projectAlias)) setProjectAlias(projects[0] ?? '');
  }, [machine, projectAlias, projectScope]);

  return { machineId, setMachineId, machine, projectAlias, setProjectAlias };
}

function ResponseCard({
  job,
  detail,
  busy,
  cancelling,
  document,
  stream,
  onCancel,
  onRate,
  onContinue,
}: {
  job: StudioJob;
  detail: ReturnType<typeof useConversations>['details'][string] | undefined;
  busy: boolean;
  cancelling: boolean;
  /** documento reconstruido cuando esta respuesta continua a otra */
  document: ConversationDocument | null;
  /** streaming en vivo del agente local, cuando lo genera esta maquina */
  stream: LocalJobStream | null;
  onCancel: (jobId: string) => void;
  onRate: (jobId: string, rating: 'helpful' | 'not_helpful') => void;
  onContinue: (job: StudioJob) => void;
}): JSX.Element {
  const events = detail?.events ?? [];
  const timing = conversationCardTiming(detail?.job ?? job, events, stream);
  // el texto que publica el agente local llega antes y sin pasar por la red;
  // el de los eventos guardados es el respaldo y el de otra maquina
  const preview = stream?.text.trim() || liveConversationPreview(events);
  const current = detail?.job ?? job;
  // con una respuesta continuada se muestra el documento unido, no el trozo
  // suelto: lo que importa es la pagina entera, no el ultimo fragmento
  const joined = current.resultSummary === null ? null : document;
  const text =
    joined?.text ??
    current.resultSummary ??
    preview ??
    (job.status === 'queued' ? 'Esperando a que el agente recoja la respuesta…' : 'Preparando…');
  const artifact = conversationArtifactOf(current);
  const feedback = conversationFeedbackOf(current);
  const outcome = conversationOutcomeView(current);
  // el texto parcial se ve SIEMPRE que exista, tambien con error delante:
  // 23 minutos de generacion no se esconden detras de un aviso rojo
  const partial = current.resultSummary?.trim() ?? '';
  const showsText = current.errorMessage === null || partial.length > 0;

  return (
    <article className="conversation-response" data-status={current.status}>
      <header className="conversation-response__head">
        <div>
          <div className="list__name">
            {current.provider}
            {current.model === null ? '' : ` / ${current.model}`}
          </div>
          <div className="list__meta mono">
            primer texto {formatDuration(timing.firstTextMs)} · total{' '}
            {formatDuration(timing.totalMs)}
            {outcome?.tokens != null &&
              ` · tokens ${outcome.tokens.input}/${outcome.tokens.output}`}
          </div>
        </div>
        <Tag tone={outcome === null ? statusTone(current.status) : outcome.tone}>
          {outcome === null ? STATUS[current.status] : outcome.label}
        </Tag>
      </header>
      {outcome !== null && outcome.outcome !== 'completed' && (
        <Notice tone={outcome.tone === 'fault' ? 'fault' : 'warn'}>{outcome.detail}</Notice>
      )}
      {joined !== null && (
        <p className="list__meta">
          Documento unido a partir de {joined.fragments} respuestas · {joined.notes.at(-1)}
        </p>
      )}
      {joined?.needsReview === true && (
        <Notice tone="warn">
          Alguna costura se pego sin poder demostrar que encajaba: revisa el punto de union antes de
          dar el documento por bueno.
        </Notice>
      )}
      {artifact !== null && (
        <p className="list__meta">
          Guardado como archivo: <span className="mono">{artifact.fileName}</span> ·{' '}
          {describeArtifactSize(artifact.bytes)}{' '}
          <button
            className="btn btn--quiet"
            onClick={() => void window.luxy.openArtifactFolder(current.id)}
          >
            Abrir carpeta
          </button>
        </p>
      )}
      {showsText && <FormattedResponse text={text} />}
      {current.errorMessage !== null && <Notice tone="fault">{current.errorMessage}</Notice>}
      {outcome?.memoryNote != null && <p className="list__meta">{outcome.memoryNote}</p>}
      {outcome?.canContinue === true && (
        <button
          className="btn btn--primary btn--quiet"
          disabled={busy}
          onClick={() => onContinue(current)}
        >
          Continuar generación
        </button>
      )}
      {isConversationRunning(current) && (
        <button
          className="btn btn--danger btn--quiet"
          disabled={busy || cancelling}
          onClick={() => onCancel(job.id)}
        >
          {cancelling ? 'Deteniendo…' : 'Detener'}
        </button>
      )}
      {current.status === 'completed' && (
        <div className="conversation-feedback" aria-label="Valorar respuesta">
          <span className="list__meta">¿Te sirvió?</span>
          <button
            className="btn btn--quiet"
            data-selected={feedback === 'helpful'}
            disabled={busy}
            onClick={() => onRate(current.id, 'helpful')}
          >
            Util
          </button>
          <button
            className="btn btn--quiet"
            data-selected={feedback === 'not_helpful'}
            disabled={busy}
            onClick={() => onRate(current.id, 'not_helpful')}
          >
            No me sirvió
          </button>
        </div>
      )}
    </article>
  );
}

/**
 * que otras conversaciones recuerda esta: una lista para elegirlas y las
 * sugerencias de las que parecen hablar de lo mismo.
 *
 * Nada entra solo: antes entraban las dos mas recientes del proyecto en cada
 * turno, y a un «¿Hola?» un modelo contesto con la memoria de otra
 * (`CONV-MEMORIA-001`). Debajo de cada elegida se dice como entra, con el
 * mismo calculo que el envio.
 */
function RecallPicker({
  candidates,
  selected,
  unloaded,
  plan,
  suggestions,
  warning,
  disabled,
  onChange,
  onDismiss,
}: {
  candidates: RecallCandidate[];
  selected: string[];
  /** elegidas que no estan entre las cargadas: no entran, pero siguen elegidas */
  unloaded: string[];
  plan: RecallPlanEntry[];
  suggestions: RecallCandidate[];
  warning: string | null;
  /** mientras se envia: un cambio hecho ahora lo pisaria el envio */
  disabled: boolean;
  onChange: (conversationIds: string[]) => void;
  onDismiss: (conversationId: string) => void;
}): JSX.Element {
  // se guarda en el orden de la lista, que es el que siguen en el prompt, y
  // conserva las que no estan cargadas: marcar otra no puede borrarlas
  const toggle = (conversationId: string): void => {
    const next = selected.includes(conversationId)
      ? selected.filter((id) => id !== conversationId)
      : [...selected, conversationId];
    onChange([
      ...candidates.map((candidate) => candidate.conversationId).filter((id) => next.includes(id)),
      ...unloaded,
    ]);
  };
  const chosenCount = selected.length + unloaded.length;
  const full = chosenCount >= MAX_CONVERSATION_RECALL;
  const entering = plan.filter((entry) => entry.form !== 'omitted');
  const left = plan.filter((entry) => entry.form === 'omitted');

  return (
    <div className="conversation-recall">
      {warning !== null && <Notice tone="warn">{warning}</Notice>}
      {suggestions.map((candidate) => (
        <div className="conversation-recall__suggestion" key={candidate.conversationId}>
          <span>¿Recordar «{candidate.title}»? Parece que hablas de lo mismo.</span>
          <button
            className="btn btn--quiet"
            disabled={disabled || full}
            onClick={() => toggle(candidate.conversationId)}
          >
            Recordarla
          </button>
          <button
            className="btn btn--quiet"
            disabled={disabled}
            onClick={() => onDismiss(candidate.conversationId)}
          >
            No
          </button>
        </div>
      ))}
      {entering.length > 0 && (
        <p className="list__meta">
          Recordará:{' '}
          {entering
            .map((entry) => `«${entry.title}» (${RECALL_FORM_LABELS[entry.form]})`)
            .join(' · ')}
        </p>
      )}
      {left.length > 0 && (
        <p className="list__meta">
          No caben en este envío: {left.map((entry) => `«${entry.title}»`).join(' · ')}
        </p>
      )}
      {unloaded.length > 0 && (
        <p className="list__meta">
          {unloaded.length === 1
            ? 'Una elegida no está entre las conversaciones cargadas'
            : `${unloaded.length} elegidas no están entre las conversaciones cargadas`}
          : no entran en este envío, pero siguen elegidas.{' '}
          <button
            className="btn btn--quiet"
            disabled={disabled}
            onClick={() =>
              onChange(
                candidates
                  .map((candidate) => candidate.conversationId)
                  .filter((id) => selected.includes(id)),
              )
            }
          >
            Olvidarlas
          </button>
        </p>
      )}
      <details className="conversation-recall__list">
        <summary>
          Recordar otras conversaciones
          {chosenCount > 0 ? ` · ${chosenCount} elegida${chosenCount === 1 ? '' : 's'}` : ''}
        </summary>
        {candidates.length === 0 ? (
          <p className="list__meta">
            Entre las conversaciones cargadas no hay otra de este proyecto con memoria.
          </p>
        ) : (
          <ul className="conversation-recall__options">
            {candidates.map((candidate) => {
              const checked = selected.includes(candidate.conversationId);
              const form = plan.find(
                (entry) => entry.conversationId === candidate.conversationId,
              )?.form;
              return (
                <li key={candidate.conversationId}>
                  <label className="conversation-recall__option">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled || (!checked && full)}
                      onChange={() => toggle(candidate.conversationId)}
                    />
                    <span>
                      «{candidate.title}» · {candidate.origin} · {candidate.day}
                      {form === undefined ? '' : ` · ${RECALL_FORM_LABELS[form]}`}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="list__meta">
          Solo se manda lo que marques, marcado como memoria de otra conversación: al modelo se le
          dice que no pasó en esta y que no la copie a la suya. Como mucho {MAX_CONVERSATION_RECALL}
          . Si no caben enteras van resumidas, y las que no caben ni así se quedan fuera: lo dice
          cada una antes de enviar.
        </p>
      </details>
    </div>
  );
}

export function ConversationsPage({
  summary,
  projectScope = null,
  projectLabel = projectScope ?? '',
  onClearProjectScope = () => {},
}: {
  summary: ConfigSummary;
  projectScope?: string | null;
  projectLabel?: string;
  onClearProjectScope?: () => void;
}): JSX.Element {
  const { models: detectedModels } = useDetectedCatalog(summary);
  const conversations = useConversations(projectScope);
  const { machineId, setMachineId, machine, projectAlias, setProjectAlias } = useMachineSelection(
    conversations.machines,
    projectScope,
  );
  const providers = useMemo(() => machine?.providers ?? [], [machine]);
  const [providerA, setProviderA] = useState<ProviderId | ''>('');
  const [providerB, setProviderB] = useState<ProviderId | ''>('');
  const [modelA, setModelA] = useState('');
  const [modelB, setModelB] = useState('');
  const [compare, setCompare] = useState(false);
  const [message, setMessage] = useState('');
  const [historyQuery, setHistoryQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  // respuesta cortada que el proximo envio continua; se limpia al enviar
  const [continuesJobId, setContinuesJobId] = useState<string | null>(null);

  useEffect(() => {
    if (!providers.includes(providerA as ProviderId)) setProviderA(providers[0] ?? '');
    if (!providers.includes(providerB as ProviderId))
      setProviderB(providers[1] ?? providers[0] ?? '');
  }, [providerA, providerB, providers]);

  useEffect(() => {
    setTitleDraft(conversations.selected?.title ?? '');
    setEditingTitle(false);
  }, [conversations.selected?.id, conversations.selected?.title]);

  // sin proyecto fijado, el compositor se iba a otro proyecto que el de la
  // conversacion abierta: su turno se archivaba alli y la lista de recordar
  // ofrecia conversaciones ajenas y escondia lo que esta habia elegido. Se
  // alinea al abrirla, y solo entonces: si despues se cambia a mano, manda lo
  // elegido a mano
  const selectedProject = conversations.selected?.jobs.at(-1)?.projectAlias ?? null;
  const machineProjects = machine?.projects;
  const alignedFor = useRef<string | null>(null);
  useEffect(() => {
    const id = conversations.selected?.id ?? null;
    if (projectScope !== null || id === null || selectedProject === null) return;
    if (alignedFor.current === id || !(machineProjects ?? []).includes(selectedProject)) return;
    alignedFor.current = id;
    setProjectAlias(selectedProject);
  }, [conversations.selected?.id, machineProjects, projectScope, selectedProject, setProjectAlias]);

  const visibleConversations = useMemo(
    () => filterConversationLibrary(conversations.conversations, historyQuery, showArchived),
    [conversations.conversations, historyQuery, showArchived],
  );
  const activeConversationCount = conversations.conversations.filter(
    (conversation) => conversation.archivedAt === null,
  ).length;
  const archivedConversationCount = conversations.conversations.length - activeConversationCount;

  const turns = useMemo(
    () => groupConversationTurns(conversations.selected?.jobs ?? []),
    [conversations.selected],
  );
  const activeMemory = useMemo(
    () => latestConversationMemory(conversations.selected?.jobs ?? []),
    [conversations.selected],
  );
  const recommendation = useMemo(
    () => recommendConversationTarget(conversations.history, providers, projectAlias, message),
    [conversations.history, message, projectAlias, providers],
  );
  // lo que se puede recordar sale del proyecto del envio, que es el que usa el
  // prompt. De lo elegido, lo que esta cargado pero ya no se ofrece (archivada,
  // otro proyecto, sin memoria) se deja; lo que no esta cargado, fuera de los
  // 100 trabajos que se piden, no entra pero se conserva y se dice
  const projectHistory = useMemo(
    () => conversations.history.filter((job) => job.projectAlias === projectAlias),
    [conversations.history, projectAlias],
  );
  const recallOptions = useMemo(
    () => recallCandidates(projectHistory, conversations.selected?.id ?? null),
    [projectHistory, conversations.selected?.id],
  );
  const recall = useMemo(
    () =>
      conversations.recall.filter((id) =>
        recallOptions.some((candidate) => candidate.conversationId === id),
      ),
    [conversations.recall, recallOptions],
  );
  const unloadedRecall = useMemo(() => {
    const loaded = new Set(conversations.conversations.map((conversation) => conversation.id));
    return conversations.recall.filter((id) => !loaded.has(id));
  }, [conversations.conversations, conversations.recall]);
  const continuedPartial =
    continuesJobId === null
      ? null
      : (conversations.selected?.jobs.find((job) => job.id === continuesJobId)?.resultSummary ??
        null);
  const recallPlan = useMemo(
    () =>
      recall.length === 0
        ? []
        : composeConversationPrompt(
            conversations.selected?.jobs ?? [],
            message,
            projectHistory,
            continuedPartial,
            recall,
          ).recall,
    [conversations.selected?.jobs, continuedPartial, message, projectHistory, recall],
  );
  const recallSuggestions = useMemo(
    () =>
      suggestRecall(
        message,
        recallOptions,
        new Set([...recall, ...conversations.dismissedRecall]),
        projectAlias,
      ),
    [conversations.dismissedRecall, message, projectAlias, recall, recallOptions],
  );
  // memoizadas: la pagina se repinta con cada tecla del mensaje, y con cientos
  // de modelos ordenarlas dos veces por tecla ya se nota
  const suggestionsA = useMemo(
    () => modelSuggestions(providerA, summary, detectedModels, providers),
    [providerA, summary, detectedModels, providers],
  );
  const suggestionsB = useMemo(
    () => modelSuggestions(providerB, summary, detectedModels, providers),
    [providerB, summary, detectedModels, providers],
  );
  const sameTarget =
    compare &&
    providerA === providerB &&
    modelA.trim().toLowerCase() === modelB.trim().toLowerCase();
  const canSend =
    machine !== null &&
    machine.enabled &&
    projectAlias.length > 0 &&
    providerA !== '' &&
    (!compare || providerB !== '') &&
    !sameTarget &&
    message.trim().length > 0 &&
    conversations.selected?.archivedAt == null &&
    !conversations.busy;

  const send = async (): Promise<void> => {
    if (!canSend || machine === null) return;
    const targets = [
      { provider: providerA, model: modelA.trim().length === 0 ? null : modelA.trim() },
      ...(compare && providerB !== ''
        ? [{ provider: providerB, model: modelB.trim().length === 0 ? null : modelB.trim() }]
        : []),
    ];
    const sent = await conversations.send({
      machineId: machine.id,
      projectAlias,
      message: message.trim(),
      targets,
      continuesJobId,
      recall,
      keepRecall: unloadedRecall,
    });
    if (sent) {
      setMessage('');
      setContinuesJobId(null);
    }
  };

  return (
    <>
      <div className="page__head">
        <h1 className="page__title">Conversaciones</h1>
        <Tag>{formatConversationCount(conversations.conversations.length)}</Tag>
      </div>
      {projectScope !== null && (
        <ProjectScopeBar label={projectLabel} onClear={onClearProjectScope} />
      )}
      <p className="page__lede">
        Consulta un modelo o compara dos con la misma pregunta. Las respuestas se transmiten desde
        la maquina elegida y quedan guardadas en el historial real de Luxy.
      </p>

      {conversations.error !== null && <Notice tone="fault">{conversations.error}</Notice>}
      {conversations.loading && <Notice tone="warn">Cargando conversaciones…</Notice>}
      {conversations.scopeFallback && (
        <Notice tone="warn">
          El Gateway conectado aún no filtra por proyecto. Luxy ha ocultado localmente las
          conversaciones ajenas, pero el historial puede ser incompleto hasta publicar la versión
          nueva.
        </Notice>
      )}

      <div className="conversation-shell">
        <Panel
          title="Historial"
          flush
          actions={
            <button
              className="btn btn--primary btn--quiet"
              onClick={() => {
                setContinuesJobId(null);
                setShowArchived(false);
                conversations.startNew();
              }}
            >
              Nueva
            </button>
          }
        >
          <div className="conversation-settings">
            <Field label="Buscar" hint="Título, preguntas y respuestas ya cargadas.">
              <input
                type="search"
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                placeholder="Buscar en el historial…"
              />
            </Field>
            <div className="conversation-feedback" aria-label="Tipo de conversaciones">
              <button
                className="btn btn--quiet"
                data-selected={!showArchived}
                onClick={() => {
                  setShowArchived(false);
                  setEditingTitle(false);
                  const next = filterConversationLibrary(conversations.conversations, '', false)[0];
                  if (next === undefined) conversations.startNew();
                  else conversations.select(next.id);
                }}
              >
                Activas ({activeConversationCount})
              </button>
              <button
                className="btn btn--quiet"
                data-selected={showArchived}
                onClick={() => {
                  setShowArchived(true);
                  setEditingTitle(false);
                  const next = filterConversationLibrary(conversations.conversations, '', true)[0];
                  if (next === undefined) conversations.startNew();
                  else conversations.select(next.id);
                }}
              >
                Archivadas ({archivedConversationCount})
              </button>
            </div>
          </div>
          {conversations.conversations.length === 0 ? (
            <Empty title="Sin conversaciones">Escribe el primer mensaje para crear una.</Empty>
          ) : visibleConversations.length === 0 ? (
            <Empty title="Sin coincidencias">
              No hay conversaciones en esta vista que coincidan con la búsqueda.
            </Empty>
          ) : (
            <ul className="list conversation-list">
              {visibleConversations.map((conversation) => (
                <li
                  key={conversation.id}
                  data-selected={conversation.id === conversations.selected?.id}
                >
                  <button
                    className="conversation-list__button"
                    onClick={() => {
                      setContinuesJobId(null);
                      conversations.select(conversation.id);
                    }}
                  >
                    <span className="list__name">{conversation.title}</span>
                    <span className="list__meta">
                      {formatTurnCount(groupConversationTurns(conversation.jobs).length)} · guardada
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <section className="conversation-main">
          <Panel
            title={conversations.selected?.title ?? 'Nueva conversacion'}
            actions={
              conversations.selected === null ? undefined : (
                <>
                  <button
                    className="btn btn--quiet"
                    disabled={conversations.busy}
                    onClick={() => setEditingTitle((current) => !current)}
                  >
                    Renombrar
                  </button>
                  <button
                    className="btn btn--quiet"
                    disabled={conversations.busy}
                    onClick={() => {
                      const selected = conversations.selected;
                      if (selected === null) return;
                      const archived = selected.archivedAt === null;
                      void conversations
                        .updateConversation(selected.id, { archived })
                        .then((saved) => {
                          if (!saved) return;
                          setShowArchived(archived);
                          setEditingTitle(false);
                        });
                    }}
                  >
                    {conversations.selected.archivedAt === null ? 'Archivar' : 'Restaurar'}
                  </button>
                </>
              )
            }
          >
            {editingTitle && conversations.selected !== null && (
              <div className="conversation-settings">
                <Field label="Título de la conversación">
                  <input
                    type="text"
                    value={titleDraft}
                    maxLength={120}
                    onChange={(event) => setTitleDraft(event.target.value)}
                  />
                </Field>
                <div className="conversation-feedback">
                  <button
                    className="btn btn--primary btn--quiet"
                    disabled={conversations.busy || titleDraft.trim().length === 0}
                    onClick={() => {
                      const selected = conversations.selected;
                      if (selected === null) return;
                      void conversations
                        .updateConversation(selected.id, { title: titleDraft })
                        .then((saved) => {
                          if (saved) setEditingTitle(false);
                        });
                    }}
                  >
                    Guardar título
                  </button>
                  <button className="btn btn--quiet" onClick={() => setEditingTitle(false)}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {turns.length === 0 ? (
              <Empty title="Pregunta a tus modelos">
                Elige una maquina, un proyecto y uno o dos modelos. Conversaciones siempre trabaja
                en modo de solo lectura.
              </Empty>
            ) : (
              <div className="conversation-thread">
                {turns.map((turn) => (
                  <div className="conversation-turn" key={turn.id}>
                    <div className="conversation-user">
                      <div className="silk">Tu mensaje</div>
                      <p className="prewrap">{turn.userMessage}</p>
                    </div>
                    <div className="conversation-answers" data-columns={turn.jobs.length}>
                      {turn.jobs.map((job) => (
                        <ResponseCard
                          key={job.id}
                          job={job}
                          detail={conversations.details[job.id]}
                          busy={conversations.busy}
                          cancelling={conversations.cancellingIds.has(job.id)}
                          onCancel={(jobId) => void conversations.cancel(jobId)}
                          onRate={(jobId, rating) => void conversations.rate(jobId, rating)}
                          document={conversationDocumentOf(job, conversations.selected?.jobs ?? [])}
                          stream={conversations.localStreams[job.id] ?? null}
                          onContinue={(source) => {
                            // se reutiliza el mismo modelo: continuar con otro
                            // distinto es empezar una respuesta nueva
                            const target = conversations.machines.find(
                              (item) => item.id === source.targetMachineId,
                            );
                            if (
                              target === undefined ||
                              !target.providers.includes(source.provider)
                            ) {
                              window.alert(
                                'Este proveedor pertenece al historial y ya no esta disponible para continuar.',
                              );
                              return;
                            }
                            setProviderA(source.provider);
                            setModelA(source.model ?? '');
                            setCompare(false);
                            setMessage(continuationMessageFor(source));
                            setContinuesJobId(source.id);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {activeMemory !== null && (
            <Panel title="Memoria activa" actions={<Tag tone="ok">contexto persistente</Tag>}>
              <p className="conversation-memory__summary">{activeMemory.memory.summary}</p>
              <div className="conversation-memory__grid">
                {(
                  [
                    ['Hechos', activeMemory.memory.facts],
                    ['Decisiones', activeMemory.memory.decisions],
                    ['Plan', activeMemory.memory.plan],
                    ['Preguntas abiertas', activeMemory.memory.openQuestions],
                    ['Lecciones', activeMemory.memory.lessons],
                  ] satisfies Array<[string, string[]]>
                ).map(([title, entries]) =>
                  entries.length > 0 ? (
                    <section key={String(title)}>
                      <div className="silk">{title}</div>
                      <ul>
                        {entries.map((entry) => (
                          <li key={entry}>{entry}</li>
                        ))}
                      </ul>
                    </section>
                  ) : null,
                )}
              </div>
              <p className="list__meta">
                Luxy guarda este resumen con el trabajo y lo reenvía en el siguiente turno. De otras
                conversaciones solo recuerda las que elijas al enviar.
              </p>
            </Panel>
          )}

          <Panel title="Enviar mensaje">
            {conversations.selected?.archivedAt != null ? (
              <Notice tone="warn">Restaura esta conversación para enviarle un turno nuevo.</Notice>
            ) : conversations.machines.length === 0 ? (
              <Empty title="Sin maquinas disponibles">
                Arranca y registra una maquina antes de conversar.
              </Empty>
            ) : (
              <div className="conversation-composer">
                {continuesJobId !== null && (
                  <Notice tone="warn">
                    Este envio continua una respuesta cortada: al modelo se le pasa su final como
                    dato y Luxy unira los dos fragmentos.{' '}
                    <button className="btn btn--quiet" onClick={() => setContinuesJobId(null)}>
                      Enviar como mensaje normal
                    </button>
                  </Notice>
                )}
                <div className="conversation-settings">
                  <Field label="Maquina">
                    <select
                      value={machineId}
                      onChange={(event) => setMachineId(event.target.value)}
                    >
                      {conversations.machines.map((item) => (
                        <option key={item.id} value={item.id} disabled={!item.enabled}>
                          {item.name} · {item.online ? 'conectada' : 'desconectada'}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Proyecto" hint="Solo se usa como contexto de lectura.">
                    <select
                      value={projectAlias}
                      disabled={projectScope !== null}
                      onChange={(event) => setProjectAlias(event.target.value)}
                    >
                      {(machine?.projects ?? []).map((project) => (
                        <option key={project} value={project}>
                          {project}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <label className="conversation-compare">
                    <input
                      type="checkbox"
                      checked={compare}
                      onChange={(event) => setCompare(event.target.checked)}
                    />
                    Comparar dos modelos
                  </label>
                </div>

                {message.trim().length > 2 && recommendation !== null && (
                  <div className="conversation-recommendation">
                    <div>
                      <div className="silk">Recomendacion de Luxy</div>
                      <strong>
                        {recommendation.provider}
                        {recommendation.model === null ? '' : ` / ${recommendation.model}`}
                      </strong>
                      <p>{recommendation.reason}</p>
                    </div>
                    <button
                      className="btn btn--quiet"
                      onClick={() => {
                        setProviderA(recommendation.provider);
                        setModelA(recommendation.model ?? '');
                      }}
                    >
                      Usar recomendacion
                    </button>
                  </div>
                )}

                <div className="conversation-targets" data-columns={compare ? 2 : 1}>
                  <div>
                    <Field label={compare ? 'Modelo A · proveedor' : 'Proveedor'}>
                      <select
                        value={providerA}
                        onChange={(event) => setProviderA(event.target.value as ProviderId)}
                      >
                        {providers.map((provider) => (
                          <option key={provider} value={provider}>
                            {provider}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Modelo exacto" hint="Vacio usa el predeterminado.">
                      <input
                        type="text"
                        list="conversation-model-a"
                        value={modelA}
                        onChange={(event) => setModelA(event.target.value)}
                        placeholder="predeterminado"
                        spellCheck={false}
                      />
                      <datalist id="conversation-model-a">
                        {suggestionsA.map((model) => (
                          <option key={model} value={model} />
                        ))}
                      </datalist>
                    </Field>
                  </div>
                  {compare && (
                    <div>
                      <Field label="Modelo B · proveedor">
                        <select
                          value={providerB}
                          onChange={(event) => setProviderB(event.target.value as ProviderId)}
                        >
                          {providers.map((provider) => (
                            <option key={provider} value={provider}>
                              {provider}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Modelo exacto" hint="Debe ser distinto del modelo A.">
                        <input
                          type="text"
                          list="conversation-model-b"
                          value={modelB}
                          onChange={(event) => setModelB(event.target.value)}
                          placeholder="predeterminado"
                          spellCheck={false}
                        />
                        <datalist id="conversation-model-b">
                          {suggestionsB.map((model) => (
                            <option key={model} value={model} />
                          ))}
                        </datalist>
                      </Field>
                    </div>
                  )}
                </div>

                {sameTarget && (
                  <Notice tone="warn">
                    Elige dos proveedores o modelos distintos para comparar.
                  </Notice>
                )}
                <Field label="Mensaje">
                  <textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    rows={5}
                    maxLength={6000}
                    placeholder="Escribe tu pregunta…"
                  />
                </Field>
                <RecallPicker
                  candidates={recallOptions}
                  selected={recall}
                  unloaded={unloadedRecall}
                  plan={recallPlan}
                  suggestions={recallSuggestions}
                  warning={conversations.recallWarning}
                  disabled={conversations.busy}
                  onChange={conversations.setRecall}
                  onDismiss={conversations.dismissRecall}
                />
                <div className="conversation-send">
                  <span className="list__meta">
                    Solo lectura · guardado automático · sin commit ni push
                  </span>
                  <button
                    className="btn btn--primary"
                    disabled={!canSend}
                    onClick={() => void send()}
                  >
                    {compare ? 'Enviar a los dos' : 'Enviar'}
                  </button>
                </div>
              </div>
            )}
          </Panel>
        </section>
      </div>
    </>
  );
}
