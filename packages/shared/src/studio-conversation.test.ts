import { describe, expect, it } from 'vitest';
import { studioJobCreateRequestSchema } from './schemas.js';

const base = {
  targetMachineId: '11111111-1111-4111-8111-111111111111',
  provider: 'codex',
  model: null,
  projectAlias: 'demo',
  prompt: 'Usuario:\nhola\n\nAsistente:',
  priority: 0,
} as const;

describe('studioJobCreateRequestSchema para conversaciones', () => {
  it('mantiene compatibles las tareas anteriores', () => {
    expect(studioJobCreateRequestSchema.safeParse(base).success).toBe(true);
  });

  it('exige identidad, turno, titulo y mensaje en una conversacion', () => {
    const result = studioJobCreateRequestSchema.safeParse({ ...base, mode: 'conversation' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path[0])).toEqual([
        'conversationId',
        'conversationTurnId',
        'conversationTitle',
        'conversationUserMessage',
      ]);
    }
  });

  it('acepta una comparacion identificada', () => {
    expect(
      studioJobCreateRequestSchema.safeParse({
        ...base,
        mode: 'conversation',
        conversationId: '22222222-2222-4222-8222-222222222222',
        conversationTurnId: '33333333-3333-4333-8333-333333333333',
        conversationTitle: 'Prueba',
        conversationUserMessage: 'hola',
        comparisonIndex: 1,
      }).success,
    ).toBe(true);
  });

  // la memoria de otras conversaciones ya no entra sola: se elige de una lista,
  // y la eleccion viaja con cada turno (`CONV-MEMORIA-001`)
  describe('conversaciones que recordar', () => {
    const conversacion = {
      ...base,
      mode: 'conversation' as const,
      conversationId: '22222222-2222-4222-8222-222222222222',
      conversationTurnId: '33333333-3333-4333-8333-333333333333',
      conversationTitle: 'Prueba',
      conversationUserMessage: 'hola',
    };
    // identificadores validos todos, tambien el septimo: si no, «siete» fallaria
    // por el formato y no por pasar del tope
    const ids = (cuantas: number): string[] =>
      Array.from(
        { length: cuantas },
        (_, index) => `${(index + 4).toString(16)}4444444-4444-4444-8444-444444444444`,
      );
    const acepta = (extra: Record<string, unknown>): boolean =>
      studioJobCreateRequestSchema.safeParse({ ...conversacion, ...extra }).success;

    it('acepta hasta seis distintas, y ninguna', () => {
      expect(acepta({ conversationRecall: ids(6) })).toBe(true);
      expect(acepta({ conversationRecall: [] })).toBe(true);
      expect(acepta({ conversationRecall: ids(7) })).toBe(false);
    });

    it('rechaza repetidas, la propia y lo que no es un identificador', () => {
      const [una] = ids(1);
      expect(acepta({ conversationRecall: [una, una] })).toBe(false);
      expect(acepta({ conversationRecall: [conversacion.conversationId] })).toBe(false);
      expect(acepta({ conversationRecall: ['no-es-un-id'] })).toBe(false);
    });

    it('solo una conversacion puede recordar otras, aunque sea una lista vacia', () => {
      expect(
        studioJobCreateRequestSchema.safeParse({ ...base, conversationRecall: [] }).success,
      ).toBe(false);
      expect(
        studioJobCreateRequestSchema.safeParse({ ...base, conversationRecall: ids(1) }).success,
      ).toBe(false);
    });
  });
});
