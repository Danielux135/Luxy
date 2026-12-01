import type { DeskClip } from './clips.js';

const MIN_WORDS = 2;
const MAX_WORDS = 4;
export const MAX_CLIP_PHRASES = 8;

// los extremos deben nombrar algo; las preposiciones interiores sí forman parte de «base de datos»
const functionWords = new Set((
  'a al algo algunos algunas ante aquel aquella aqui asi aunque bajo bien cada casi caso como con cosa cosas cual cuando ' +
  'de del desde donde durante e el ella ellas ello ellos en entre era eran es esa esas ese eso esos esta estamos estan estas ' +
  'este esto estos fue fueron ha habia hacer hacia han hasta hay la las le les lo los mas me mi mismo misma modo mucho ' +
  'muy nada ni no nos o otra otras otro otros para parte pero poco por porque puede pueden puedes pues que quien ' +
  'se sea sean segun ser si sido siempre sin sino sobre son somos su sus tambien tanto te tiene tienen todo todos ' +
  'toda todas tras tu tus un una unas uno unos usted ustedes y ya yo ejemplo forma manera vez veces dicho decir importante ' +
  'a an and are as at be because been but by can could did do does each example for from had has have ' +
  'he her here how i if in into is it its may more my not of on one or our other she so some such than that ' +
  'the their them then there these they this those to too very was we were what when which who will with would you your'
).split(' '));

interface Word { start: number; end: number; key: string; text: string; joinsPrevious: boolean }
type Sample = Pick<DeskClip, 'jobId' | 'text'>;
type Candidate = { key: string; label: string; size: number; sources: Set<string>; occurrences: number };

function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  let previousEnd = 0;
  for (const match of text.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)) {
    const start = match.index;
    const separator = text.slice(previousEnd, start);
    const raw = match[0];
    const key = raw.toLocaleLowerCase('es').normalize('NFD').replace(/n\u0303/gu, 'ñ').replace(/\p{M}/gu, '');
    previousEnd = start + raw.length;
    words.push({ start, end: previousEnd, key, text: raw,
      joinsPrevious: /^\s+$/u.test(separator) && !/\n[^\S\n]*\n/u.test(separator) });
  }
  return words;
}

function meaningful(word: Word): boolean {
  return word.key.length >= 2 && /\p{L}/u.test(word.key) && !functionWords.has(word.key);
}

function visitPhrases(text: string, accept: (key: string, first: Word, last: Word, size: number) => void): void {
  const words = wordsOf(text);
  for (let i = 0; i < words.length; i++) {
    const first = words[i]!;
    if (!meaningful(first)) continue;
    let phrase = first.key;
    let distinct = false;
    for (let j = i + 1; j < Math.min(i + MAX_WORDS, words.length); j++) {
      const last = words[j]!;
      if (!last.joinsPrevious) break;
      phrase += ' ' + last.key;
      if (!meaningful(last)) continue;
      distinct ||= last.key !== first.key;
      if (distinct) accept(phrase, first, last, j - i + 1);
    }
  }
}

/** compara sólo secuencias contiguas con dos términos distintos; no puntúa verdades ni paráfrasis. */
export function phraseEchoMatcher(query: string) {
  const keys = new Set<string>();
  visitPhrases(query, (key) => keys.add(key));
  return (text: string): { start: number; end: number } | null => {
    let hit: { start: number; end: number } | null = null;
    let best = 0;
    if (keys.size) visitPhrases(text, (key, first, last, size) => {
      if (size > best && keys.has(key)) { best = size; hit = { start: first.start, end: last.end }; }
    });
    return hit;
  };
}

/** cada respuesta cuenta una sola vez, aunque se recorten varios de sus párrafos */
export function sharedClipPhrases(clips: readonly Sample[]) {
  const candidates = new Map<string, Candidate>();
  for (const clip of clips) {
    visitPhrases(clip.text, (key, first, last, size) => {
      let candidate = candidates.get(key);
      if (!candidate) {
        candidate = { key, label: clip.text.substring(first.start, last.end).replace(/\s+/gu, ' '), size, sources: new Set(), occurrences: 0 };
        candidates.set(key, candidate);
      }
      candidate.sources.add(clip.jobId);
      candidate.occurrences++;
    });
  }
  const ranked = [...candidates.values()].filter((item) => item.sources.size >= 2)
    .sort((a, b) => b.sources.size - a.sources.size || b.size - a.size ||
      b.occurrences - a.occurrences || a.label.localeCompare(b.label, 'es'));
  const shown: Candidate[] = [];
  let limited = false;
  for (const item of ranked) {
    // «solar térmica» se conserva si aparece también fuera de «energía solar térmica»
    if (shown.some((other) => other.occurrences === item.occurrences && other.sources.size === item.sources.size &&
      (' ' + other.key + ' ').includes(' ' + item.key + ' '))) continue;
    if (shown.length === MAX_CLIP_PHRASES) { limited = true; break; }
    shown.push(item);
  }
  return { phrases: shown.map(({ key, label, sources }) => ({ key, label, sources: sources.size })), limited };
}

/** los índices apuntan al texto original, también cuando una tilde ocupa dos unidades */
export function clipPhraseRanges(text: string, key: string): { start: number; end: number }[] {
  const target = key.split(' ');
  if (target.length < MIN_WORDS || target.length > MAX_WORDS) return [];
  const words = wordsOf(text);
  const ranges: { start: number; end: number }[] = [];
  for (let i = 0; i + target.length <= words.length; i++) {
    if (!target.every((part, offset) => words[i + offset]!.key === part && (!offset || words[i + offset]!.joinsPrevious))) continue;
    const start = words[i]!.start;
    const end = words[i + target.length - 1]!.end;
    const previous = ranges.at(-1);
    if (previous && start < previous.end) previous.end = end;
    else ranges.push({ start, end });
  }
  return ranges;
}
