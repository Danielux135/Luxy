import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { StudioJob } from '@luxy/shared';
import type { ConversationTurn } from '../conversation.js';
import {
  comparableAnswers,
  ConversationReader,
  readerQuestions,
  readerTurnPosition,
} from './ConversationReader.js';

function answer(index: number, result: string | null): StudioJob {
  return {
    id: String(index),
    shortId: 'LUX-CHAT',
    origin: 'studio',
    targetMachineId: 'machine',
    provider: 'codex',
    model: 'modelo ' + String(index),
    projectAlias: 'project',
    prompt: 'pregunta',
    status: result === null ? 'queued' : 'completed',
    priority: 0,
    claimedBy: null,
    startedAt: null,
    completedAt: null,
    createdAt: '2026-01-01T12:00:00.000Z',
    resultSummary: result,
    errorMessage: null,
    metadata: {
      studioMode: 'conversation',
      conversationId: 'first',
      conversationTurnId: 'two',
      conversationTitle: 'Título',
      conversationUserMessage: '¿Cuál es la solución?',
      comparisonIndex: index,
    },
  };
}

const first: ConversationTurn = {
  id: 'one',
  userMessage: '¿Qué pasó?',
  createdAt: '',
  jobs: [],
};
const second: ConversationTurn = {
  id: 'two',
  userMessage: '¿Cuál es la solución?',
  createdAt: '',
  jobs: [answer(0, 'Texto de origen'), answer(1, 'Otro texto')],
};
const current = (job: StudioJob): StudioJob => job;

describe('lector de conversaciones', () => {
  it('al abrir un resultado de búsqueda presenta el turno exacto aunque sea anterior', () => {
    const html = renderToStaticMarkup(
      createElement(ConversationReader, {
        turns: [first, second],
        initialTurnId: first.id,
        focused: false,
        onFocusMode: () => {},
        currentJob: current,
        renderAnswer: (job) => job.resultSummary,
      }),
    );
    expect(html).toMatch(/id="folio-question"[^>]*>¿Qué pasó\?<\/h3>/);
    expect(html).not.toContain('Texto de origen');
  });
  it('abre el último turno y conserva uno anterior cuando llegan respuestas nuevas', () => {
    expect(readerTurnPosition([first, second], null)).toBe(1);
    expect(readerTurnPosition([first, second], first.id)).toBe(0);
    expect(readerTurnPosition([second], first.id)).toBe(0);
    expect(readerTurnPosition([], null)).toBe(-1);
  });

  it('busca en preguntas y respuestas y conserva el número de turno y la atribución', () => {
    expect(readerQuestions([first, second], 'SOLUCION')).toEqual([
      { id: second.id, number: 2, title: second.userMessage },
    ]);
    expect(readerQuestions([first, second], 'Texto de origen')).toEqual([
      {id:second.id, number:2, title:second.userMessage, excerpt:'modelo 0 · Texto de origen'},
    ]);
    expect(readerQuestions([first, second], '  ')).toHaveLength(2);
  });

  it('exige las dos columnas del mismo turno y texto visible en ambos trabajos', () => {
    const left = answer(0, 'A');
    const right = answer(1, 'B');
    expect(comparableAnswers(second, current)).toBe(true);
    for (const jobs of [
      [left],
      [left, left],
      [left, { ...right, resultSummary: '   ' }],
      [
        left,
        {
          ...right,
          metadata: { ...right.metadata, conversationTurnId: 'one' },
        },
      ],
      [
        left,
        {
          ...right,
          metadata: { ...right.metadata, conversationId: 'another' },
        },
      ],
      [left, { ...right, metadata: { ...right.metadata, comparisonIndex: 0 } }],
    ])
      expect(comparableAnswers({ ...second, jobs }, current)).toBe(false);
    expect(
      comparableAnswers({ ...second, jobs: [left, answer(1, null)] }, (job) =>
        job.id === right.id ? right : job,
      ),
    ).toBe(true);
  });

  it('presenta la pregunta completa y ambas respuestas, con el índice accesible', () => {
    const html = renderToStaticMarkup(
      createElement(ConversationReader, {
        turns: [first, second],
        focused: false,
        onFocusMode: () => {},
        currentJob: current,
        renderAnswer: (job) => job.resultSummary,
      }),
    );
    expect(html).toContain('aria-current="location"');
    expect(html).toContain('id="folio-question"');
    expect(html).toContain('Comparar respuestas');
    expect(html).toContain('data-paired="true"');
    expect(html).toContain('Texto de origen');
    expect(html).toContain('Otro texto');
  });

  it('una respuesta pendiente conserva su panel sin ofrecer comparación', () => {
    const html = renderToStaticMarkup(
      createElement(ConversationReader, {
        turns: [{ ...second, jobs: [answer(0, 'Respuesta'), answer(1, null)] }],
        focused: true,
        onFocusMode: () => {},
        currentJob: current,
        renderAnswer: (job) => job.resultSummary ?? 'En cola',
      }),
    );
    expect(html).toContain('Salir de lectura');
    expect(html).toContain('En cola');
    expect(html).not.toContain('Comparar respuestas');
  });
});
