import { clipAtWord, type StudioJob, type ProjectConfig } from '@luxy/shared';
import {
  groupConversations,
  groupConversationTurns,
  normalizedSearchText,
} from './conversation.js';
import {
  islandSettingsLocation,
  searchSections,
  type desktopSections,
  type DesktopLocation,
} from './desktop-navigation.js';

type Icon = (typeof desktopSections)[number]['icon'] | 'plus' | 'edit';
export interface WorkspaceHit {
  key: string;
  label: string;
  detail: string;
  kind: 'Acción' | 'Espacio' | 'Proyecto' | 'Hilo' | 'Pregunta' | 'Trabajo';
  icon: Icon;
  target: DesktopLocation;
  preview?: { context: string; source: string; excerpt: string };
  group?: string;
}

interface SearchEntry {
  hit: WorkspaceHit;
  title: string;
  terms: string;
  excerptBody: string;
  answers: { text: string; terms: string; model: string }[];
}

const actions: WorkspaceHit[] = [
  {
    key: 'island-settings',
    label: 'Ajustes de la isla',
    detail: 'Cambiar la visibilidad y posición de la isla flotante o consultar su atajo',
    kind: 'Acción',
    icon: 'settings',
    target: islandSettingsLocation,
  },
  {
    key: 'compose',
    label: 'Escribir un mensaje',
    detail: 'Abrir el borrador de una conversación nueva',
    kind: 'Acción',
    icon: 'edit',
    target: { section: 'conversaciones', projectScope: null, recordId: null, intent: 'compose' },
  },
  {
    key: 'task',
    label: 'Preparar una tarea',
    detail: 'Elegir proyecto, equipo y modelo',
    kind: 'Acción',
    icon: 'plus',
    target: { section: 'trabajos', projectScope: null, recordId: null, intent: 'compose' },
  },
  {
    key: 'archive',
    label: 'Abrir conversaciones archivadas',
    detail: 'Leer o restaurar un hilo de Studio',
    kind: 'Acción',
    icon: 'chat',
    target: { section: 'conversaciones', projectScope: null, recordId: null, intent: 'archive' },
  },
  {
    key: 'trash',
    label: 'Abrir la papelera privada',
    detail: 'Recuperar un elemento borrado en los últimos siete días',
    kind: 'Acción',
    icon: 'lock',
    target: { section: 'privado', projectScope: null, recordId: null, intent: 'trash' },
  },
];

/** sólo se construye con el historial que el gateway ya entrega a Studio */
export function indexWorkspace(
  jobs: StudioJob[],
  projects: Record<string, ProjectConfig>,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  function add(
    hit: WorkspaceHit,
    extra = '',
    answers: SearchEntry['answers'] = [],
    excerptBody = '',
  ): void {
    entries.push({
      hit,
      title: normalizedSearchText(hit.label),
      terms: normalizedSearchText(hit.label + ' ' + extra),
      answers,
      excerptBody,
    });
  }
  for (const [alias, project] of Object.entries(projects)) {
    add(
      {
        key: 'project-' + alias,
        kind: 'Proyecto',
        icon: 'folder',
        label: project.displayName || alias,
        detail: 'Abrir los trabajos de ' + alias,
        preview: {
          context: alias,
          source: 'Tecnologías registradas',
          excerpt: (project.stack ?? []).join(', ') || 'Sin tecnologías registradas.',
        },
        target: { section: 'trabajos', projectScope: alias, recordId: null },
      },
      [alias, ...(project.stack ?? [])].join(' '),
    );
  }
  for (const thread of groupConversations(jobs)) {
    const turns = groupConversationTurns(thread.jobs);
    const last = turns.at(-1);
    const alias = thread.jobs.at(-1)?.projectAlias;
    const project = alias ? 'Proyecto ' + alias : '';

    const target = { section: 'conversaciones', projectScope: null, recordId: thread.id } as const;
    const folder = thread.archivedAt ? 'Archivadas' : 'Activas';
    add({
      key: 'chat-' + thread.id,
      kind: 'Hilo',
      icon: 'chat',
      label: thread.title,
      detail: folder,
      target,
      preview: {
        context: [project, folder].filter(Boolean).join(' · '),
        source: 'Última pregunta',
        excerpt: clipAtWord(last?.userMessage ?? thread.title, 380),
      },
    });
    for (const turn of turns.reverse()) {
      const answers = turn.jobs.flatMap((job) =>
        job.resultSummary
          ? [
              {
                text: job.resultSummary,
                terms: normalizedSearchText(job.resultSummary),
                model: job.model ?? job.provider,
              },
            ]
          : [],
      );
      add(
        {
          key: 'turn-' + thread.id + '/' + turn.id,
          kind: 'Pregunta',
          icon: 'chat',
          label: clipAtWord(turn.userMessage, 96),
          detail: thread.title + ' · ' + folder,
          target: { ...target, turnId: turn.id },
          preview: {
            context: [thread.title, project, folder].filter(Boolean).join(' · '),
            source: 'Pregunta guardada',
            excerpt: clipAtWord(turn.userMessage, 380),
          },
        },
        turn.userMessage,
        answers,
        turn.userMessage,
      );
    }
  }
  for (const job of jobs) {
    const mode = job.metadata['studioMode'];
    if (mode !== undefined && mode !== null && mode !== 'task') continue;
    add(
      {
        key: 'job-' + job.id,
        label: clipAtWord(job.prompt, 96) || job.shortId,
        detail: job.shortId + ' · ' + job.projectAlias,
        kind: 'Trabajo',
        icon: 'tasks',
        preview: {
          context: 'Proyecto ' + job.projectAlias + ' · ' + job.shortId,
          source: 'Petición guardada',
          excerpt: clipAtWord(job.prompt, 380),
        },
        target: { section: 'trabajos', projectScope: null, recordId: job.id },
      },
      [job.shortId, job.prompt, job.projectAlias].join(' '),
      [],
      job.prompt,
    );
  }
  return entries;
}

