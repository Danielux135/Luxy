import type { PrivateConversation, VaultController } from '../../useVault.js';
import { groupConversationsByCharacter } from '../../vault-conversation-groups.js';

export const LIBRARY_PAGE_SIZE = 12;

export const FILE_TYPES = { all: 'Todos', image: 'Imágenes', video: 'Vídeos', other: 'Otros archivos' } as const;

export function browsePrivateFiles(media: VaultController['media'], type: keyof typeof FILE_TYPES, query: string) {
  const words = searchable(query).split(/\s+/u).filter(Boolean);
  return media.filter((item) => {
    const family = item.mimeType.split('/')[0];
    const kind = family === 'image' || family === 'video' ? family : 'other';
    return (type === 'all' || type === kind) &&
      words.every((word) => searchable([item.displayName, item.caption, item.mimeType].join(' ')).includes(word));
  });
}

function searchable(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
}

/** el índice sólo conoce las cabeceras ya descifradas, nunca los mensajes ni los adjuntos */
export function indexPrivateLibrary(conversations: readonly PrivateConversation[]) {
  const groups = groupConversationsByCharacter(conversations);
  const shelves = groups.map(({ characterId, label, conversations: entries }) => ({
    id: characterId ?? 'no:character',
    label,
    count: entries.length,
  }));
  const entries = groups.flatMap((group) => group.conversations.map((conversation) => ({
    conversation,
    shelf: group.characterId ?? 'no:character',
    label: group.label,
    searchable: searchable(group.label + ' ' + conversation.title),
  }))).sort((a, b) => b.conversation.updatedAt.localeCompare(a.conversation.updatedAt));
  return { shelves, entries };
}

export function browsePrivateLibrary(index: ReturnType<typeof indexPrivateLibrary>, shelf: string, query: string, requestedPage: number) {
  const activeShelf = index.shelves.some((entry) => entry.id === shelf) ? shelf : '';
  const words = searchable(query).split(/\s+/u).filter(Boolean);
  const matches = index.entries.filter((item) =>
    (!activeShelf || item.shelf === activeShelf) && words.every((word) => item.searchable.includes(word)));
  const pages = Math.max(1, Math.ceil(matches.length / LIBRARY_PAGE_SIZE));
  const page = Math.max(1, Math.min(requestedPage, pages));
  return { activeShelf, page, pages, count: matches.length, entries: matches.slice((page - 1) * LIBRARY_PAGE_SIZE, page * LIBRARY_PAGE_SIZE) };
}
