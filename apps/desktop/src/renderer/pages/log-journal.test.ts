import { describe, expect, it } from 'vitest';
import { journalEntry, journalMatches, surroundingEvents } from './log-journal.js';

describe('lector del registro', () => {
  const lines = [
    'primera línea incompleta',
    '{"level":"info","msg":"Empieza la conexión"}',
    '{"level":"error","msg":"Falló el enlace","id":"simulado"}',
    '{"level":"info","msg":"Reintento"}',
    '{"level":"warn","msg":"Aviso"}',
    '{"level":"info","msg":"Termina"}',
  ];
  const events = lines.map(journalEntry);
  it('conserva una línea dañada y lee las siguientes', () => {
    expect(events[0]).toMatchObject({ level: 'sin nivel', message: lines[0], time: '' });
    expect(events[2]).toMatchObject({ fields: 'id=simulado', message: 'Falló el enlace' });
  });
  it('busca en los campos y el mensaje sin distinguir tildes y ordena por proximidad al final', () => {
    expect(journalMatches(events, 'error', ' SIMULADO ')).toEqual([events[2]]);
    expect(journalMatches(events, 'info', 'conexion')).toEqual([events[1]]);
    expect(journalMatches(events, 'error', 'conexion')).toEqual([]);
    expect(journalMatches(events, 'todos', '')).toEqual([...events].reverse());
  });
  it('recupera los vecinos de la fuente aun si la lista muestra un solo error', () => {
    const hit = journalMatches(events, 'error', '')[0]!;
    expect(surroundingEvents(events, hit.index)).toEqual(events.slice(0, 5));
    expect(surroundingEvents(events, 0)).toEqual(events.slice(0, 3));
    expect(surroundingEvents(events, 5)).toEqual(events.slice(3));
  });
});
