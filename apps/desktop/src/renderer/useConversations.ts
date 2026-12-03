// segundo corte vertical: conversaciones persistentes sobre la cola real.
import { useStudioMachines } from './provider-catalog.js';
import { useButterflyJobs } from './butterfly/use-butterfly-jobs.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PromptPart, ProviderId, StudioJob, StudioJobEvent, StudioMachine } from '@luxy/shared';
import {
  CONVERSATION_OPTIONS_TTL_MS,
  STUDIO_LIBRARY_LIMIT,
  activeJobsAreLocal,
  composeConversationPrompt,
  conversationDetailsToFetch,
  activeJobsAwaitPerson,
  conversationPollDelayMs,
  conversationTitleFrom,
  groupConversations,
  isConversationRunning,
  parseConversationMetadata,
  recallToStore,
  reduceLocalJobStream,
  storedConversationRecall,
  type ConversationSummary,
  type LocalJobStreams,
} from './conversation.js';
import { historyNeedsScopeFallback, jobsForProject } from './project-context.js';
import { saveStudioReceipt } from './studio-source-receipt.js';
import { initialLibrarySelection, type LibraryLocation } from './conversation-library.js';

type CreateStudioJob = typeof window.luxy.createStudioJob;
type ConversationJobFields = Omit<Parameters<CreateStudioJob>[0], 'provider' | 'model' | 'prompt' | 'comparisonIndex'>;

/** los dos destinos de una comparación comparten exactamente el contexto que se revisó. */
export function queueConversationTurn(
  create: CreateStudioJob,
  request: Pick<SendConversationRequest, 'targets' | 'expectedPrompt'>,
  fields: ConversationJobFields,
  prompt: string,
): Promise<Awaited<ReturnType<CreateStudioJob>>[]> | null {
  if (request.expectedPrompt !== undefined && request.expectedPrompt !== prompt) return null;
  return Promise.all(request.targets.map((target, comparisonIndex) =>
    create({ ...fields, ...target, comparisonIndex, prompt }),
  ));
}

export interface ConversationDetail {
  job: StudioJob;
  events: StudioJobEvent[];
}

export interface ConversationTarget {
  provider: ProviderId;
  model: string | null;
}

export interface SendConversationRequest {
  machineId: string;
  projectAlias: string;
  message: string;
  targets: ConversationTarget[];
  /** trabajo cuya respuesta cortada continua este turno */
  continuesJobId?: string | null;
  /** otras conversaciones del proyecto que este turno recuerda, elegidas a mano */
  recall?: string[];
  /** elegidas que no estan cargadas: no entran en el prompt, pero no se borran */
  keepRecall?: string[];
  excludedSourceIds?: readonly string[];
  clipParts?: readonly PromptPart[];
  expectedPrompt?: string;
}

/** una continuación enlazada sólo puede volver a su proyecto, máquina y modelo originales */
export function matchesContinuation(
  source: StudioJob | null, request: Pick<SendConversationRequest, 'machineId' | 'projectAlias' | 'targets'>,
): boolean {
  const [target] = request.targets;
  return source !== null && target !== undefined && request.targets.length === 1 &&
    source.targetMachineId === request.machineId && source.projectAlias === request.projectAlias &&
    source.provider === target.provider && source.model === target.model;
}

// clave de la eleccion de una conversacion que todavia no existe
const DRAFT_RECALL_KEY = '';

type ReaderSelection =
  | { kind: 'open'; id: string }
  | { kind: 'initial' | 'draft' | 'unavailable'; id: null };

const MISSING_SELECTION = 'La conversación abierta ya no está en el historial disponible. Elige otra o pulsa «Nueva conversación» para escribir.';

export function selectionAfterHistory(
  current: ReaderSelection, items: ConversationSummary[], initial: LibraryLocation | null,
  requestedId: string | null = null,
): ReaderSelection {
  if (current.kind === 'open' && !items.some((item) => item.id === current.id)) {
    return { kind: 'unavailable', id: null };
  }
  if (current.kind !== 'initial') return current;
  if (requestedId !== null) {
    // un enlace de Inicio apunta a un hilo concreto, incluso si acaba de salir del historial
    return items.some((item) => item.id === requestedId)
      ? { kind: 'open', id: requestedId }
      : { kind: 'unavailable', id: null };
  }
  const id = initialLibrarySelection(items, initial);
  return id === null ? current : { kind: 'open', id };
}