function answerExcerpt(text: string, words: string[]): string {
  const parts = text.trim().split(/\s+/);
  const index = parts.findIndex((word) =>
    words.some((needle) => normalizedSearchText(word).includes(needle)),
  );
  const start = Math.max(0, index - 4);
  return (start ? '… ' : '') + clipAtWord(parts.slice(start).join(' '), 380);
}

export const finderScopes = [
  ['all', 'Todo Luxy'],
  ['navigation', 'Acciones y espacios'],
  ['chats', 'Conversaciones'],
  ['work', 'Proyectos y trabajos'],
] as const;
export type FinderScope = (typeof finderScopes)[number][0];

export function workspaceHits(
  query: string,
  entries: SearchEntry[],
  scope: FinderScope = 'all',
): WorkspaceHit[] {
  const search = normalizedSearchText(query);
  const words = search.split(' ');
  const matches = (value: string): boolean => words.every((word) => value.includes(word));
  const shortcuts = actions.filter((action) =>
    matches(normalizedSearchText(action.label + ' ' + action.detail)),
  );
  const sections: WorkspaceHit[] = searchSections(search).map((section) => ({
    key: section.id,
    label: section.label,
    detail: section.detail,
    kind: 'Espacio',
    icon: section.icon,
    group: section.group,
    target: { section: section.id, projectScope: null, recordId: null },
  }));
  const navigation = [...shortcuts, ...sections];
  if (scope === 'navigation' || (!search && scope === 'all')) return navigation;
  const accepts = (hit: WorkspaceHit): boolean =>
    scope === 'all' ||
    (scope === 'chats'
      ? hit.kind === 'Pregunta' || hit.kind === 'Hilo'
      : hit.kind === 'Proyecto' || hit.kind === 'Trabajo');
  if (!search) return entries.map((entry) => entry.hit).filter(accepts);
  const content: { hit: WorkspaceHit; score: number }[] = [];
  for (const { hit, title, terms, answers, excerptBody } of entries) {
    if (!accepts(hit)) continue;
    if (matches(terms)) {
      const found =
        hit.preview && excerptBody
          ? { ...hit, preview: { ...hit.preview, excerpt: answerExcerpt(excerptBody, words) } }
          : hit;
      content.push({ hit: found, score: title === search ? 0 : title.startsWith(search) ? 1 : 2 });
      continue;
    }
    const answer = answers.find((item) => matches(item.terms));
    if (answer) {
      const excerpt = answerExcerpt(answer.text, words);
      content.push({
        score: 3,
        hit: {
          ...hit,
          detail: hit.detail + ' · ' + answer.model + ' · ' + excerpt,
          preview: {
            context: hit.preview?.context ?? hit.detail,
            source: 'Respuesta de ' + answer.model,
            excerpt,
          },
        },
      });
    }
  }
  return [
    ...(scope === 'all' ? [...sections, ...shortcuts] : []),
    ...content.sort((a, b) => a.score - b.score).map((item) => item.hit),
  ];
}

export function finderMarks(text: string, query: string): { text: string; match: boolean }[] {
  const terms = normalizedSearchText(query).split(' ').filter(Boolean);
  if (!terms.length) return [{ text, match: false }];
  return text
    .split(/(\s+)/u)
    .filter(Boolean)
    .map((part) => ({
      text: part,
      match: terms.some((term) => normalizedSearchText(part).includes(term)),
    }));
}
