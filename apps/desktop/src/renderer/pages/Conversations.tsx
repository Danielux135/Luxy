// Conversaciones: chat persistente y comparacion de dos modelos sobre trabajos reales.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { MAX_CONVERSATION_RECALL, describeArtifactSize } from '@luxy/shared';
import type { JobStatus, ProviderId, StudioJob, StudioMachine } from '@luxy/shared';
import { Empty, Field, Notice, Tag } from '../ui/primitives.js';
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
  type ConversationSummary,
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
import { useProviderCatalog } from '../provider-catalog.js';
import { ProviderSelect } from '../ui/ProviderSelect.js';
import { ProviderModelField } from '../ui/ProviderModelField.js';
import { isLocalMachine } from '../../shared/studio-machines.js';
import { preferredMachineForProject } from '../project-context.js';
import { ProjectScopeBar } from '../ui/ProjectScopeBar.js';
import { Icon } from '../ui/Icon.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import type { TrashAuthorization } from './vault/StudioTrashPanel.js';
import { ConversationReader } from './ConversationReader.js';
import { StudioDialog } from '../ui/StudioDialog.js';
import {
  MAX_CHAT_MESSAGE_LENGTH,
  applyNewChatDraft,
  chatDraftKey,
  draftClipParts,
  editDraftClips,
  leaveChatInsertion,
} from './chat-draft-key.js';
import type { ClipSource } from '../clips.js';
import { libraryArrival, selectionAfterDeletion } from '../conversation-library.js';
import {
  ConversationActions,
  ConversationLibrary,
  MoveToTrashDialog,
} from './ConversationLibrary.js';

import { PromptSources } from '../ui/PromptSources.js';
import { StudioSavedSources } from './StudioSavedSources.js';
import { reviewedContextMatches, StudioDraftReviews } from '../studio-draft-review.js';

