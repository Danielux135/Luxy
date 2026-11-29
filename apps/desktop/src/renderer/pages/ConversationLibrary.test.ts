import { describe, expect, it } from 'vitest';
import type { StudioJob } from '@luxy/shared';
import { groupConversationTurns } from '../conversation.js';
import { libraryPreview } from './ConversationLibrary.js';
function job(id: string, message: string, response: string): StudioJob {
  return {
    id,
    shortId: id,
    origin: 'studio',
    targetMachineId: 'machine',
    provider: 'codex',
    model: null,
    projectAlias: 'sample',
    prompt: message,
    status: 'completed',
    priority: 0,
    claimedBy: null,
    startedAt: null,
    completedAt: null,
    createdAt: '2026-11-01T10:00:0' + id + 'Z',
    resultSummary: response,
    errorMessage: null,
    metadata: {
      studioMode: 'conversation',
      conversationId: 'thread',
      conversationTurnId: id,
      conversationTitle: 'Prueba',
      conversationUserMessage: message,
      comparisonIndex: 0,
    },
  };
}
describe('vista previa del conmutador', () => {
  it('muestra el borrador o la respuesta más reciente, y el fragmento del turno encontrado al buscar', () => {
    const thread = groupConversationTurns([
      job('1', 'Una pregunta', 'Terminó en Málaga.'),
      job('2', 'Otro turno', 'Resultado reciente.'),
    ]);
    expect(libraryPreview(thread, '', '')).toBe('Resultado reciente.');
    expect(libraryPreview(thread, '', 'Estoy escribiendo')).toBe('Estoy escribiendo');
    expect(libraryPreview(thread, 'malaga', 'Estoy escribiendo')).toBe('Terminó en Málaga.');
    expect(libraryPreview(thread, 'pregunta', '')).toBe('Una pregunta');
  });
});
