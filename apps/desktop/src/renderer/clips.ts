import { clipAtWord, type PromptPart, type StudioJob } from '@luxy/shared';
import { parseConversationMetadata } from './conversation.js';

export interface ClipSource {
  conversationId: string;
  turnId: string;
  jobId: string;
  threadTitle: string;
  question: string;
  model: string;
  text: string;
}

export interface DeskClip extends ClipSource {
  id: string;
  shortened: boolean;
}

export const MAX_DESK_CLIPS = 4;
const clipLength = 1100;

export function addDeskClip(current: DeskClip[], source: ClipSource, id: string): { clips: DeskClip[]; message: string } {
  const original = source.text.trim();
  const text = clipAtWord(original, clipLength);
  if (!text) return { clips: current, message: 'Esta selección no contiene texto.' };
  if (current.some((item) => item.jobId === source.jobId && item.text === text)) {
    return { clips: current, message: 'Este fragmento ya está en la mesa.' };
  }
  if (current.length >= MAX_DESK_CLIPS) return { clips: current, message: 'La mesa está llena. Retira un recorte para añadir otro.' };
  const shortened = original !== text;
  return { clips: [...current, { ...source, id, text, shortened }], message: shortened
    ? 'Primer fragmento guardado. Selecciona un párrafo para recortar otra parte.' : 'Recorte añadido a la mesa.' };
}

export function moveDeskClip(items: DeskClip[], id: string, step: -1 | 1): DeskClip[] {
  const from = items.findIndex((item) => item.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** se vuelve a comprobar que la fuente sigue en el historial accesible antes de reutilizarla */
export function accessibleClips(clips: DeskClip[], jobs: StudioJob[]): DeskClip[] {
  const available = new Map(jobs.map((job) => [job.id, job]));
  return clips.filter((clip) => {
    const job = available.get(clip.jobId);
    const meta = job && parseConversationMetadata(job);
    return meta && meta.conversationId === clip.conversationId && meta.turnId === clip.turnId;
  });
}

export function composeClips(items: DeskClip[], parts?: PromptPart[]): string {
  let offset = 0;
  return items.map((item, index) => {
    const block = `[${index + 1}] ${clipAtWord(item.threadTitle, 90)} · ${clipAtWord(item.model, 70)}\n${item.text}`;
    parts?.push({ kind: 'clip', ordinal: index + 1, start: offset, length: block.length, ...(item.shortened ? { shortened: true } : {}) });
    offset += block.length + 2;
    return block;
  }).join('\n\n');
}
