import { describe, expect, it } from 'vitest';
import type { PrivateConversation, PrivateMediaItem } from '../../useVault.js';
import { browsePrivateFiles, browsePrivateLibrary, indexPrivateLibrary, LIBRARY_PAGE_SIZE } from './private-library.js';

const original: PrivateConversation = {
  conversationId: 'first', title: 'Visita al faro', turns: 3, updatedAt: '2026-01-05T09:00:00Z',
  characterId: 'person-a', characterLabel: 'Ágata',
};

describe('biblioteca de conversaciones privadas', () => {
  const index = indexPrivateLibrary([
    original,
    { ...original, conversationId: 'second', characterLabel: null, title: 'Lluvia' },
    { ...original, conversationId: 'third', characterId: null, characterLabel: null, title: 'Amanecer' },
  ]);
  it('busca las palabras del título y del personaje aunque se mezclen o falten tildes', () => {
    const result = browsePrivateLibrary(index, '', ' FARO   agata ', 1);
    expect(result.entries.map((item) => item.conversation.conversationId)).toEqual(['first']);
    expect(browsePrivateLibrary(index, '', 'agata', 1).count).toBe(2);
    expect(browsePrivateLibrary(index, 'person-a', 'amanecer', 1).count).toBe(0);
    expect(browsePrivateLibrary(index, '', 'sin personaje', 1).count).toBe(1);
  });
  it('recupera el índice completo cuando desaparece un estante', () => {
    const result = browsePrivateLibrary(index, 'deleted', '', 1);
    expect(result.activeShelf).toBe('');
    expect(result.count).toBe(3);
  });
  it('pagina después de filtrar y vuelve a una página existente tras borrar', () => {
    const rows = Array.from({ length: LIBRARY_PAGE_SIZE + 1 }, (_, i) => ({
      ...original, conversationId: String(i), title: i === LIBRARY_PAGE_SIZE ? 'Única' : 'Otra',
    }));
    expect(browsePrivateLibrary(indexPrivateLibrary(rows), '', '', 2).entries).toHaveLength(1);
    const match = browsePrivateLibrary(indexPrivateLibrary(rows), '', 'unica', 2);
    expect(match.page).toBe(1);
    expect(match.entries[0]?.conversation.title).toBe('Única');
    expect(browsePrivateLibrary(indexPrivateLibrary(rows.slice(1)), '', '', 2).page).toBe(1);
  });
  it('filtra archivos por tipo, nombre y pie usando sólo las cabeceras', () => {
    const photo: PrivateMediaItem = { mediaId: 'pic', mimeType: 'image/webp', displayName: null, caption: 'Río azul',
      hasThumbnail: false, previewable: true, prompt: null, model: null, attemptId: null };
    const video = { ...photo, mediaId: 'clip', mimeType: 'video/mp4', displayName: 'Río.mp4', caption: null };
    const pdf = { ...photo, mediaId: 'doc', mimeType: 'application/pdf', displayName: 'Libro', caption: null };
    expect(browsePrivateFiles([video, photo, pdf], 'image', 'rio')).toEqual([photo]);
    expect(browsePrivateFiles([video, photo, pdf], 'all', 'rio')).toEqual([video, photo]);
    expect(browsePrivateFiles([video, photo, pdf], 'other', 'pdf')).toEqual([pdf]);
    expect(browsePrivateFiles([photo], 'video', '')).toEqual([]);
  });
});
