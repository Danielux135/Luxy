import type { LensMessage, LensPassage } from '../thread-lens.js';

export interface SpectrumTurn {
  id: string;
  number: number;
  user: number;
  assistant: number;
  hits: string[];
}

// la escala conserva los picos de ambos lados cuando varios turnos comparten columna.
const MAX_COLUMNS = 56;

export function spectrumData(messages: readonly LensMessage[], passages: readonly LensPassage[]) {
  const byTurn = new Map<string, SpectrumTurn>();
  const matching = new Set(passages.map(({ message }) => message.id));
  for (const message of messages) {
    let turn = byTurn.get(message.turnId);
    if (!turn) {
      turn = { id: message.turnId, number: message.turnNumber, user: 0, assistant: 0, hits: [] };
      byTurn.set(message.turnId, turn);
    }
    turn[message.role] += message.text.length;
    if (matching.has(message.id)) turn.hits.push(message.id);
  }
  const turns = [...byTurn.values()];
  const count = Math.min(MAX_COLUMNS, turns.length);
  const columns = Array.from({ length: count }, () => ({ user: 0, assistant: 0, userMatch: false, assistantMatch: false }));
  const roleById = new Map(passages.map(({message}) => [message.id, message.role]));
  let maximum = 0;
  turns.forEach((turn, index) => {
    const col = columns[Math.floor(index * count / turns.length)]!;
    col.user = Math.max(col.user, turn.user);
    col.assistant = Math.max(col.assistant, turn.assistant);
    for (const id of turn.hits) {
      if (roleById.get(id) === 'user') col.userMatch = true;
      else col.assistantMatch = true;
    }
    maximum = Math.max(maximum, turn.user, turn.assistant);
  });
  return { turns, columns, maximum };
}

/** al arrastrar se escoge el resultado más cercano, incluso entre dos grupos distantes */
export function nearestSpectrumTurn(turns: readonly SpectrumTurn[], target: number): SpectrumTurn | undefined {
  let nearest: SpectrumTurn | undefined;
  let distance = Infinity;
  turns.forEach((turn, index) => {
    const gap = Math.abs(index - target);
    if (turn.hits.length && gap < distance) {
      nearest = turn;
      distance = gap;
    }
  });
  return nearest;
}
