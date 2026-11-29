import { normalizedSearchText } from '../conversation.js';
import { findThreadPassage } from '../thread-find.js';

export interface PromptLayer {
  id: string;
  label: string;
  text: string;
  included: boolean;
  optional?: boolean | undefined;
  detail?: string | undefined;
}

export function promptHighlight(text: string, needle: string) {
  const passage = findThreadPassage(text, needle);
  if (!passage) return null;
  const match = passage.excerpt.substring(passage.matchStart, passage.matchEnd);
  const start = text.indexOf(match);
  if (!match || start < 0) return null;
  return { start, end: start + match.length };
}

export function searchPromptLayers(layers: readonly PromptLayer[], query: string) {
  const needle = normalizedSearchText(query);
  const hits = new Map<string, NonNullable<ReturnType<typeof promptHighlight>>>();
  let includedCount = 0;
  let includedHits = 0;
  let firstHit: string | undefined;
  let firstIncludedHit: string | undefined;
  for (const layer of layers) {
    if (layer.included) includedCount++;
    const match = promptHighlight(layer.text, needle);
    if (!match) continue;
    hits.set(layer.id, match);
    firstHit ??= layer.id;
    if (layer.included) {
      includedHits++;
      firstIncludedHit ??= layer.id;
    }
  }
  return { needle, hits, includedCount, includedHits, firstHit: firstIncludedHit ?? firstHit };
}

export function selectedPromptLayer(layers: readonly PromptLayer[], selection: string | undefined, firstHit: string | undefined) {
  return layers.find((layer) => layer.id === selection) ?? layers.find((layer) => layer.id === firstHit)
    ?? layers.find((layer) => layer.included) ?? layers[0];
}
