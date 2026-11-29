/** la selección de proyecto distingue también los borradores aún sin identificador. */
export function chatDraftKey(project: string, conversationId: string | null): string {
  return JSON.stringify([project, conversationId]);
}

export const MAX_CHAT_MESSAGE_LENGTH = 6000;

function insertionKey(scope: string | null): string {
  return JSON.stringify(['clip-insertion', scope, 'pending']);
}

export function queueNewChatDraft(
  cache: Map<string, string>,
  scope: string | null,
  text: string,
): boolean {
  const key = insertionKey(scope);
  if (!text.trim() || text.length > MAX_CHAT_MESSAGE_LENGTH || cache.has(key)) return false;
  cache.set(key, text);
  return true;
}

/** el texto de la mesa sigue aparte si no cabe entero junto al borrador. */
export function applyNewChatDraft(
  cache: Map<string, string>,
  scope: string | null,
  draftKey: string,
): string | null {
  const key = insertionKey(scope);
  const incoming = cache.get(key);
  if (incoming === undefined) return null;
  const target = cache.get(key + ':target');
  if (target !== undefined && target !== draftKey) return null;
  const original = cache.get(draftKey) ?? '';
  const combined = original ? original + '\n\n' + incoming : incoming;
  if (combined.length > MAX_CHAT_MESSAGE_LENGTH) {
    cache.set(key + ':target', draftKey);
    return incoming;
  }
  cache.set(draftKey, combined);
  leaveChatInsertion(cache, scope);
  return null;
}

export function leaveChatInsertion(cache: Map<string, string>, scope: string | null): void {
  cache.delete(insertionKey(scope));
  cache.delete(insertionKey(scope) + ':target');
}
