import { describe, expect, it } from 'vitest';
import {
  applyNewChatDraft,
  chatDraftKey,
  draftClipParts,
  editDraftClips,
  leaveChatInsertion,
  MAX_CHAT_MESSAGE_LENGTH,
  queueNewChatDraft,
} from './chat-draft-key.js';

describe('borradores públicos de Studio', () => {
  it('sigue los intervalos al editar alrededor pero no al borrar y volver a pegar el recorte', () => {
    const cache = new Map<string, string>([['draft', '🌲']]);
    queueNewChatDraft(cache, null, 'Azul', [{ kind: 'clip', start: 0, length: 4, ordinal: 1 }]);
    applyNewChatDraft(cache, null, 'draft');
    const replace = (text: string) => { editDraftClips(cache, 'draft', text); cache.set('draft', text); };
    replace('Nota: 🌲\n\nAzul');
    expect(draftClipParts(cache, 'draft', 'Nota: 🌲\n\nAzul')[0]?.start).toBe('Nota: 🌲\n\n'.length);
    expect(draftClipParts(cache, 'otro', 'Azul')).toEqual([]);
    replace('Nota: 🌲'); replace('Nota: 🌲\n\nAzul');
    expect(draftClipParts(cache, 'draft', 'Nota: 🌲\n\nAzul')).toEqual([]);
  });
  it('aísla por proyecto, conversación y conversación nueva sin ambigüedad', () => {
    expect(
      new Set([
        chatDraftKey('a', null),
        chatDraftKey('a', ''),
        chatDraftKey('a', 'b'),
        chatDraftKey('b', 'a'),
      ]).size,
    ).toBe(4);
  });
  it('conserva el texto y añade una sola vez incluso al volver a montar', () => {
    const cache = new Map<string, string>();
    const key = chatDraftKey('project', null);
    cache.set(key, 'Primero');
    expect(queueNewChatDraft(cache, null, 'Segundo')).toBe(true);
    expect(queueNewChatDraft(cache, null, 'Otro')).toBe(false);
    expect(applyNewChatDraft(cache, null, key)).toBeNull();
    expect(applyNewChatDraft(cache, null, key)).toBeNull();
    expect(cache.get(key)).toBe('Primero\n\nSegundo');
  });
  it('si no caben ambos textos retiene la incorporación separada y ligada al proyecto efectivo', () => {
    const key = chatDraftKey('a', null),
      other = chatDraftKey('b', null);
    const cache = new Map([[key, 'a'.repeat(MAX_CHAT_MESSAGE_LENGTH)]]);
    expect(queueNewChatDraft(cache, null, 'b')).toBe(true);
    expect(applyNewChatDraft(cache, null, key)).toBe('b');
    expect(applyNewChatDraft(cache, null, other)).toBeNull();
    expect(cache.has(other)).toBe(false);
    expect(cache.get(key)).toHaveLength(MAX_CHAT_MESSAGE_LENGTH);
    cache.set(key, 'x'.repeat(MAX_CHAT_MESSAGE_LENGTH - 3));
    expect(applyNewChatDraft(cache, null, key)).toBeNull();
    expect(cache.get(key)).toHaveLength(MAX_CHAT_MESSAGE_LENGTH);
    expect(cache.get(key)?.endsWith('\n\nb')).toBe(true);
  });
  it('no corta ni deja texto pendiente al cancelar', () => {
    const cache = new Map<string, string>();
    expect(queueNewChatDraft(cache, 'p', ' ')).toBe(false);
    expect(queueNewChatDraft(cache, 'p', 'x'.repeat(MAX_CHAT_MESSAGE_LENGTH + 1))).toBe(false);
    expect(queueNewChatDraft(cache, 'p', 'x'.repeat(MAX_CHAT_MESSAGE_LENGTH))).toBe(true);
    leaveChatInsertion(cache, 'p');
    expect(cache.size).toBe(0);
  });
});