export function canSendToReader(rendered: ReaderSelection, current: ReaderSelection): boolean {
  // dos borradores distintos también tienen el mismo id nulo
  return rendered === current && current.kind !== 'unavailable';
}

export interface ConversationLibraryUpdate {
  title?: string;
  archived?: boolean;
}

export function replaceConversationJob(jobs: StudioJob[], updated: StudioJob): StudioJob[] {
  return jobs.map((job) => (job.id === updated.id ? updated : job));
}

export function replaceConversationDetail(
  details: Record<string, ConversationDetail>,
  updated: StudioJob,
): Record<string, ConversationDetail> {
  const current = details[updated.id];
  return current === undefined
    ? details
    : { ...details, [updated.id]: { ...current, job: updated } };
}

export function useConversations(
  projectScope: string | null = null,
  initialLocation: LibraryLocation | null = null,
  requestedId: string | null = null,
): {
  machines: StudioMachine[];
  conversations: ConversationSummary[];
  history: StudioJob[];
  selected: ConversationSummary | null;
  unavailable: boolean;
  details: Record<string, ConversationDetail>;
  /** streaming en vivo publicado por el agente de esta maquina */
  localStreams: LocalJobStreams;
  loading: boolean;
  busy: boolean;
  cancellingIds: ReadonlySet<string>;
  error: string | null;
  scopeFallback: boolean;
  /** conversaciones que la seleccionada (o la nueva) eligio recordar */
  recall: string[];
  setRecall: (conversationIds: string[]) => void;
  /** sugerencias rechazadas en la seleccionada (o la nueva) */
  dismissedRecall: string[];
  dismissRecall: (conversationId: string) => void;
  /** aviso de que el gateway desplegado no guarda la eleccion */
  recallWarning: string | null;
  select: (conversationId: string) => void;
  startNew: () => void;
  send: (request: SendConversationRequest) => Promise<boolean>;
  cancel: (jobId: string) => Promise<void>;
  rate: (jobId: string, rating: 'helpful' | 'not_helpful') => Promise<void>;
  updateConversation: (
    conversationId: string,
    update: ConversationLibraryUpdate,
  ) => Promise<boolean>;
  reload: () => Promise<void>;
  deleteConversation: (conversationId: string) => Promise<boolean>;
} {
  const [announced, setMachines] = useState<StudioMachine[]>([]);
  const machines = useStudioMachines(announced);
  const [jobs, setJobs] = useState<StudioJob[]>([]);
  useButterflyJobs(jobs);
  const [selection, setSelection] = useState<ReaderSelection>({ kind: 'initial', id: null });
  const selectedId = selection.id;
  const [details, setDetails] = useState<Record<string, ConversationDetail>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cancellingIds, setCancellingIds] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const libraryRevision = useRef(0);
  const [scopeFallback, setScopeFallback] = useState(false);
  const jobsRef = useRef<StudioJob[]>([]);
  const selectionRef = useRef(selection);
  const choose = useCallback((next: ReaderSelection): void => {
    selectionRef.current = next;
    setSelection(next);
  }, []);
  const refreshingRef = useRef(false);
  const detailsRef = useRef<Record<string, ConversationDetail>>({});
  const activeJobsRef = useRef(false);
  /** todo lo activo espera a una persona: nada cambia hasta que decida */
  const awaitingPersonRef = useRef(false);
  const optionsAtRef = useRef(0);
  const machinesRef = useRef<StudioMachine[] | null>(null);
  // recarga inmediata y reprograma el ritmo; la rellena el bucle de sondeo
  const wakeRef = useRef<() => void>(() => {});
  const [localStreams, setLocalStreams] = useState<LocalJobStreams>({});
  const localStreamsRef = useRef<LocalJobStreams>({});
  const localOnlyRef = useRef(false);

  const conversations = useMemo(() => groupConversations(jobs), [jobs]);
  const selected = conversations.find((item) => item.id === selectedId) ?? null;

  // la eleccion de cada conversacion mientras esta pagina siga abierta. La
  // guardada viaja con los turnos; esto cubre el rato entre elegir y que el
  // turno vuelva guardado, y la conversacion nueva que aun no tiene id. Un
  // gateway que no conoce `conversationRecall` lo descarta: entonces la
  // eleccion dura solo hasta salir de la pagina, y `recallWarning` lo dice
  const [recallSelections, setRecallSelections] = useState<Record<string, string[]>>({});
  const [dismissals, setDismissals] = useState<Record<string, string[]>>({});
  const [recallWarning, setRecallWarning] = useState<string | null>(null);
  const recallKey = selectedId ?? DRAFT_RECALL_KEY;
  const recall = useMemo(
    () =>
      recallSelections[recallKey] ??
      (selected === null ? [] : storedConversationRecall(selected.jobs)),
    [recallKey, recallSelections, selected],
  );
  const setRecall = useCallback(
    (conversationIds: string[]): void => {
      setRecallSelections((current) => ({ ...current, [recallKey]: conversationIds }));
    },
    [recallKey],
  );
  // un «No» vale para toda la sesion de esa conversacion, tambien despues de
  // que la nueva reciba su id al enviar el primer turno
  const dismissedRecall = useMemo(() => dismissals[recallKey] ?? [], [dismissals, recallKey]);
  const dismissRecall = useCallback(
    (conversationId: string): void => {
      setDismissals((current) => ({
        ...current,
        [recallKey]: [...(current[recallKey] ?? []), conversationId],
      }));
    },
    [recallKey],
  );

  const reload = useCallback(async (): Promise<void> => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    const revision = libraryRevision.current;
    try {
      // las maquinas y los proyectos no cambian cada segundo: pedirlos en cada
      // vuelta era una peticion de cada cuatro sin ninguna informacion nueva
      const optionsAreStale =
        Date.now() - optionsAtRef.current >= CONVERSATION_OPTIONS_TTL_MS ||
        machinesRef.current === null;
      const [options, history] = await Promise.all([
        optionsAreStale ? window.luxy.getStudioOptions() : Promise.resolve(null),
        window.luxy.listStudioJobs({
          limit: STUDIO_LIBRARY_LIMIT,
          ...(projectScope === null ? {} : { projectAlias: projectScope }),
        }),
      ]);
      if (revision !== libraryRevision.current) return;
      if (options !== null && !options.ok) {
        setError(options.error);
        return;
      }
      if (!history.ok) {
        setError(history.error);
        return;
      }
      if (options !== null && options.ok) {
        optionsAtRef.current = Date.now();
        machinesRef.current = options.value.machines;
      }

      const visibleJobs = jobsForProject(history.value.jobs, projectScope);
      setScopeFallback(historyNeedsScopeFallback(history.value.jobs, projectScope));
      const conversationJobs = visibleJobs.filter((job) => parseConversationMetadata(job) !== null);
      const grouped = groupConversations(conversationJobs);
      const nextSelection = selectionAfterHistory(selectionRef.current, grouped, initialLocation, requestedId);
      if (nextSelection !== selectionRef.current) choose(nextSelection);
      const activeId = nextSelection.id;

      if (machinesRef.current !== null) setMachines(machinesRef.current);
      setJobs(conversationJobs);
      jobsRef.current = conversationJobs;
      setError(null);

      if (activeId === null) {
        activeJobsRef.current = false;
        awaitingPersonRef.current = false;
        detailsRef.current = {};
        setDetails({});
        return;
      }

      const visible = conversationJobs
        .filter((job) => parseConversationMetadata(job)?.conversationId === activeId)
        .slice(-20);
      activeJobsRef.current = visible.some(isConversationRunning);
      awaitingPersonRef.current = activeJobsAwaitPerson(visible);
      localOnlyRef.current = activeJobsAreLocal(visible, localStreamsRef.current);

      // solo se piden los detalles que pueden haber cambiado. Los demas ya
      // estan en cache y volver a pedirlos no aporta nada.
      const pending = conversationDetailsToFetch(visible, detailsRef.current);
      const loaded = await Promise.all(
        pending.map(async (job) => ({
          jobId: job.id,
          result: await window.luxy.getStudioJob(job.id),
        })),
      );

      if (revision !== libraryRevision.current || nextSelection !== selectionRef.current) return;
      const next: Record<string, ConversationDetail> = {};
      for (const job of visible) {
        const previous = detailsRef.current[job.id];
        if (previous !== undefined) next[job.id] = previous;
      }
      for (const item of loaded) {
        if (item.result.ok) next[item.jobId] = item.result.value;
      }
      detailsRef.current = next;
      setDetails(next);
    } finally {
      refreshingRef.current = false;
    }
  }, [projectScope, initialLocation, requestedId, choose]);

  useEffect(() => {
    let active = true;
    let timer = 0;

    const schedule = (): void => {
      window.clearTimeout(timer);
      if (!active) return;
      const delay = conversationPollDelayMs({
        hasActiveJob: activeJobsRef.current,
        hidden: document.visibilityState === 'hidden',
        streamedLocally: localOnlyRef.current,
        awaitingPerson: awaitingPersonRef.current,
      });
      timer = window.setTimeout(() => {
        void reload().finally(schedule);
      }, delay);
    };

    // enviar o detener cambia lo que hay que mirar: el ritmo se recalcula ya,
    // sin esperar a que venza el temporizador lento. No recarga: quien llama
    // acaba de hacerlo.
    wakeRef.current = schedule;

    // al volver a la ventana se refresca ya: nadie espera un minuto mirando
    // una pantalla vieja
    const onVisible = (): void => {
      if (!active || document.visibilityState !== 'visible') return;
      window.clearTimeout(timer);
      void reload().finally(schedule);
    };
    document.addEventListener('visibilitychange', onVisible);

    void reload()
      .finally(() => {
        if (active) setLoading(false);
      })
      .finally(schedule);

    return () => {
      active = false;
      wakeRef.current = () => {};
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reload]);

  // el agente de esta maquina corre dentro de Studio y publica lo que escribe.
  // Escucharlo evita preguntarle a Supabase por algo que ya tenemos aqui, y
  // convierte el final de un trabajo en una recarga dirigida en vez de un
  // sondeo a ciegas (`P0.9`).
  useEffect(() => {
    const unsubscribe = window.luxy.onAgentEvent((event) => {
      const next = reduceLocalJobStream(localStreamsRef.current, event);
      if (next !== localStreamsRef.current) {
        localStreamsRef.current = next;
        setLocalStreams(next);
      }

      if (
        event.type === 'job.claimed' ||
        event.type === 'job.completed' ||
        event.type === 'job.failed' ||
        event.type === 'job.cancelled'
      ) {
        // el evento dice que algo cambio; lo que quedo guardado se lee del
        // trabajo persistido, que sigue siendo la fuente de verdad
        void reload().finally(() => wakeRef.current());
      }
    });
    return unsubscribe;
  }, [reload]);

  const select = useCallback(
    (conversationId: string): void => {
      setDeleteError(null);
      choose({ kind: 'open', id: conversationId });
      detailsRef.current = {};
      setDetails({});
      void reload();
    },
    [reload, choose],
  );

  const startNew = useCallback((): void => {
    setDeleteError(null);
    choose({ kind: 'draft', id: null });
    detailsRef.current = {};
    setDetails({});
    setError(null);
    // una conversacion nueva no recuerda nada hasta que se elija
    setRecallSelections((current) => ({ ...current, [DRAFT_RECALL_KEY]: [] }));
    setDismissals((current) => ({ ...current, [DRAFT_RECALL_KEY]: [] }));
  }, [choose]);

  const send = useCallback(
    async (request: SendConversationRequest): Promise<boolean> => {
      if (request.targets.length < 1 || request.targets.length > 2) return false;
      if (!canSendToReader(selection, selectionRef.current)) {
        setError('El destinatario del mensaje ha cambiado. Revisa la conversación antes de enviarlo.');
        return false;
      }
      setBusy(true);
      setError(null);
      try {
        const existingId = selection.id;
        const conversationId = existingId ?? crypto.randomUUID();
        const turnId = crypto.randomUUID();
        const existingJobs = jobsRef.current.filter(
          (job) => parseConversationMetadata(job)?.conversationId === conversationId,
        );
        if (existingId !== null && existingJobs.length === 0) {
          choose({ kind: 'unavailable', id: null });
          return false;
        }
        const existingTitle = groupConversations(existingJobs)[0]?.title ?? null;
        const title = existingTitle ?? conversationTitleFrom(request.message);
        const projectJobs = jobsRef.current.filter(
          (job) => job.projectAlias === request.projectAlias,
        );
        // continuar solo tiene sentido dentro de la misma conversacion: el
        // parcial que se le enseña al modelo sale del trabajo enlazado, no de
        // lo que hubiera en pantalla.
        const continued =
          request.continuesJobId == null
            ? null
            : (existingJobs.find((job) => job.id === request.continuesJobId) ?? null);
        if (request.continuesJobId != null && !matchesContinuation(continued, request)) {
          setError('Para continuar, elige la máquina, el proyecto y el modelo de la respuesta original, o envía un mensaje normal.');
          return false;
        }
        const recall = request.recall ?? [];
        const stored = recallToStore(recall, request.keepRecall ?? [], conversationId);
        const plan = composeConversationPrompt(
          existingJobs,
          request.message,
          projectJobs,
          continued?.resultSummary ?? null,
          recall,
          request.excludedSourceIds,
          request.clipParts,
        );
        const pending = queueConversationTurn(window.luxy.createStudioJob, request, {
          targetMachineId: request.machineId, projectAlias: request.projectAlias,
          priority: 0, mode: 'conversation', conversationId, conversationTurnId: turnId,
          conversationTitle: title, conversationUserMessage: request.message.trim(),
          ...(continued === null ? {} : { continuesJobId: continued.id }),
          ...(stored.length === 0 ? {} : { conversationRecall: stored }),
        }, plan.prompt);
        if (pending === null) {
          setError('El contexto del hilo ha cambiado. Revisa sus fuentes antes de volver a enviar.');
          return false;
        }
        const results = await pending;
        const failures = results.filter((result) => !result.ok);
        if (failures.length > 0) {
          setError(
            failures
              .map((result) => (result.ok ? '' : result.error))
              .filter((message) => message.length > 0)
              .join(' · '),
          );
        }
        if (failures.length === results.length) return false;

        // la eleccion y los rechazos pasan a ser los de esta conversacion,
        // exista o no todavia
        setRecallSelections((current) => ({
          ...current,
          [DRAFT_RECALL_KEY]: [],
          [conversationId]: stored,
        }));
        if (existingId === null) {
          setDismissals((current) => ({
            ...current,
            [DRAFT_RECALL_KEY]: [],
            [conversationId]: current[DRAFT_RECALL_KEY] ?? [],
          }));
        }
        // un gateway que no conoce `conversationRecall` lo descarta sin error:
        // la eleccion vale para este turno, pero no se guarda con la conversacion
        const created = results.find(
          (result): result is Extract<typeof result, { ok: true }> => result.ok,
        );
        const storedByGateway = created?.value.job.metadata['conversationRecall'];
        if (stored.length > 0 && !Array.isArray(storedByGateway)) {
          setRecallWarning(
            'El gateway desplegado todavía no guarda qué conversaciones recordar: la elección vale ' +
              'mientras esta página siga abierta. Se arregla desplegándolo (LA-075).',
          );
        }
        // el historial de un sondeo ya en vuelo puede ser anterior a la creación del primer turno
        libraryRevision.current += 1;
        const accepted = results.flatMap((result) => result.ok ? [result.value.job] : []);
        const receipts = await Promise.all(accepted.map((job) => saveStudioReceipt(job, plan)));
        if (receipts.includes(false)) {
          setRecallWarning('El envío se ha registrado. «¿Cómo sabe esto?» mostrará la petición íntegra cuando falte su desglose local.');
        }
        const knownJobs = new Map(jobsRef.current.map((job) => [job.id, job]));
        for (const job of accepted) if (!knownJobs.has(job.id)) knownJobs.set(job.id, job);
        jobsRef.current = [...knownJobs.values()];
        setJobs(jobsRef.current);
        if (selection === selectionRef.current) choose({ kind: 'open', id: conversationId });
        // hay una respuesta en marcha: el sondeo vuelve al ritmo rapido ya
        activeJobsRef.current = true;
        awaitingPersonRef.current = false;
        await reload();
        wakeRef.current();
        return failures.length === 0;
      } finally {
        setBusy(false);
      }
    },
    [reload, selection, choose],
  );

  const cancel = useCallback(
    async (jobId: string): Promise<void> => {
      setBusy(true);
      setCancellingIds((current) => new Set(current).add(jobId));
      setError(null);
      try {
        const result = await window.luxy.cancelStudioJob(jobId);
        if (!result.ok) {
          setError(result.error);
        } else {
          const completedAt = new Date().toISOString();
          const asCancelled = (job: StudioJob): StudioJob =>
            job.id === jobId ? { ...job, status: 'cancelled', completedAt } : job;
          setJobs((current) => {
            const next = current.map(asCancelled);
            jobsRef.current = next;
            return next;
          });
          setDetails((current) => {
            const detail = current[jobId];
            const next =
              detail === undefined
                ? current
                : { ...current, [jobId]: { ...detail, job: asCancelled(detail.job) } };
            // la cache es la que decide si hay que volver a pedir un detalle:
            // si se queda atras, el sondeo dejaria de refrescarlo
            detailsRef.current = next;
            return next;
          });
        }
        await reload();
        // ya no hay nada corriendo: el sondeo puede aflojar el ritmo
        wakeRef.current();
      } finally {
        setCancellingIds((current) => {
          const next = new Set(current);
          next.delete(jobId);
          return next;
        });
        setBusy(false);
      }
    },
    [reload],
  );

  const rate = useCallback(
    async (jobId: string, rating: 'helpful' | 'not_helpful'): Promise<void> => {
      setBusy(true);
      setError(null);
      try {
        const result = await window.luxy.rateStudioJob({ jobId, rating });
        if (!result.ok) {
          setError(result.error);
          return;
        }

        // El gateway ya devuelve la version persistida. Aplicarla directamente
        // evita que un sondeo concurrente se coma la recarga y exija otro clic.
        const updated = result.value.job;
        setJobs((current) => {
          const next = replaceConversationJob(current, updated);
          jobsRef.current = next;
          return next;
        });
        setDetails((current) => {
          const next = replaceConversationDetail(current, updated);
          detailsRef.current = next;
          return next;
        });
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const updateConversation = useCallback(
    async (conversationId: string, update: ConversationLibraryUpdate): Promise<boolean> => {
      const reader = selectionRef.current;
      if (reader.id !== conversationId) return false;
      const conversation = groupConversations(jobsRef.current).find(
        (item) => item.id === conversationId,
      );
      const latestJob = conversation?.jobs.at(-1);
      if (latestJob === undefined) return false;

      setBusy(true);
      setError(null);
      try {
        const result = await window.luxy.updateStudioConversation({
          jobId: latestJob.id,
          conversationId,
          ...(update.title === undefined ? {} : { title: update.title.trim() }),
          ...(update.archived === undefined ? {} : { archived: update.archived }),
        });
        if (!result.ok) {
          setError(result.error);
          return false;
        }

        libraryRevision.current += 1;
        const updated = result.value.job;
        setJobs((current) => {
          const next = replaceConversationJob(current, updated);
          jobsRef.current = next;
          return next;
        });
        setDetails((current) => {
          const next = replaceConversationDetail(current, updated);
          detailsRef.current = next;
          return next;
        });
        return reader === selectionRef.current;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const deleteConversation = useCallback(async (conversationId: string): Promise<boolean> => {
    const target = groupConversations(jobsRef.current).find((item) => item.id === conversationId);
    if (target === undefined || selectionRef.current.id !== conversationId) {
      setDeleteError('La selección ha cambiado. Vuelve a abrir la conversación.');
      return false;
    }
    if (target.jobs.some(isConversationRunning)) {
      setDeleteError('Espera a que terminen las respuestas en curso o detenlas antes de eliminar la conversación.');
      return false;
    }
    setBusy(true);
    setDeleteError(null);
    try {
      const result = await window.luxy.deleteStudioConversation({
        conversationId, confirmed: true, projectAlias: projectScope,
      });
      if (!result.ok) {
        setDeleteError(result.error);
        return false;
      }
      // un sondeo anterior al borrado puede seguir esperando el historial o los detalles
      libraryRevision.current += 1;
      const remaining = jobsRef.current.filter(
        (job) => parseConversationMetadata(job)?.conversationId !== conversationId,
      );
      jobsRef.current = remaining;
      setJobs(remaining);
      const remainingStreams = { ...localStreamsRef.current };
      for (const job of target.jobs) delete remainingStreams[job.id];
      localStreamsRef.current = remainingStreams;
      setLocalStreams(remainingStreams);
      if (selectionRef.current.id === conversationId) startNew();
      return true;
    } finally {
      setBusy(false);
    }
  }, [projectScope, startNew]);

  return {
    machines,
    conversations,
    history: jobs,
    selected,
    unavailable: selection.kind === 'unavailable',
    details,
    localStreams,
    loading,
    busy,
    cancellingIds,
    error: deleteError ?? (selection.kind === 'unavailable' ? MISSING_SELECTION : error),
    scopeFallback,
    recall,
    setRecall,
    dismissedRecall,
    dismissRecall,
    recallWarning,
    select,
    startNew,
    send,
    cancel,
    rate,
    updateConversation,
    deleteConversation,
    reload,
  };
}
