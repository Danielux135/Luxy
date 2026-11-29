import { clipAtWord, type StudioJob } from '@luxy/shared';
import { normalizedSearchText, type ConversationTurn } from './conversation.js';
import { findThreadPassage } from './thread-find.js';
import { replySpeaker } from './vault-character-link.js';

export interface LensMessage {
  id: string;
  turnId: string;
  turnNumber: number;
  role: 'user' | 'assistant';
  label: string;
  text: string;
}

export interface LensPassage {
  message: LensMessage;
  excerpt: string;
  matchStart: number;
  matchEnd: number;
}

export function studioLensMessages(turns: readonly ConversationTurn[], currentJob: (job: StudioJob) => StudioJob): LensMessage[] {
  const messages: LensMessage[] = [];
  turns.forEach((turn, index) => {
    const source = { turnId: turn.id, turnNumber: index + 1 };
    if (turn.userMessage.trim()) {
      messages.push({ ...source, id: 'question:' + turn.id, role: 'user', label: 'Tú', text: turn.userMessage });
    }
    for (const entry of turn.jobs) {
      const job = currentJob(entry);
      if (!job.resultSummary?.trim()) continue;
      const reported = job.metadata['executedModel'];
      const model = typeof reported === 'string' && reported.trim() ? reported : job.model;
      const label = model ? job.provider + ' / ' + model : job.provider;
      messages.push({ ...source, id: job.id, role: 'assistant', label, text: job.resultSummary });
    }
  });
  return messages;
}

type PrivateEntry = Parameters<typeof replySpeaker>[0] & {text: string};

export function privateLensMessages(turns: readonly PrivateEntry[], owner: Parameters<typeof replySpeaker>[1]): LensMessage[] {
  const messages: LensMessage[] = [];
  let number = 0;
  let turnId = '';
  for (const turn of turns) {
    const id = String(turn.sequence);
    if (turn.role === 'user' || !number) {
      number += 1;
      turnId = id;
    }
    if (turn.text.trim()) {
      messages.push({id, turnId, turnNumber: number, role: turn.role, label: replySpeaker(turn, owner), text: turn.text});
    }
  }
  return messages;
}

export function lensPassages(messages: readonly LensMessage[], query: string): LensPassage[] {
  const needle = normalizedSearchText(query);
  if (!needle) {
    return messages.map(message => ({message, excerpt: clipAtWord(message.text.trim(), 260), matchStart: 0, matchEnd: 0}));
  }
  return messages.flatMap(message => {
    const passage = findThreadPassage(message.text, needle);
    return passage ? [{message, ...passage}] : [];
  });
}

export function appendLensQuote(draft: string, source: LensMessage, excerpt: string): string {
  const quotation = excerpt.split(/\r\n|\r|\n/u).map(line => '> ' + line).join('\n');
  const header = 'Turno ' + source.turnNumber + ' · ' + source.label;
  return draft + (draft.length ? '\n\n' : '') + header + '\n' + quotation;
}
