import { z } from 'zod';
import { normalizedSearchText } from '../conversation.js';

const logRecord = z.record(z.unknown());
const standard = new Set(['ts', 'level', 'msg']);
export const logLevels = ['todos', 'error', 'warn', 'info', 'debug'] as const;
export type LogLevel = (typeof logLevels)[number];
export interface JournalEntry { raw: string; index: number; time: string; level: string; message: string; fields: string; searchable: string }

export function journalEntry(raw: string, index: number): JournalEntry {
  let data: Record<string, unknown> = {};
  try {
    const parsed = logRecord.safeParse(JSON.parse(raw));
    if (parsed.success) data = parsed.data;
  } catch { /* la primera línea del tramo puede empezar a mitad de un mensaje */ }
  const date = typeof data.ts === 'string' ? new Date(data.ts) : null;
  const fields = Object.entries(data).filter(([name, value]) => !standard.has(name) && value != null)
    .map(([name, value]) => name + '=' + (typeof value === 'object' ? JSON.stringify(value) : String(value))).join(' · ');
  const message = typeof data.msg === 'string' ? data.msg : raw;
  return { raw, index, time: date && Number.isFinite(date.getTime()) ? date.toLocaleTimeString('es-ES', { hour12:false }) : '',
    level: typeof data.level === 'string' ? data.level : 'sin nivel', message, fields, searchable: normalizedSearchText(raw + ' ' + message) };
}

export function journalMatches(entries: JournalEntry[], level: LogLevel, query: string): JournalEntry[] {
  const search = normalizedSearchText(query);
  return entries.filter((item) => (level === 'todos' || item.level === level) && item.searchable.includes(search)).reverse();
}

export function surroundingEvents(entries: JournalEntry[], index: number): JournalEntry[] {
  return entries.slice(Math.max(0, index - 2), index + 3);
}
