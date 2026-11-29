import { describe, expect, it } from 'vitest';
import type { StudioJob } from '@luxy/shared';
import {
  canSendToReader,
  matchesContinuation,
  selectionAfterHistory,
  replaceConversationDetail,
  replaceConversationJob,
  type ConversationDetail,
} from './useConversations.js';
import { groupConversations } from './conversation.js';

function job(overrides: Partial<StudioJob> = {}): StudioJob {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    shortId: 'LUX-CHAT',
    origin: 'studio',
    targetMachineId: '11111111-1111-4111-8111-111111111111',
    provider: 'kimi',
    model: null,
    projectAlias: 'demo',
    prompt: 'hola',
    status: 'completed',
    priority: 0,
    claimedBy: null,
    startedAt: '2026-08-04T10:00:01.000Z',
    completedAt: '2026-08-04T10:00:04.000Z',
    resultSummary: 'respuesta',
    errorMessage: null,
    metadata: {
      studioMode: 'conversation',
      conversationId: '44444444-4444-4444-8444-444444444444',
      conversationTurnId: '55555555-5555-4555-8555-555555555555',
      conversationTitle: 'Prueba de feedback',
      conversationUserMessage: 'hola',
      comparisonIndex: 0,
    },
    createdAt: '2026-08-04T10:00:00.000Z',
    ...overrides,
  };
}

describe('estado local de feedback de Conversaciones', () => {
  it('refleja el trabajo confirmado por el gateway sin esperar otra recarga', () => {
    const original = job();
    const updated = job({
      metadata: {
        ...original.metadata,
        studioFeedback: {
          rating: 'helpful',
          ratedAt: '2026-08-04T10:01:00.000Z',
        },
      },
    });
    const detail: ConversationDetail = { job: original, events: [] };

    expect(replaceConversationJob([original], updated)[0]).toBe(updated);
    expect(replaceConversationDetail({ [original.id]: detail }, updated)[original.id]?.job).toBe(
      updated,
    );
  });
});

it('si desaparece el hilo abierto exige elegir destino, incluso tras otro sondeo', () => {
  const thread = groupConversations([job()]);
  const open = selectionAfterHistory({ kind: 'initial', id: null }, thread, null);
  const other = groupConversations([job({ metadata: { ...job().metadata, conversationId: 'otro' } })]);
  const missing = selectionAfterHistory(open, other, null);
  expect(missing).toEqual({ kind: 'unavailable', id: null });
  expect(selectionAfterHistory(missing, other, null)).toBe(missing);
  expect(canSendToReader(open, missing)).toBe(false);
  expect(canSendToReader(missing, missing)).toBe(false);
  const draft = { kind: 'draft', id: null } as const;
  expect(selectionAfterHistory(draft, other, null)).toBe(draft);
  expect(canSendToReader(missing, draft)).toBe(false);
  expect(canSendToReader(draft, draft)).toBe(true);
  const next = selectionAfterHistory({ kind: 'initial', id: null }, other, null);
  expect(canSendToReader(open, next)).toBe(false);
  expect(canSendToReader(next, next)).toBe(true);
  expect(selectionAfterHistory(next, other, null)).toBe(next);
});

it('abre exactamente el hilo elegido en Inicio aunque la sesión recuerde otro', () => {
  const base = job();
  const metadata = { ...base.metadata, conversationId: 'elegido' };
  const threads = groupConversations([base, job({ id: 'otro-trabajo', metadata })]);
  const location = { archived: false, conversationId: '44444444-4444-4444-8444-444444444444' };
  const initial = { kind: 'initial', id: null } as const;
  expect(selectionAfterHistory(initial, threads, location, 'elegido')).toEqual({ kind: 'open', id: 'elegido' });
  expect(selectionAfterHistory(initial, threads, location)).toEqual({ kind: 'open', id: location.conversationId });
  const missing = selectionAfterHistory(initial, threads, location, 'ya-no-está');
  expect(missing).toEqual({ kind: 'unavailable', id: null });
  expect(canSendToReader(missing, missing)).toBe(false);
  const chosen = { kind: 'open', id: location.conversationId } as const;
  expect(selectionAfterHistory(chosen, threads, location, 'elegido')).toBe(chosen);
});

it('una continuación sólo enlaza un destino y conserva su máquina, proyecto, proveedor y modelo exactos', () => {
  const source = job({ model: 'original' });
  const request = {
    machineId: source.targetMachineId!,
    projectAlias: source.projectAlias,
    targets: [{ provider: source.provider, model: source.model }],
  };
  expect(matchesContinuation(source, request)).toBe(true);
  expect(matchesContinuation(null, request)).toBe(false);
  expect(matchesContinuation(source, { ...request, machineId: 'otra' })).toBe(false);
  expect(matchesContinuation(source, { ...request, projectAlias: 'otro' })).toBe(false);
  expect(
    matchesContinuation(source, {
      ...request,
      targets: [{ provider: 'claude', model: source.model }],
    }),
  ).toBe(false);
  expect(
    matchesContinuation(source, {
      ...request,
      targets: [{ provider: source.provider, model: null }],
    }),
  ).toBe(false);
  expect(
    matchesContinuation(source, { ...request, targets: [...request.targets, ...request.targets] }),
  ).toBe(false);
});
