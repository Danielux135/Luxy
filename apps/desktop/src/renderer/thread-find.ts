import { clipAtWord } from '@luxy/shared';
import { normalizedSearchText } from './conversation.js';

// la búsqueda ignora tildes y espacios repetidos; la selección y la cita pertenecen al original.
function originalBoundary(word: string, foldedOffset: number): number {
  let folded = 0;
  let offset = 0;
  for (const letter of word) {
    const width = normalizedSearchText(letter).length;
    if (width && folded >= foldedOffset) break;
    folded += width;
    offset += letter.length;
  }
  return offset;
}

export function findThreadPassage(text: string, needle: string) {
  if (!needle) return null;
  const start = normalizedSearchText(text).indexOf(needle);
  if (start < 0) return null;
  const end = start + needle.length;
  let cursor = 0;
  let from = 0;
  for (const word of text.matchAll(/\S+/gu)) {
    const length = normalizedSearchText(word[0]).length;
    if (!length) continue;
    if (start >= cursor && start < cursor + length) {
      from = word.index + originalBoundary(word[0], start - cursor);
    }
    if (end <= cursor + length) {
      const until = word.index + originalBoundary(word[0], end - cursor);
      const preceding = text.substring(Math.max(0, from - 80), from);
      const firstSpace = preceding.search(/\s/u);
      const prefix = from <= 80 ? preceding : '… ' + (firstSpace < 0 ? '' : preceding.substring(firstSpace).trimStart());
      const match = text.substring(from, until);
      const suffix = clipAtWord(text.substring(until), 160);
      return { excerpt: prefix + match + suffix, matchStart: prefix.length, matchEnd: prefix.length + match.length };
    }
    cursor += length + 1;
  }
  return null;
}

export function matchingPassage(text: string, normalizedQuery: string): string | null {
  const result = findThreadPassage(text, normalizedQuery);
  return result && clipAtWord(result.excerpt.trim().replace(/\s+/gu, ' '), 165);
}
