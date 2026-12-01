import type { PromptPart } from '@luxy/shared';

/** la selección de proyecto distingue también los borradores aún sin identificador. */
export function chatDraftKey(project: string, conversationId: string | null): string {
  return JSON.stringify([project, conversationId]);
}

export const MAX_CHAT_MESSAGE_LENGTH = 6000;

function insertionKey(scope: string | null): string {
  return JSON.stringify(['clip-insertion', scope, 'pending']);
}

// sólo se siguen intervalos insertados por la mesa; pegar texto idéntico no crea una cita.
const origins = new WeakMap<Map<string, string>, Map<string, PromptPart[]>>();
function remember(cache: Map<string, string>, key: string, parts: PromptPart[]): void {
  const entries = origins.get(cache) ?? new Map<string, PromptPart[]>();
  entries.delete(key);
  if (parts.length) entries.set(key, parts);
  if (entries.size > 80) {
    const first = entries.keys().next();
    if (!first.done) entries.delete(first.value);
  }
  origins.set(cache, entries);
}

export function editDraftClips(cache: Map<string, string>, key: string, next: string): void {
  const parts = origins.get(cache)?.get(key);
  if (!parts) return;
  const prev = cache.get(key) ?? '';
  let prefix = 0, suffix = 0;
  const common = Math.min(prev.length, next.length);
  while (prefix < common && prev[prefix] === next[prefix]) prefix++;
  while (prefix + suffix < common && prev[prev.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  remember(cache, key, parts.flatMap((part) => part.start + part.length <= prefix ? [part] :
    part.start >= prev.length - suffix ? [{ ...part, start: part.start + next.length - prev.length }] : []));
}

export function draftClipParts(cache: Map<string, string>, key: string, value: string): PromptPart[] {
  if (value !== cache.get(key)) return [];
  const offset = value.length - value.trimStart().length;
  return (origins.get(cache)?.get(key) ?? []).filter((part) => part.start >= offset && part.start + part.length <= value.trimEnd().length)
    .map((part) => ({ ...part, start: part.start - offset }));
}

export function queueNewChatDraft(
  cache: Map<string, string>,
  scope: string | null,
  text: string,
  parts: PromptPart[] = [],
): boolean {
  const key = insertionKey(scope);
  if (!text.trim() || text.length > MAX_CHAT_MESSAGE_LENGTH || cache.has(key)) return false;
  cache.set(key, text);
  remember(cache, key, parts);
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
  const start = combined.length - incoming.length;
  remember(cache, draftKey, [...(origins.get(cache)?.get(draftKey) ?? []),
    ...(origins.get(cache)?.get(key) ?? []).map((part) => ({ ...part, start: start + part.start }))]);
  leaveChatInsertion(cache, scope);
  return null;
}

export function leaveChatInsertion(cache: Map<string, string>, scope: string | null): void {
  origins.get(cache)?.delete(insertionKey(scope));
  cache.delete(insertionKey(scope));
  cache.delete(insertionKey(scope) + ':target');
}