const ChatResponseText = memo(FormattedResponse);
const NO_SOURCE_EXCLUSIONS: readonly string[] = [];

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

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${milliseconds} ms`;
  return `${(milliseconds / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} s`;
}

function useMachineSelection(
  machines: StudioMachine[],
  projectScope: string | null,
  local: ConfigSummary['config'],
  resetModels: () => void,
): {
  machineId: string;
  setMachineId: (value: string) => void;
  machine: StudioMachine | null;
  projectAlias: string;
  setProjectAlias: (value: string) => void;
} {
  const [machineId, setId] = useState('');
  const setMachineId = useCallback(
    (id: string) => {
      setId(id);
      resetModels();
    },
    [resetModels],
  );
  const [projectAlias, setProjectAlias] = useState('');
  const machine = machines.find((item) => item.id === machineId) ?? null;

  useEffect(() => {
    const preferred = preferredMachineForProject(machines, machineId, projectScope, local);
    const next = preferred?.id ?? '';
    if (next !== machineId) setMachineId(next);
  }, [machineId, machines, projectScope, local, setMachineId]);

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
  archived,
  cancelling,
  document,
  stream,
  onClipText,
  onCancel,
  onRate,
  onContinue,
}: {
  job: StudioJob;
  detail: ReturnType<typeof useConversations>['details'][string] | undefined;
  busy: boolean;
  archived: boolean;
  cancelling: boolean;
  /** documento reconstruido cuando esta respuesta continua a otra */
  document: ConversationDocument | null;
  /** streaming en vivo del agente local, cuando lo genera esta maquina */
  stream: LocalJobStream | null;
  onClipText?: ((text: string) => void) | undefined;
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
  const metrics: string[] = [];
  if (timing.firstTextMs !== null)
    metrics.push(`Primer texto en ${formatDuration(timing.firstTextMs)}`);
  if (timing.totalMs !== null && timing.totalMs > 0)
    metrics.push(`Total ${formatDuration(timing.totalMs)}`);
  if (outcome?.tokens != null)
    metrics.push(`Tokens ${outcome.tokens.input}/${outcome.tokens.output}`);
  // el texto parcial se ve SIEMPRE que exista, tambien con error delante:
  // 23 minutos de generacion no se esconden detras de un aviso rojo
  const partial = current.resultSummary?.trim() ?? '';
  const showsText = current.errorMessage === null || partial.length > 0;
  const [clipNote, setClipNote] = useState('');

  return (
    <article className="conversation-response" data-status={current.status}>
      <header className="conversation-response__head">
        <div>
          <div className="list__name">
            {current.provider}
            {current.model === null ? '' : ` / ${current.model}`}
          </div>
          {metrics.length > 0 && <div className="list__meta">{metrics.join(' · ')}</div>}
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
      <StudioSavedSources key={current.id} job={current} joined={joined !== null}>
        {showsText && <ChatResponseText text={text} />}
      </StudioSavedSources>
      {onClipText && partial && (
        <div className="chat-clip">
          <button
            type="button"
            className="btn btn--quiet"
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              const selection = window.getSelection();
              const body = event.currentTarget
                .closest('.conversation-response')
                ?.querySelector('.formatted-response');
              if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
                const range = selection.getRangeAt(0);
                if (selection.rangeCount !== 1 || !body?.contains(range.commonAncestorContainer)) {
                  setClipNote('Selecciona texto dentro de una sola respuesta.');
                  return;
                }
                const chosen = selection.toString().trim();
                if (!chosen) return;
                onClipText(chosen);
              } else onClipText(text);
              setClipNote('');
            }}
          >
            Recortar
          </button>
          <span role="status">{clipNote}</span>
        </div>
      )}
      {current.errorMessage !== null && (
        <div className="chat-response-error">
          <strong>
            {current.errorMessage.includes('The requested model is not available')
              ? 'El modelo solicitado no está disponible. Elige otro modelo para volver a intentarlo.'
              : 'El proveedor ha devuelto un error.'}
          </strong>
          <details>
            <summary>Detalles del error</summary>
            <p>{current.errorMessage}</p>
          </details>
        </div>
      )}
      {outcome?.memoryNote != null && <p className="list__meta">{outcome.memoryNote}</p>}
      {outcome?.canContinue === true && !archived && (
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
            aria-pressed={feedback === 'helpful'}
            disabled={busy}
            onClick={() => onRate(current.id, 'helpful')}
          >
            Útil
          </button>
          <button
            className="btn btn--quiet"
            data-selected={feedback === 'not_helpful'}
            aria-pressed={feedback === 'not_helpful'}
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
  trashAccess,
  onOpenPrivate,
  initialConversationId = null,
  initialTurnId = null,
  initialNew = false,
  initialArchived = false,
  draftCache,
  sourceReviews,
  onClip,
  onTrashed,
  projectScope = null,
  projectLabel = projectScope ?? '',
  onClearProjectScope = () => {},
}: {
  summary: ConfigSummary;
  trashAccess: TrashAuthorization;
  onOpenPrivate: () => void;
  initialConversationId?: string | null;
  initialTurnId?: string | null;
  initialNew?: boolean;
  initialArchived?: boolean;
  draftCache?: Map<string, string>;
  sourceReviews?: StudioDraftReviews;
  onClip?: (source: ClipSource) => void;
  onTrashed?: (conversationId: string) => void;
  projectScope?: string | null;
  projectLabel?: string;
  onClearProjectScope?: () => void;
}): JSX.Element {
  const storageKey = JSON.stringify(['luxy.studio.conversations.location', projectScope]);
  const [arrival] = useState(() =>
    libraryArrival(window.sessionStorage.getItem(storageKey), initialArchived),
  );
  const conversations = useConversations(projectScope, arrival.location, initialConversationId);
  const selected = conversations.selected;
  const [readerVisit, setReaderVisit] = useState(0);
  const [providerA, setProviderA] = useState<ProviderId | ''>('');
  const [providerB, setProviderB] = useState<ProviderId | ''>('');
  const [modelA, setModelA] = useState('');
  const [modelB, setModelB] = useState('');
  const [compare, setCompare] = useState(false);
  const [localDrafts] = useState(() => new Map<string, string>());
  const drafts = draftCache ?? localDrafts;
  const [, refreshDraft] = useState(0);
  const [insertion, setInsertion] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const showArchived = selected === null ? false : selected.archivedAt !== null;
  const [pickerOpen, setPickerOpen] = useState(arrival.openPicker);
  const [pickerArchived, setPickerArchived] = useState(arrival.openPicker);
  const [organizing, setOrganizing] = useState(false);
  const [libraryNotice, setLibraryNotice] = useState<{ message: string; inTrash?: boolean } | null>(
    null,
  );
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const reading = !conversations.unavailable && focusedId !== null && focusedId === selected?.id;
  const readerTitleRef = useRef<HTMLButtonElement>(null);
  const settingsClose = useRef<HTMLButtonElement>(null);
  const organizeClose = useRef<HTMLButtonElement>(null);
  const [destinationOpen, setDestinationOpen] = useState(false);
  const [sentRevision, setSentRevision] = useState(0);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  // respuesta cortada que el proximo envio continua; se limpia al enviar
  const [continuesJobId, setContinuesJobId] = useState<string | null>(null);

  const [continuationError, setContinuationError] = useState<string | null>(null);
  const resetModels = useCallback(() => {
    setModelA('');
    setModelB('');
    setContinuesJobId(null);
  }, []);
  const { machineId, setMachineId, machine, projectAlias, setProjectAlias } = useMachineSelection(
    conversations.machines,
    projectScope,
    summary.config,
    resetModels,
  );
  const keyFor = (item: ConversationSummary | null): string =>
    chatDraftKey(item?.jobs.at(-1)?.projectAlias ?? projectScope ?? projectAlias, item?.id ?? null);
  const draftKey = keyFor(selected);
  const [localReviews] = useState(() => new StudioDraftReviews(localDrafts));
  const reviews = sourceReviews ?? localReviews;
  const approved = reviews.get(draftKey);
  const needsFreshReview = reviews.needsFreshReview(draftKey);
  const [sourceReview, setSourceReview] = useState<{
    scope: string; excluded: readonly string[]; changed: boolean;
  } | null>(null);
  const reviewing = sourceReview?.scope === draftKey ? sourceReview : null;
  const excludedSourceIds = reviewing?.excluded ?? approved?.excluded ?? NO_SOURCE_EXCLUSIONS;
  const message = drafts.get(draftKey) ?? '';
  const clipParts = useMemo(() => draftClipParts(drafts, draftKey, message), [drafts, draftKey, message]);
  const setMessage = (value: string): void => {
    editDraftClips(drafts, draftKey, value);
    if (value) drafts.set(draftKey, value);
    else drafts.delete(draftKey);
    refreshDraft((version) => version + 1);
  };
  const startNew = conversations.startNew;
  useEffect(() => {
    if (conversations.loading || selected !== null) return;
    if (!projectScope && !projectAlias && conversations.machines.length > 0) return;
    setInsertion(applyNewChatDraft(drafts, projectScope, draftKey));
    refreshDraft((version) => version + 1);
  }, [
    conversations.loading,
    conversations.machines.length,
    draftKey,
    drafts,
    projectAlias,
    projectScope,
    selected,
  ]);
  useEffect(() => {
    if (!initialNew) return;
    startNew();
    const frame = window.requestAnimationFrame(() =>
      document.getElementById('chat-message')?.focus(),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [initialNew, startNew]);
  const providers = useMemo(() => machine?.providers ?? [], [machine]);

  useEffect(() => {
    if (providerA === '' || !providers.includes(providerA)) {
      setProviderA(providers[0] ?? '');
      setModelA('');
    }
    if (providerB === '' || !providers.includes(providerB)) {
      setProviderB(providers[1] ?? providers[0] ?? '');
      setModelB('');
    }
  }, [providerA, providerB, providers]);

  useEffect(() => {
    setTitleDraft(conversations.selected?.title ?? '');
    setEditingTitle(false);
  }, [conversations.selected?.id, conversations.selected?.title]);

  useEffect(() => {
    if (conversations.loading || conversations.error !== null) return;
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        archived: showArchived,
        conversationId: selected?.id ?? null,
        pane: 'reader',
      }),
    );
  }, [storageKey, showArchived, selected?.id, conversations.loading, conversations.error]);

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
    () => filterConversationLibrary(conversations.conversations, historyQuery, pickerArchived),
    [conversations.conversations, historyQuery, pickerArchived],
  );
  const activeConversationCount = conversations.conversations.filter(
    (conversation) => conversation.archivedAt === null,
  ).length;
  const archivedConversationCount = conversations.conversations.length - activeConversationCount;

  const turns = useMemo(
    () => groupConversationTurns(conversations.selected?.jobs ?? []),
    [conversations.selected],
  );
  const currentJob = useCallback(
    (job: StudioJob) => conversations.details[job.id]?.job ?? job,
    [conversations.details],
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
  const sourcePlan = useMemo(
    () =>
      recall.length === 0 && reviewing === null && !approved && !needsFreshReview
        ? null
        : composeConversationPrompt(
            conversations.selected?.jobs ?? [],
            message,
            projectHistory,
            continuedPartial,
            recall,
            excludedSourceIds,
            clipParts,
          ),
    [conversations.selected?.jobs, continuedPartial, message, projectHistory, recall, reviewing, approved, needsFreshReview, excludedSourceIds, clipParts],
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
  const chooseModelA = useCallback((next: string) => {
    setModelA(next);
    setContinuesJobId(null);
  }, []);
  const catalogA = useProviderCatalog(providerA, providers);
  const catalogB = useProviderCatalog(providerB, providers);
  const local = isLocalMachine(machine, summary.config);
  const sameTarget =
    compare &&
    providerA === providerB &&
    modelA.trim().toLowerCase() === modelB.trim().toLowerCase();
  const canSend =
    machine !== null &&
    machine.enabled &&
    machine.projects.includes(projectAlias) &&
    providerA !== '' &&
    providers.includes(providerA) &&
    (!compare || (providerB !== '' && providers.includes(providerB))) &&
    !sameTarget &&
    message.trim().length > 0 &&
    conversations.selected?.archivedAt == null &&
    !conversations.busy;

  const send = async (): Promise<void> => {
    if (!canSend || machine === null) return;
    if (sourcePlan && (needsFreshReview || (approved && !reviewedContextMatches(approved, sourcePlan.layers)))) {
      setSourceReview({ scope: draftKey, excluded: reviews.initialExclusions(draftKey, sourcePlan.layers), changed: true });
      return;
    }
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
      clipParts,
      excludedSourceIds,
      ...(sourcePlan === null ? {} : { expectedPrompt: sourcePlan.prompt }),
    });
    if (sent) {
      setSentRevision((revision) => revision + 1);
      if (reviews.get(draftKey) === approved) reviews.delete(draftKey);
      setSourceReview((value) => value?.scope === draftKey ? null : value);
      if (drafts.get(draftKey) === message) setMessage('');
      setContinuesJobId(null);
    }
  };

  const openReader = (): void => {
    setReaderVisit(visit => visit + 1);
    setPickerOpen(false);
    setOrganizing(false);
    window.requestAnimationFrame(() => readerTitleRef.current?.focus({ preventScroll: true }));
  };

  const openHistory = (): void => {
    setHistoryQuery('');
    setPickerArchived(showArchived);
    setPickerOpen(true);
  };

  const newConversation = (): void => {
    if (conversations.busy) return;
    setSourceReview(null);
    setFocusedId(null);
    setDestinationOpen(false);
    setHistoryQuery('');
    setLibraryNotice(null);
    setEditingTitle(false);
    setContinuesJobId(null);
    setContinuationError(null);
    conversations.startNew();
    openReader();
    window.requestAnimationFrame(() => document.getElementById('chat-message')?.focus());
  };

  const moveConversation = async (): Promise<void> => {
    if (selected === null || conversations.busy) return;
    const archived = selected.archivedAt === null;
    if (!(await conversations.updateConversation(selected.id, { archived }))) return;
    setOrganizing(false);
    setEditingTitle(false);
    setContinuesJobId(null);
    setLibraryNotice({
      message: archived
        ? `«${selected.title}» sigue abierta en Archivadas.`
        : `«${selected.title}» vuelve a estar en Activas.`,
    });
  };

  const deleteSelected = async (): Promise<void> => {
    if (selected === null || selected.id !== deleteId || conversations.busy || trashAccess.owner === null) return;
    const folder = filterConversationLibrary(conversations.conversations, '', showArchived);
    const next = selectionAfterDeletion(folder, selected.id);
    if (!(await conversations.deleteConversation(selected.id))) {
      trashAccess.recheck();
      return;
    }
    onTrashed?.(selected.id);
    reviews.delete(draftKey);
    setMessage('');
    setDeleteId(null);
    setOrganizing(false);
    setEditingTitle(false);
    setContinuesJobId(null);
    if (next !== null) conversations.select(next);
    setLibraryNotice({
      message: `«${selected.title}» está en tu papelera durante siete días.`,
      inTrash: true,
    });
    if (next === null) openHistory();
    else openReader();
  };

  const canCompose = !conversations.unavailable;
  const folderName = showArchived ? 'Archivadas' : 'Activas';
  return (
    <div className="chat-workspace chat-flow">
      <h1 className="chat-sr">Conversaciones</h1>
      <div className="chat-flow__notices" aria-label="Avisos de conversación">
        {projectScope !== null && (
          <ProjectScopeBar label={projectLabel} onClear={onClearProjectScope} />
        )}
        {continuationError && <Notice tone="warn">{continuationError}</Notice>}
        {conversations.error !== null && deleteId === null && (
          <Notice tone="fault">{conversations.error}</Notice>
        )}
        {conversations.scopeFallback && (
          <Notice tone="warn">
            El Gateway conectado aún no filtra por proyecto. Luxy ha ocultado localmente las
            conversaciones ajenas, pero el historial puede ser incompleto hasta publicar la versión
            nueva.
          </Notice>
        )}
        <div className="chat-feedback" role="status">
          {libraryNotice?.message}
          {libraryNotice?.inTrash === true && (
            <button type="button" className="chat-text-button" onClick={onOpenPrivate}>
              Ver mi papelera
            </button>
          )}
        </div>
      </div>
      <div className="chat-desk" data-reading={reading}>
        {pickerOpen && (
          <ConversationLibrary
            draftFor={(item) => drafts.get(keyFor(item)) ?? ''}
            onClose={() => setPickerOpen(false)}
            onNew={newConversation}
            archived={pickerArchived}
            activeCount={activeConversationCount}
            archivedCount={archivedConversationCount}
            query={historyQuery}
            visible={visibleConversations}
            selectedId={selected?.id ?? null}
            selectedTitle={selected?.title ?? null}
            busy={conversations.busy}
            loading={conversations.loading}
            failed={conversations.error !== null}
            onQuery={setHistoryQuery}
            onFolder={setPickerArchived}
            onOpen={(item) => {
              setLibraryNotice(null);
              setDestinationOpen(false);
              setContinuesJobId(null);
              setContinuationError(null);
              conversations.select(item.id);
              openReader();
            }}
          />
        )}
        <section className="conversation-main chat-reader" aria-labelledby="chat-reader-title">
          <header className="chat-flow__bar">
            <div className="chat-flow__identity">
              <span className="chat-flow__location">
                {selected ? folderName + ' · ' + formatTurnCount(turns.length) : 'Conversaciones'}
              </span>
              <h2 id="chat-reader-title">
                <button
                  type="button"
                  className="chat-title-switch"
                  ref={readerTitleRef}
                  aria-haspopup="dialog"
                  aria-label={
                    'Cambiar de conversación. ' + (selected?.title ?? 'Nueva conversación')
                  }
                  title="Cambiar de conversación"
                  onClick={openHistory}
                >
                  <span>
                    {selected?.title ??
                      (conversations.loading
                        ? 'Cargando conversación…'
                        : canCompose
                          ? 'Nueva conversación'
                          : 'Selecciona una conversación')}
                  </span>
                  <Icon name="chevron" size={17} />
                </button>
              </h2>
            </div>
            <button
              type="button"
              className="btn chat-new"
              aria-label="Nueva conversación"
              title="Nueva conversación"
              disabled={conversations.busy || conversations.loading}
              onClick={newConversation}
            >
              <Icon name="plus" size={17} />
              <span>Nueva conversación</span>
            </button>
            {selected && (
              <button
                type="button"
                className="btn chat-organize-button"
                aria-label="Organizar conversación"
                title="Organizar conversación"
                aria-haspopup="dialog"
                onClick={() => setOrganizing(true)}
              >
                <Icon name="menu" size={16} />
                <span>Organizar</span>
              </button>
            )}
          </header>
          {organizing && selected !== null && (
            <StudioDialog
              className="chat-layer chat-organize"
              labelledBy="chat-organize-title"
              initialFocus={organizeClose}
              onCancel={() => setOrganizing(false)}
            >
              <div className="chat-layer-head">
                <h2 id="chat-organize-title">Organizar conversación</h2>
                <button
                  type="button"
                  className="btn btn--quiet"
                  ref={organizeClose}
                  onClick={() => setOrganizing(false)}
                >
                  Cerrar
                </button>
              </div>
              <p className="chat-organize__title">{selected.title}</p>
              <button
                type="button"
                className="btn"
                aria-expanded={editingTitle}
                disabled={conversations.busy}
                onClick={() => setEditingTitle(!editingTitle)}
              >
                <Icon name="edit" size={15} /> Renombrar
              </button>
              {editingTitle && conversations.selected !== null && (
                <div className="conversation-settings chat-rename">
                  <Field label="Título de la conversación">
                    <input
                      type="text"
                      aria-label="Título de la conversación"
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

              <ConversationActions
                archived={showArchived}
                busy={conversations.busy}
                onArchive={() => void moveConversation()}
                onTrash={() => {
                  setOrganizing(false);
                  trashAccess.recheck();
                  setDeleteId(selected.id);
                }}
              />
            </StudioDialog>
          )}
          <div
            className="chat-reader__body"
            key={selected?.id ?? 'new'}
            tabIndex={0}
            role="region"
            aria-label="Lectura del hilo"
          >
            {turns.length === 0 ? (
              conversations.loading || conversations.error !== null ? null : (
                <div className="chat-empty-reader">
                  <span className="chat-empty-mark">
                    <Icon name={showArchived ? 'archive' : 'chat'} size={27} />
                  </span>
                  <h3>
                    {canCompose ? '¿Qué quieres consultar?' : 'Tu historial de conversaciones'}
                  </h3>
                  <p>
                    {canCompose
                      ? 'Escribe un mensaje y elige el modelo que responderá.'
                      : 'Abre un hilo en el historial o inicia una nueva conversación.'}
                  </p>
                </div>
              )
            ) : (
              <ConversationReader
                key={JSON.stringify([selected?.id, sentRevision])}
                turns={turns}
                initialTurnId={
                  selected?.id === initialConversationId && sentRevision === 0
                    ? initialTurnId
                    : null
                }
                focused={reading}
                onFocusMode={(enabled) => setFocusedId(enabled ? (selected?.id ?? null) : null)}
                currentJob={currentJob}
                draft={message}
                setDraft={canCompose && !showArchived && !conversations.busy ? setMessage : undefined}
                renderAnswer={(job, turn) => (
                  <ResponseCard
                    key={job.id}
                    job={job}
                    detail={conversations.details[job.id]}
                    busy={conversations.busy}
                    archived={showArchived}
                    cancelling={conversations.cancellingIds.has(job.id)}
                    onCancel={(jobId) => void conversations.cancel(jobId)}
                    onRate={(jobId, rating) => void conversations.rate(jobId, rating)}
                    document={conversationDocumentOf(job, conversations.selected?.jobs ?? [])}
                    stream={conversations.localStreams[job.id] ?? null}
                    onClipText={
                      onClip && selected
                        ? (text) => {
                            const current = conversations.details[job.id]?.job ?? job;
                            const executed = current.metadata['executedModel'];
                            const model =
                              typeof executed === 'string' && executed.trim()
                                ? executed
                                : current.model;
                            onClip({
                              conversationId: selected.id,
                              turnId: turn.id,
                              jobId: job.id,
                              threadTitle: selected.title,
                              question: turn.userMessage,
                              model: model ? current.provider + ' / ' + model : current.provider,
                              text,
                            });
                          }
                        : undefined
                    }
                    onContinue={(source) => {
                      // se reutiliza el mismo modelo: continuar con otro
                      // distinto es empezar una respuesta nueva
                      const target = conversations.machines.find(
                        (item) => item.id === source.targetMachineId,
                      );
                      if (
                        target === undefined ||
                        !target.enabled ||
                        !target.projects.includes(source.projectAlias) ||
                        (projectScope !== null && projectScope !== source.projectAlias) ||
                        !target.providers.includes(source.provider)
                      ) {
                        setContinuationError(
                          'El destino original de esta respuesta ya no está disponible en el proyecto seleccionado.',
                        );
                        return;
                      }
                      setFocusedId(null);
                      setContinuationError(null);
                      setMachineId(target.id);
                      setProjectAlias(source.projectAlias);
                      setProviderA(source.provider);
                      setModelA(source.model ?? '');
                      setCompare(false);
                      setMessage(continuationMessageFor(source));
                      setContinuesJobId(source.id);
                      setDestinationOpen(false);
                      window.requestAnimationFrame(() =>
                        window.document.getElementById('chat-message')?.focus(),
                      );
                    }}
                  />
                )}
              />
            )}
          </div>

          {canCompose && (
            <section className="chat-compose-area" aria-label="Enviar mensaje">
              {selected?.archivedAt != null ? (
                <div className="chat-archive-note">
                  <Icon name="archive" size={18} />
                  <span>Esta conversación está archivada.</span>
                  <button
                    type="button"
                    className="btn"
                    disabled={conversations.busy}
                    onClick={() => void moveConversation()}
                  >
                    Volver a Activas
                  </button>
                  {activeMemory !== null && (
                    <button type="button" className="btn" onClick={() => setDestinationOpen(true)}>
                      Ver memoria
                    </button>
                  )}
                </div>
              ) : (
                <div className="conversation-composer">
                  {continuesJobId !== null && (
                    <Notice tone="warn">
                      Este envío continúa una respuesta cortada. Luxy unirá los dos fragmentos.{' '}
                      <button className="btn btn--quiet" onClick={() => setContinuesJobId(null)}>
                        Enviar como mensaje normal
                      </button>
                    </Notice>
                  )}
                  <div className="chat-input-row">
                    <ButterflyPerch place="composer" scene={String(readerVisit)} ready={summary.configured && !conversations.loading}/>
                    <label className="chat-sr" htmlFor="chat-message">
                      Tu mensaje
                    </label>
                    <textarea
                      id="chat-message"
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key !== 'Enter' ||
                          !event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey ||
                          event.repeat ||
                          event.nativeEvent.isComposing ||
                          !canSend
                        )
                          return;
                        event.preventDefault();
                        void send();
                      }}
                      rows={2}
                      maxLength={MAX_CHAT_MESSAGE_LENGTH}
                      disabled={conversations.busy}
                      placeholder="Escribe un mensaje…"
                    />

                    <button
                      className="btn btn--primary"
                      disabled={!canSend}
                      aria-keyshortcuts="Control+Enter"
                      title="Enviar (Ctrl + Intro)"
                      onClick={() => void send()}
                    >
                      <Icon name="send" size={16} /> {compare ? 'Enviar a los dos' : 'Enviar'}
                    </button>
                  </div>
                  <div className="chat-composer-tools">
                    <button type="button" className="chat-compose-options" aria-haspopup="dialog"
                      onClick={() => setSourceReview({ scope: draftKey, excluded: reviews.initialExclusions(draftKey, sourcePlan?.layers ?? []), changed: false })}>
                      <Icon name="models" size={16} /> Antes de enviar
                      {excludedSourceIds.length > 0 && <small>· {excludedSourceIds.length} fuera</small>}
                    </button>
                    {selected === null && insertion && (
                      <button
                        type="button"
                        className="chat-compose-options"
                        onClick={() => setDestinationOpen(true)}
                      >
                        Recortes pendientes
                      </button>
                    )}
                    <button
                      type="button"
                      className="chat-compose-options"
                      aria-haspopup="dialog"
                      onClick={() => setDestinationOpen(true)}
                    >
                      <Icon name="settings" size={15} /> Opciones de envío
                    </button>
                    <span>
                      {[machine?.name, modelA || providerA, compare ? modelB || providerB : '']
                        .filter(Boolean)
                        .join(' · ') || 'Sin máquina seleccionada'}
                    </span>
                    {sameTarget && <span>Elige dos modelos distintos.</span>}
                  </div>
                </div>
              )}
            </section>
          )}
          {reviewing && sourcePlan && (
            <PromptSources mode="before" layers={sourcePlan.layers} promptText={sourcePlan.prompt}
              notice={needsFreshReview ? 'Este borrador necesita una revisión nueva porque se alcanzó el límite de revisiones de la sesión. Elige qué fuentes opcionales volver a incluir.' : reviewing.changed ? 'El contexto ha cambiado desde tu revisión. Comprueba las fuentes y cierra esta vista para poder enviar.' : 'Los cambios se aplican solo a este envío.'}
              onToggle={(id) => setSourceReview((value) => {
                if (value?.scope !== draftKey || !sourcePlan.layers.some((layer) => layer.id === id && layer.optional)) return value;
                const excluded = value.excluded.includes(id) ? value.excluded.filter((item) => item !== id) : [...value.excluded, id];
                return { ...value, excluded };
              })}
              onClose={() => {
                reviews.approve(draftKey, reviewing.excluded, sourcePlan.layers);
                setSourceReview(null);
              }} />
          )}
          {destinationOpen && (
            <StudioDialog
              className="chat-layer chat-settings-panel"
              labelledBy="chat-settings-title"
              initialFocus={settingsClose}
              onCancel={() => setDestinationOpen(false)}
            >
              <div className="chat-layer-head">
                <h2 id="chat-settings-title">
                  {showArchived ? 'Memoria del hilo' : 'Opciones de envío'}
                </h2>
                <button
                  type="button"
                  className="btn btn--quiet"
                  ref={settingsClose}
                  onClick={() => setDestinationOpen(false)}
                >
                  Cerrar
                </button>
              </div>
              {!showArchived && (
                <>
                  {selected === null && insertion !== null && (
                    <section className="chat-pending-insert">
                      <h3>Recortes pendientes</h3>
                      <p>
                        El borrador y estos recortes juntos superan el límite de{' '}
                        {MAX_CHAT_MESSAGE_LENGTH} caracteres.
                      </p>
                      <details>
                        <summary>Ver texto pendiente</summary>
                        <pre className="prewrap">{insertion}</pre>
                      </details>
                      <div className="row">
                        <button
                          type="button"
                          className="btn"
                          disabled={
                            message.length + (message ? 2 : 0) + insertion.length >
                            MAX_CHAT_MESSAGE_LENGTH
                          }
                          onClick={() => {
                            setInsertion(applyNewChatDraft(drafts, projectScope, draftKey));
                            refreshDraft((v) => v + 1);
                          }}
                        >
                          Añadir al borrador
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            leaveChatInsertion(drafts, projectScope);
                            setInsertion(null);
                          }}
                        >
                          Dejar en la mesa
                        </button>
                      </div>
                    </section>
                  )}
                  {conversations.machines.length === 0 && (
                    <Empty title="Sin máquinas disponibles">
                      Registra una máquina con el asistente y arranca su agente para enviar
                      mensajes.
                    </Empty>
                  )}
                  <div className="conversation-settings">
                    <Field label="Máquina">
                      <select
                        aria-label="Máquina"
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
                        aria-label="Proyecto"
                        value={projectAlias}
                        disabled={projectScope !== null}
                        onChange={(event) => {
                          setProjectAlias(event.target.value);
                          setContinuesJobId(null);
                        }}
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
                        onChange={(event) => {
                          setCompare(event.target.checked);
                          setContinuesJobId(null);
                        }}
                      />
                      Comparar dos modelos
                    </label>
                  </div>

                  {message.trim().length > 2 && recommendation !== null && (
                    <div className="conversation-recommendation">
                      <div>
                        <div className="silk">Recomendación de Luxy</div>
                        <strong>
                          {recommendation.provider}
                          {recommendation.model === null ? '' : ` / ${recommendation.model}`}
                        </strong>
                        <p>{recommendation.reason}</p>
                      </div>
                      <button
                        className="btn btn--quiet"
                        onClick={() => {
                          setContinuesJobId(null);
                          setProviderA(recommendation.provider);
                          setModelA(recommendation.model ?? '');
                        }}
                      >
                        Usar recomendación
                      </button>
                    </div>
                  )}

                  <div className="conversation-targets" data-columns={compare ? 2 : 1}>
                    <div>
                      <ProviderSelect
                        providers={providers}
                        value={providerA}
                        label={compare ? 'Proveedor A' : 'Proveedor'}
                        onChange={(next) => {
                          setProviderA(next);
                          setModelA('');
                          setContinuesJobId(null);
                        }}
                      />
                      <ProviderModelField
                        key={machineId + ':' + providerA}
                        catalog={catalogA}
                        label={compare ? 'Modelo A' : 'Modelo'}
                        value={modelA}
                        onChange={chooseModelA}
                        local={local}
                        allowCustom
                      />
                    </div>
                    {compare && (
                      <div>
                        <ProviderSelect
                          providers={providers}
                          value={providerB}
                          label="Proveedor B"
                          onChange={(next) => {
                            setProviderB(next);
                            setModelB('');
                            setContinuesJobId(null);
                          }}
                        />
                        <ProviderModelField
                          key={machineId + ':' + providerB}
                          catalog={catalogB}
                          label="Modelo B"
                          value={modelB}
                          onChange={setModelB}
                          local={local}
                          allowCustom
                        />
                      </div>
                    )}
                  </div>
                  {sameTarget && (
                    <Notice tone="warn">
                      Elige dos proveedores o modelos distintos para comparar.
                    </Notice>
                  )}
                  <RecallPicker
                    candidates={recallOptions}
                    selected={recall}
                    unloaded={unloadedRecall}
                    plan={sourcePlan?.recall ?? []}
                    suggestions={recallSuggestions}
                    warning={conversations.recallWarning}
                    disabled={conversations.busy}
                    onChange={conversations.setRecall}
                    onDismiss={conversations.dismissRecall}
                  />
                </>
              )}
              {activeMemory !== null && (
                <details className="chat-memory">
                  <summary>Memoria de esta conversación</summary>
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
                    Luxy guarda este resumen con el trabajo y lo reenvía en el siguiente turno. De
                    otras conversaciones solo recuerda las que elijas al enviar.
                  </p>
                </details>
              )}
            </StudioDialog>
          )}
        </section>
      </div>
      {selected !== null && deleteId === selected.id && (
        <MoveToTrashDialog
          title={selected.title}
          busy={conversations.busy}
          error={conversations.error}
          running={selected.jobs.some(isConversationRunning)}
          onClose={() => setDeleteId(null)}
          onMove={() => void deleteSelected()}
          access={trashAccess}
        />
      )}
    </div>
  );
}
