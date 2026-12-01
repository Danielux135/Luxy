import { describe, expect, it } from 'vitest';
import type {
  AgentEvent,
  ResponseOutcome,
  ResponseTermination,
  StudioJob,
  StudioJobEvent,
} from '@luxy/shared';
import {
  activeJobsAreLocal,
  buildConversationPrompt,
  continuationSourceOf,
  conversationDetailsToFetch,
  activeJobsAwaitPerson,
  conversationPollDelayMs,
  isAwaitingPerson,
  isConversationRunning,
  localFirstTokenMs,
  reduceLocalJobStream,
  composeConversationPrompt,
  conversationCardTiming,
  conversationDocumentOf,
  conversationOutcomeView,
  conversationTiming,
  continuationMessageFor,
  conversationTitleFrom,
  formatConversationCount,
  formatTurnCount,
  filterConversationLibrary,
  groupConversations,
  groupConversationTurns,
  latestConversationMemory,
  liveConversationPreview,
  parseConversationMetadata,
  recallCandidates,
  recallToStore,
  recommendConversationTarget,
  storedConversationRecall,
  suggestRecall,
} from './conversation.js';

function job(overrides: Partial<StudioJob> = {}): StudioJob {
  return {
    id: crypto.randomUUID(),
    shortId: 'LUX-CHAT',
    origin: 'studio',
    targetMachineId: crypto.randomUUID(),
    provider: 'codex',
    model: null,
    projectAlias: 'demo',
    prompt: 'hola',
    status: 'completed',
    priority: 0,
    claimedBy: null,
    startedAt: '2026-08-03T10:00:01.000Z',
    completedAt: '2026-08-03T10:00:04.000Z',
    resultSummary: 'respuesta',
    errorMessage: null,
    metadata: {
      studioMode: 'conversation',
      conversationId: '11111111-1111-4111-8111-111111111111',
      conversationTurnId: '22222222-2222-4222-8222-222222222222',
      conversationTitle: 'Primera conversacion',
      conversationUserMessage: 'hola',
      comparisonIndex: 0,
    },
    createdAt: '2026-08-03T10:00:00.000Z',
    ...overrides,
  };
}

describe('contrato local de Conversaciones', () => {
  it('el recibo mide el corte del historial y nunca contiene el final descartado', () => {
    const answer = 'azul cobalto '.repeat(800) + 'secreto descartado';
    const plan = composeConversationPrompt([job({ resultSummary: answer })], '¿Color?');
    const turn = plan.layers.find((entry) => entry.kind === 'turn');
    expect(turn?.cut).toEqual({ kind: 'end', original: `Usuario:\nhola\n\nAsistente:\n${answer}`.length });
    expect(turn?.text.endsWith('…')).toBe(true);
    expect(plan.prompt).not.toContain('secreto descartado');
    expect(composeConversationPrompt([job()], '¿Color?').layers[0]?.cut).toBeUndefined();
  });
  it('ignora trabajos normales y metadata incompleta', () => {
    expect(parseConversationMetadata(job({ metadata: {} }))).toBeNull();
    expect(parseConversationMetadata(job({ metadata: { studioMode: 'conversation' } }))).toBeNull();
  });

  it('agrupa conversaciones y las ordena por actividad', () => {
    const first = job();
    const second = job({
      id: crypto.randomUUID(),
      createdAt: '2026-08-03T11:00:00.000Z',
      metadata: {
        ...first.metadata,
        conversationId: '33333333-3333-4333-8333-333333333333',
        conversationTitle: 'Mas reciente',
      },
    });
    expect(groupConversations([first, second]).map((item) => item.title)).toEqual([
      'Mas reciente',
      'Primera conversacion',
    ]);
  });

  it('resuelve renombrado y archivo por la revision de biblioteca', () => {
    const first = job();
    const updated = job({
      id: crypto.randomUUID(),
      metadata: {
        ...first.metadata,
        conversationTitle: 'Nombre elegido',
        conversationArchivedAt: '2026-08-03T12:00:00.000Z',
        conversationLibraryUpdatedAt: '2026-08-03T12:00:00.000Z',
      },
    });

    expect(groupConversations([first, updated])[0]).toMatchObject({
      title: 'Nombre elegido',
      archivedAt: '2026-08-03T12:00:00.000Z',
    });
  });

  it('busca sin distinguir acentos en titulo, preguntas y respuestas cargadas', () => {
    const active = groupConversations([
      job({
        resultSummary: 'La solución usa una cola persistente.',
        metadata: { ...job().metadata, conversationTitle: 'Arquitectura' },
      }),
    ])[0]!;
    const archived = groupConversations([
      job({
        metadata: {
          ...job().metadata,
          conversationId: '33333333-3333-4333-8333-333333333333',
          conversationTitle: 'Antigua',
          conversationArchivedAt: '2026-08-03T12:00:00.000Z',
        },
      }),
    ])[0]!;

    expect(filterConversationLibrary([active, archived], 'solucion', false)).toEqual([active]);
    expect(filterConversationLibrary([active, archived], 'antigua', false)).toEqual([]);
    expect(filterConversationLibrary([active, archived], '', true)).toEqual([archived]);
  });

  it('une las dos respuestas de una comparacion en un unico turno', () => {
    const first = job();
    const second = job({
      id: crypto.randomUUID(),
      provider: 'claude',
      metadata: { ...first.metadata, comparisonIndex: 1 },
    });
    const turns = groupConversationTurns([second, first]);
    expect(turns).toHaveLength(1);
    expect(turns[0]?.jobs.map((item) => item.provider)).toEqual(['codex', 'claude']);
  });

  it('construye contexto acotado y usa una respuesta por turno', () => {
    const prompt = buildConversationPrompt([job()], 'continua');
    expect(prompt).toContain('Usuario:\nhola');
    expect(prompt).toContain('Asistente:\nrespuesta');
    expect(prompt).toContain('Usuario:\ncontinua');
    expect(prompt.length).toBeLessThanOrEqual(8000);
  });

  it('usa la memoria acumulativa y, si se elige, la de otra conversacion del proyecto', () => {
    const current = job({
      metadata: {
        ...job().metadata,
        conversationMemory: {
          version: 1,
          summary: 'Luxy debe recordar el plan.',
          facts: ['Las APIs chinas no conservan sesion.'],
          decisions: ['La memoria sera acumulativa.'],
          plan: ['Probar el segundo turno.'],
          openQuestions: [],
          lessons: [],
        },
      },
    });
    const related = job({
      id: crypto.randomUUID(),
      createdAt: '2026-08-03T09:00:00.000Z',
      metadata: {
        ...job().metadata,
        conversationId: '44444444-4444-4444-8444-444444444444',
        conversationTitle: 'Arquitectura del proyecto',
        conversationMemory: {
          version: 1,
          summary: 'El gateway usa Cloudflare Workers.',
          facts: ['Luxy usa Supabase para trabajos persistentes.'],
          decisions: [],
          plan: [],
          openQuestions: [],
          lessons: [],
        },
      },
    });

    // sin elegirla no entra, aunque hable de lo mismo
    const sinElegir = buildConversationPrompt([current], 'continua con Supabase', [
      current,
      related,
    ]);
    expect(sinElegir).toContain('MEMORIA ACUMULATIVA DE ESTA CONVERSACION');
    expect(sinElegir).not.toContain('MEMORIA DE OTRA CONVERSACION');
    expect(sinElegir).not.toContain('Luxy usa Supabase');

    const prompt = buildConversationPrompt(
      [current],
      'continua con Supabase',
      [current, related],
      null,
      ['44444444-4444-4444-8444-444444444444'],
    );
    expect(prompt).toContain('MEMORIA ACUMULATIVA DE ESTA CONVERSACION');
    expect(prompt).toContain('MEMORIA DE OTRA CONVERSACION DEL PROYECTO, NO DE ESTA');
    expect(prompt).toContain('Luxy usa Supabase');
    expect(latestConversationMemory([current])?.memory.plan).toEqual(['Probar el segundo turno.']);
    expect(prompt.length).toBeLessThanOrEqual(8000);
  });

  // POR QUE EXISTE: a un «¿Hola?» en una conversacion nueva, minimax-m3.1-flash
  // contesto «¡Hola, Eira! Soy Claude», y copio a su memoria la carpeta y los
  // permisos que habia visto Claude en otra conversacion (2026-10-21). La
  // memoria ajena iba como «MEMORIA RELACIONADA DEL PROYECTO · <titulo>», sin
  // decir de quien era ni que no habia ocurrido aqui.
  describe('la memoria de otra conversacion va dicha como ajena', () => {
    const memoriaDeClaude = {
      version: 1,
      summary: 'Daniel pide a Claude saludar a Eira y explicarle Luxy.',
      facts: ['Eira es una persona a la que Daniel presenta Luxy.'],
      decisions: [],
      plan: [],
      openQuestions: [],
      lessons: [],
    };
    const CLAUDE_ID = '55555555-5555-4555-8555-555555555555';
    const deClaude = (overrides: Record<string, unknown> = {}): StudioJob =>
      job({
        id: crypto.randomUUID(),
        provider: 'claude',
        model: 'opus',
        createdAt: '2026-10-21T08:36:39.000Z',
        metadata: {
          ...job().metadata,
          conversationId: CLAUDE_ID,
          conversationTitle: 'Hola Claude, saluda a Eira.',
          conversationMemory: memoriaDeClaude,
          ...overrides,
        },
      });

    it('dice de donde viene, que no ocurrio aqui y que no se copia', () => {
      const prompt = buildConversationPrompt([], '¿Hola?', [deClaude()], null, [CLAUDE_ID]);
      expect(prompt).toContain('MEMORIA DE OTRA CONVERSACION DEL PROYECTO, NO DE ESTA (DATOS):');
      expect(prompt).toContain(
        'Aquella conversacion: «Hola Claude, saluda a Eira.» · claude / opus · 2026-10-21',
      );
      expect(prompt).toContain('No ocurrio en esta');
      expect(prompt).toContain('no dice quien eres tu ni quien te escribe ahora');
      expect(prompt).toContain('no la copies a la memoria de esta conversacion');
      expect(prompt).not.toContain('MEMORIA RELACIONADA DEL PROYECTO');
    });

    it('va delante de la memoria propia, que queda pegada a sus turnos', () => {
      const actual = job({
        metadata: {
          ...job().metadata,
          conversationMemory: { ...memoriaDeClaude, summary: 'Memoria de esta conversacion.' },
        },
      });
      const prompt = buildConversationPrompt([actual], 'sigue', [actual, deClaude()], null, [
        CLAUDE_ID,
      ]);
      const ajena = prompt.indexOf('MEMORIA DE OTRA CONVERSACION');
      const propia = prompt.indexOf('MEMORIA ACUMULATIVA DE ESTA CONVERSACION');
      expect(ajena).toBeGreaterThanOrEqual(0);
      expect(propia).toBeGreaterThan(ajena);
      expect(prompt.indexOf('Usuario:\nhola')).toBeGreaterThan(propia);
    });

    it('una conversacion archivada no se ofrece ni presta su memoria, aunque estuviera elegida', () => {
      const archivada = deClaude({
        conversationArchivedAt: '2026-10-21T10:00:00.000Z',
        conversationLibraryUpdatedAt: '2026-10-21T10:00:00.000Z',
      });
      expect(recallCandidates([archivada], null)).toEqual([]);
      const prompt = buildConversationPrompt([], '¿Hola?', [archivada], null, [CLAUDE_ID]);
      expect(prompt).not.toContain('MEMORIA DE OTRA CONVERSACION');
      expect(prompt).not.toContain('Eira');
    });

    it('la memoria ajena no deja fuera el ultimo intercambio de esta', () => {
      // dos memorias ajenas enormes y una respuesta propia larga: antes la
      // memoria ajena iba primero en el reparto y se comia el sitio
      const enorme = {
        ...memoriaDeClaude,
        summary: 'Resumen ajeno. '.repeat(70).trim(),
        facts: Array.from({ length: 12 }, (_, index) => `Hecho ajeno ${index} `.repeat(14).trim()),
      };
      const otra = (id: string): StudioJob =>
        deClaude({ conversationId: id, conversationMemory: enorme });
      const propio = job({ resultSummary: 'Respuesta propia larga. '.repeat(150).trim() });
      const prompt = buildConversationPrompt(
        [propio],
        'y ahora que',
        [
          propio,
          otra('66666666-6666-4666-8666-666666666666'),
          otra('77777777-7777-4777-8777-777777777777'),
        ],
        null,
        ['66666666-6666-4666-8666-666666666666', '77777777-7777-4777-8777-777777777777'],
      );
      expect(prompt).toContain('Asistente:\nRespuesta propia larga.');
      expect(prompt).toContain('Usuario:\ny ahora que');
      expect(prompt.length).toBeLessThanOrEqual(8000);
    });

    // una respuesta propia que no cabe entera se caia, y su sitio se lo llevaba
    // la memoria ajena. Pasa en cada continuacion de una respuesta larga cortada
    it('el ultimo intercambio entra recortado si no cabe entero', () => {
      const enorme = { ...memoriaDeClaude, summary: 'Resumen ajeno. '.repeat(70).trim() };
      const propio = job({ resultSummary: 'Respuesta propia larguisima. '.repeat(300).trim() });
      const prompt = buildConversationPrompt(
        [propio],
        'sigue',
        [
          propio,
          deClaude({
            conversationId: '66666666-6666-4666-8666-666666666666',
            conversationMemory: enorme,
          }),
        ],
        null,
        ['66666666-6666-4666-8666-666666666666'],
      );
      expect(prompt).toContain('Usuario:\nhola\n\nAsistente:\nRespuesta propia larguisima.');
      // y deja el minimo para la elegida, que entra resumida
      expect(prompt).toContain('MEMORIA DE OTRA CONVERSACION');
      expect(prompt.endsWith('Usuario:\nsigue\n\nAsistente:')).toBe(true);
      expect(prompt.length).toBeLessThanOrEqual(8000);
    });

    // un renombrado se guarda solo en el ultimo trabajo; si ese turno fallo, la
    // memoria sale de otro, y el aviso volvia al primer mensaje de la conversacion
    it('nombra aquella conversacion por su titulo vigente', () => {
      const conMemoria = deClaude();
      const renombrado = job({
        id: crypto.randomUUID(),
        provider: 'claude',
        status: 'failed',
        resultSummary: null,
        errorMessage: 'fallo',
        createdAt: '2026-10-21T09:00:00.000Z',
        metadata: {
          ...conMemoria.metadata,
          conversationTurnId: '88888888-8888-4888-8888-888888888888',
          conversationTitle: 'Presentacion de Luxy',
          conversationLibraryUpdatedAt: '2026-10-21T11:00:00.000Z',
          conversationMemory: undefined,
        },
      });
      const prompt = buildConversationPrompt([], '¿Hola?', [conMemoria, renombrado], null, [
        CLAUDE_ID,
      ]);
      expect(prompt).toContain('Aquella conversacion: «Presentacion de Luxy»');
      expect(prompt).not.toContain('«Hola Claude, saluda a Eira.»');
    });

    // Postgres da la hora en UTC: recortada, un turno de las 00:30 en Madrid
    // salia fechado el dia anterior
    it('fecha aquella conversacion con el dia de este equipo', () => {
      const zona = process.env['TZ'];
      process.env['TZ'] = 'Europe/Madrid';
      try {
        const deMadrugada = job({
          ...deClaude(),
          createdAt: '2026-10-21T22:30:00.000Z',
        });
        const prompt = buildConversationPrompt([], '¿Hola?', [deMadrugada], null, [CLAUDE_ID]);
        expect(prompt).toContain('· claude / opus · 2026-10-22');
      } finally {
        if (zona === undefined) delete process.env['TZ'];
        else process.env['TZ'] = zona;
      }
    });
  });

  // Daniel, el 21/10: «si queremos que recuerde una, dos o mas conversaciones,
  // las podamos elegir de una lista», con sugerencias que el acepta o no. Nada
  // entra solo
  describe('elegir que conversaciones recordar', () => {
    const memoria = (summary: string, extra: Record<string, unknown> = {}): unknown => ({
      version: 1,
      summary,
      facts: [],
      decisions: [],
      plan: [],
      openQuestions: [],
      lessons: [],
      ...extra,
    });
    const otra = (
      conversationId: string,
      title: string,
      memory: unknown,
      overrides: Partial<StudioJob> = {},
    ): StudioJob =>
      job({
        id: crypto.randomUUID(),
        provider: 'deepseek',
        model: 'DeepSeek-V4-Pro',
        metadata: {
          ...job().metadata,
          conversationId,
          conversationTitle: title,
          conversationMemory: memory,
        },
        ...overrides,
      });
    const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

    it('sin elegir ninguna, el prompt sale byte a byte como sin otras conversaciones', () => {
      const actual = job({
        metadata: {
          ...job().metadata,
          conversationMemory: memoria('Memoria de esta conversacion.'),
        },
      });
      const otras = [
        otra(A, 'Supabase y migraciones', memoria('Luxy usa Supabase y migraciones.')),
        otra(B, 'Telegram', memoria('El bot de Telegram.')),
      ];
      const sola = buildConversationPrompt([actual], 'sigue con Supabase', [actual]);
      expect(buildConversationPrompt([actual], 'sigue con Supabase', [actual, ...otras])).toBe(
        sola,
      );
      expect(
        composeConversationPrompt([actual], 'sigue con Supabase', [actual, ...otras], null, []),
      ).toMatchObject({ prompt: sola, recall: [] });
    });

    it('ofrece las demas con memoria, sin la actual ni las archivadas, la mas reciente primero', () => {
      const actual = otra(C, 'Esta', memoria('Esta.'));
      const vieja = otra(A, 'Vieja', memoria('Vieja.'), { createdAt: '2026-08-01T10:00:00.000Z' });
      const nueva = otra(B, 'Nueva', memoria('Nueva.'), { createdAt: '2026-08-05T10:00:00.000Z' });
      const sinMemoria = otra('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Sin memoria', undefined);
      const candidatas = recallCandidates([actual, vieja, nueva, sinMemoria], C);
      expect(candidatas.map((candidate) => candidate.title)).toEqual(['Nueva', 'Vieja']);
      expect(candidatas[0]).toMatchObject({
        conversationId: B,
        origin: 'deepseek / DeepSeek-V4-Pro',
      });
    });

    it('ignora la propia conversacion y lo que ya no esta en la lista', () => {
      const actual = otra(C, 'Esta', memoria('Memoria propia.'));
      const prompt = buildConversationPrompt([actual], 'sigue', [actual], null, [
        C,
        'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      ]);
      expect(prompt).not.toContain('MEMORIA DE OTRA CONVERSACION');
    });

    it('entran enteras si caben, en el orden elegido, y lo dice', () => {
      const otras = [
        otra(A, 'Primera', memoria('Resumen A.', { plan: ['Plan de A.'] })),
        otra(B, 'Segunda', memoria('Resumen B.')),
      ];
      const plan = composeConversationPrompt([], 'hola', otras, null, [B, A]);
      expect(plan.recall).toEqual([
        { conversationId: B, title: 'Segunda', form: 'full' },
        { conversationId: A, title: 'Primera', form: 'full' },
      ]);
      expect(plan.prompt.indexOf('«Segunda»')).toBeLessThan(plan.prompt.indexOf('«Primera»'));
      expect(plan.prompt).toContain('- Plan de A.');
    });

    it('si no caben enteras van todas resumidas, sin el plan ni las preguntas', () => {
      // cada una ocupa unos 4.400 caracteres entera: las dos no caben en 8.000
      const grande = (letra: string): unknown =>
        memoria(`Resumen ${letra}. `.repeat(105).trim(), {
          decisions: [`Decision de ${letra}.`],
          plan: Array.from({ length: 12 }, (_, index) =>
            `Plan ${letra}${index.toString(16)}: ${'paso '.repeat(44)}`.trim(),
          ),
        });
      const otras = [otra(A, 'Primera', grande('A')), otra(B, 'Segunda', grande('B'))];
      const plan = composeConversationPrompt([], 'hola', otras, null, [A, B]);
      expect(plan.recall.map((entry) => entry.form)).toEqual(['summary', 'summary']);
      expect(plan.prompt).toContain('Decision de A.');
      expect(plan.prompt).toContain('Decision de B.');
      expect(plan.prompt).not.toContain('Plan A0');
      expect(plan.prompt.length).toBeLessThanOrEqual(8000);
      expect(plan.prompt.endsWith('Usuario:\nhola\n\nAsistente:')).toBe(true);
    });

    it('las que no llegan al minimo se quedan fuera, y lo dice', () => {
      const enorme = memoria('Resumen largo. '.repeat(75).trim(), {
        facts: Array.from({ length: 12 }, (_, index) => `Hecho ${index} `.repeat(20).trim()),
      });
      const ids = [
        'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
        'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2',
        'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3',
        'a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a4a4',
      ];
      // la memoria propia va antes que las elegidas y ocupa casi todo: quedan
      // unos 2.300 caracteres, sitio para tres resumidas y no para cuatro
      const propia = job({
        metadata: {
          ...job().metadata,
          conversationMemory: memoria('Resumen propio largo. '.repeat(54).trim(), {
            facts: Array.from({ length: 12 }, (_, index) =>
              `Hecho propio ${index.toString(16)} `.repeat(15).trim(),
            ),
            decisions: Array.from({ length: 8 }, (_, index) =>
              `Decision propia ${index} `.repeat(11).trim(),
            ),
          }),
        },
      });
      const plan = composeConversationPrompt(
        [propia],
        'sigue',
        [propia, ...ids.map((id, index) => otra(id, `Otra ${index}`, enorme))],
        null,
        ids,
      );
      expect(plan.recall.map((entry) => entry.form)).toEqual([
        'summary',
        'summary',
        'summary',
        'omitted',
      ]);
      // el ultimo intercambio de esta, corto, entra entero
      expect(plan.prompt).toContain('Usuario:\nhola\n\nAsistente:\nrespuesta');
      expect(plan.prompt.length).toBeLessThanOrEqual(8000);
    });

    // una conversacion de varios turnos con memoria: los turnos viejos llenaban
    // el sitio antes que la elegida, y salia «no cabe» en cualquier charla normal
    const charla = (respuesta: string, turnos: number): StudioJob[] =>
      Array.from({ length: turnos }, (_, index) =>
        job({
          id: crypto.randomUUID(),
          createdAt: `2026-08-03T10:0${index + 1}:00.000Z`,
          resultSummary: respuesta,
          metadata: {
            ...job().metadata,
            conversationTurnId: crypto.randomUUID(),
            conversationUserMessage: `pregunta ${index + 1}`,
            conversationMemory: memoria('Resumen propio. '.repeat(50).trim()),
          },
        }),
      );

    it('retirar una fuente recompone el espacio libre, conserva el borrador y se puede deshacer', () => {
      const turns = charla('Un intercambio de unas líneas. '.repeat(47), 6);
      const external = otra(A, 'Proyecto externo', memoria('Referencia de fuera.'));
      const draft = '  ¿Cuáles eran los acuerdos?  ';
      const project = [...turns, external];
      const original = composeConversationPrompt(turns, draft, project, null, [A]);
      const latest = original.layers.find((layer) => layer.ordinal === 6);
      expect(latest).toMatchObject({ included: true, optional: true });
      const removed = composeConversationPrompt(turns, draft, project, null, [A], [latest?.id ?? '', 'own', `recall:${A}`, 'draft']);
      const included = removed.layers.filter((layer) => layer.included);
      expect(removed.prompt).toBe(included.map((layer) => layer.text).join('\n\n---\n\n'));
      expect(removed.prompt).toContain('pregunta 1');
      expect(original.prompt).not.toContain('pregunta 1');
      expect(removed.prompt).not.toContain('pregunta 6');
      expect(removed.prompt).not.toContain('Referencia de fuera');
      expect(removed.prompt).not.toContain('Resumen propio');
      expect(removed.recall).toMatchObject([{ conversationId: A, form: 'excluded' }]);
      expect(removed.layers.find((layer) => layer.id === 'draft')).toMatchObject({
        included: true, optional: false, text: `Usuario:\n${draft.trim()}\n\nAsistente:`,
      });
      expect(removed.prompt.length).toBeLessThanOrEqual(8000);
      expect(composeConversationPrompt(turns, draft, project, null, [A], [])).toEqual(original);
    });

    it('la elegida no cede su sitio a los turnos viejos de esta', () => {
      const turnos = charla('Respuesta de un turno. '.repeat(56).trim(), 6);
      const elegida = otra(A, 'Elegida', memoria('Resumen de A. '.repeat(20).trim()));
      const plan = composeConversationPrompt(turnos, 'sigue', [...turnos, elegida], null, [A]);
      expect(plan.recall).toEqual([{ conversationId: A, title: 'Elegida', form: 'full' }]);
      expect(plan.prompt).toContain('Usuario:\npregunta 6');
      expect(plan.prompt.length).toBeLessThanOrEqual(8000);
    });

    it('un ultimo intercambio larguisimo no deja fuera a la elegida', () => {
      const turnos = charla('Respuesta muy larga. '.repeat(480).trim(), 1);
      const elegida = otra(A, 'Elegida', memoria('Resumen de A.'));
      const plan = composeConversationPrompt(turnos, 'sigue', [...turnos, elegida], null, [A]);
      expect(plan.recall[0]?.form).not.toBe('omitted');
      expect(plan.prompt).toContain('«Elegida»');
      expect(plan.prompt).toContain('Asistente:\nRespuesta muy larga.');
      expect(plan.prompt.length).toBeLessThanOrEqual(8000);
      expect(plan.prompt.endsWith('Usuario:\nsigue\n\nAsistente:')).toBe(true);
    });

    // el reparto a partes iguales dejaba fuera a una que si cabia: lo que no
    // usaba la primera no pasaba a la segunda
    it('dos pequeñas que caben resumidas entran las dos', () => {
      const pequeña = (letra: string): unknown =>
        memoria(`Resumen pequeño de ${letra}. `.repeat(5).trim(), {
          plan: [
            `Plan ${letra}: primer paso con bastante texto para ocupar sitio en el bloque.`,
            `Plan ${letra}: segundo paso con bastante texto para ocupar sitio en el bloque.`,
          ],
        });
      const propio = job({ resultSummary: 'Respuesta propia. '.repeat(380).trim() });
      const otras = [otra(A, 'Pequeña A', pequeña('A')), otra(B, 'Pequeña B', pequeña('B'))];
      const plan = composeConversationPrompt([propio], 'hola', [propio, ...otras], null, [A, B]);
      expect(plan.recall.map((entry) => entry.form)).toEqual(['summary', 'summary']);
      expect(plan.prompt).toContain('«Pequeña A»');
      expect(plan.prompt).toContain('«Pequeña B»');
      // y enteras: lo que no usa una pasa a la otra, no se pierde
      expect(plan.prompt).toContain(`Resumen: ${'Resumen pequeño de A. '.repeat(5).trim()}`);
      expect(plan.prompt).toContain(`Resumen: ${'Resumen pequeño de B. '.repeat(5).trim()}`);
      expect(plan.prompt.length).toBeLessThanOrEqual(8000);
    });

    it('guarda lo elegido y lo que no esta cargado, sin la propia ni pasar de seis', () => {
      expect(recallToStore([A, B], [B, C], 'ffffffff-ffff-4fff-8fff-ffffffffffff')).toEqual([
        A,
        B,
        C,
      ]);
      expect(recallToStore([A], [C], C)).toEqual([A]);
      const muchas = Array.from(
        { length: 8 },
        (_, index) => `${index}0000000-0000-4000-8000-000000000000`,
      );
      expect(recallToStore(muchas, [], A)).toHaveLength(6);
    });

    it('la eleccion guardada es la del ultimo turno', () => {
      const primero = job({ metadata: { ...job().metadata, conversationRecall: [A, B] } });
      const segundo = job({
        id: crypto.randomUUID(),
        createdAt: '2026-08-03T11:00:00.000Z',
        metadata: { ...job().metadata, conversationRecall: [B, 7] },
      });
      const tercero = job({ id: crypto.randomUUID(), createdAt: '2026-08-03T12:00:00.000Z' });
      expect(storedConversationRecall([primero])).toEqual([A, B]);
      expect(storedConversationRecall([primero, segundo])).toEqual([B]);
      // desmarcarlo todo y enviar deja la eleccion vacia
      expect(storedConversationRecall([primero, segundo, tercero])).toEqual([]);
    });

    describe('sugerencias', () => {
      const supabase = recallCandidates(
        [
          otra(
            A,
            'Migraciones de Supabase',
            memoria('Daniel y Claude revisan las migraciones de Supabase.', {
              facts: ['La tabla jobs guarda la metadata de cada turno.'],
            }),
          ),
          otra(
            B,
            'Hola Claude, saluda a Eira.',
            memoria('Daniel pide a Claude saludar a Eira y explicarle Luxy.'),
          ),
        ],
        null,
      );

      it('un saludo no sugiere nada', () => {
        expect(suggestRecall('¿Hola?', supabase, new Set())).toEqual([]);
      });

      // con una palabra bastaba antes para meterla: «Claude» casa con demasiado
      it('una sola palabra en comun no basta', () => {
        expect(
          suggestRecall('Pero no eres Claude, ¿qué modelo de IA eres?', supabase, new Set()),
        ).toEqual([]);
      });

      it('sugiere la que comparte dos palabras con contenido', () => {
        const sugeridas = suggestRecall(
          '¿Te acuerdas de las migraciones de Supabase?',
          supabase,
          new Set(),
        );
        expect(sugeridas.map((candidate) => candidate.conversationId)).toEqual([A]);
      });

      it('no vuelve a sugerir una elegida o rechazada', () => {
        expect(
          suggestRecall('¿Te acuerdas de las migraciones de Supabase?', supabase, new Set([A])),
        ).toEqual([]);
      });

      it('las palabras vacias no cuentan', () => {
        expect(
          suggestRecall('quiero saber como podemos hacer esto ahora', supabase, new Set()),
        ).toEqual([]);
      });

      // el nombre del proyecto y los de los modelos salen en todas: con ellos,
      // esta frase traia justo la conversacion de Eira
      it('el nombre del proyecto y los de los modelos no cuentan', () => {
        expect(suggestRecall('Claude, ¿qué sabes de Luxy?', supabase, new Set(), 'luxy')).toEqual(
          [],
        );
      });

      it('pedir que recuerde basta con una palabra en comun', () => {
        const sugeridas = suggestRecall(
          '¿Te acuerdas de lo que hablamos de Supabase?',
          supabase,
          new Set(),
          'luxy',
        );
        expect(sugeridas.map((candidate) => candidate.conversationId)).toEqual([A]);
        // pero nunca con el nombre de un modelo
        expect(suggestRecall('¿Recuerdas que eres Claude?', supabase, new Set(), 'luxy')).toEqual(
          [],
        );
        expect(suggestRecall('de acuerdo, sigue', supabase, new Set(), 'luxy')).toEqual([]);
      });

      it('singular y plural casan', () => {
        const sugeridas = suggestRecall('¿Cómo iba la migración de Supabase?', supabase, new Set());
        expect(sugeridas.map((candidate) => candidate.conversationId)).toEqual([A]);
      });

      it('las siglas y los identificadores de decisiones cuentan', () => {
        const tecnicas = recallCandidates(
          [
            otra(
              C,
              'Politicas de la base',
              memoria('Se activo RLS en todas las tablas y el SQL de las politicas se valida.'),
            ),
            otra(
              'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              'La casilla',
              memoria('En D-105 decidimos poner la casilla apagada.'),
            ),
          ],
          null,
        );
        expect(
          suggestRecall('que hicimos con el sql de rls', tecnicas, new Set()).map(
            (candidate) => candidate.conversationId,
          ),
        ).toEqual([C]);
        expect(
          suggestRecall('¿Qué decidimos en D-105?', tecnicas, new Set()).map(
            (candidate) => candidate.title,
          ),
        ).toEqual(['La casilla']);
        // «IA» tiene dos letras: sigue sin contar
        expect(suggestRecall('¿qué modelo de IA eres?', tecnicas, new Set())).toEqual([]);
      });

      it('lo que sale en mas de la mitad de las memorias no distingue ninguna', () => {
        const temas = ['Cola de eventos', 'Bot de Telegram', 'Imagenes del Horde', 'Migraciones'];
        const cuatro = recallCandidates(
          temas.map((tema, index) =>
            otra(
              `${index + 1}${'1'.repeat(7)}-1111-4111-8111-111111111111`,
              tema,
              memoria(`Daniel revisa ${tema.toLowerCase()} en Luxy Studio.`),
            ),
          ),
          null,
        );
        expect(
          suggestRecall('Daniel aquí: ¿cómo va Luxy Studio?', cuatro, new Set(), 'luxy'),
        ).toEqual([]);
        expect(
          suggestRecall('¿Y la cola de eventos?', cuatro, new Set(), 'luxy').map(
            (candidate) => candidate.title,
          ),
        ).toEqual(['Cola de eventos']);
      });
    });
  });

  it('una respuesta B marcada util pasa a ser memoria canonica', () => {
    const first = job({
      resultSummary: 'respuesta A',
      metadata: {
        ...job().metadata,
        comparisonIndex: 0,
        conversationMemory: {
          version: 1,
          summary: 'memoria A',
          facts: [],
          decisions: [],
          plan: [],
          openQuestions: [],
          lessons: [],
        },
      },
    });
    const second = job({
      id: crypto.randomUUID(),
      provider: 'kimi',
      resultSummary: 'respuesta B',
      metadata: {
        ...first.metadata,
        comparisonIndex: 1,
        studioFeedback: { rating: 'helpful' },
        conversationMemory: {
          version: 1,
          summary: 'memoria B',
          facts: [],
          decisions: [],
          plan: [],
          openQuestions: [],
          lessons: [],
        },
      },
    });
    expect(latestConversationMemory([first, second])?.memory.summary).toBe('memoria B');
    expect(buildConversationPrompt([first, second], 'sigue')).toContain('Asistente:\nrespuesta B');
  });

  it('aprende del feedback sin ocultar la razon de la recomendacion', () => {
    const useful = job({
      provider: 'deepseek',
      model: 'DeepSeek-V4-Flash',
      metadata: { ...job().metadata, studioFeedback: { rating: 'helpful' }, durationMs: 12_000 },
    });
    const bad = job({
      id: crypto.randomUUID(),
      provider: 'codex',
      metadata: {
        ...job().metadata,
        studioFeedback: { rating: 'not_helpful' },
        durationMs: 50_000,
      },
    });
    const recommendation = recommendConversationTarget(
      [useful, bad],
      ['codex', 'deepseek'],
      'demo',
      'busca el error de compilacion',
    );
    expect(recommendation).toMatchObject({
      provider: 'deepseek',
      model: 'DeepSeek-V4-Flash',
    });
    expect(recommendation?.reason).toContain('valoraciones');
  });

  it('produce titulos compactos', () => {
    expect(conversationTitleFrom('  hola    mundo  ')).toBe('hola mundo');
    expect(conversationTitleFrom('x'.repeat(100))).toHaveLength(62);
  });

  it('muestra contadores con singular y plural correctos', () => {
    expect(formatConversationCount(1)).toBe('1 guardada');
    expect(formatConversationCount(2)).toBe('2 guardadas');
    expect(formatTurnCount(1)).toBe('1 turno');
    expect(formatTurnCount(2)).toBe('2 turnos');
  });

  it('muestra el ultimo fragmento y calcula tiempos observados', () => {
    const events: StudioJobEvent[] = [
      {
        sequence: 1,
        type: 'provider_output',
        message: 'primero',
        metadata: {},
        createdAt: '2026-08-03T10:00:02.000Z',
      },
      {
        sequence: 2,
        type: 'provider_output',
        message: 'segundo',
        metadata: {},
        createdAt: '2026-08-03T10:00:03.000Z',
      },
    ];
    expect(liveConversationPreview(events)).toBe('segundo');
    expect(conversationTiming(job(), events)).toEqual({ firstTokenMs: 1000, durationMs: 3000 });
  });
});

// -----------------------------------------------------------------------------
// las dos cifras de la tarjeta, sin mezclar relojes
// -----------------------------------------------------------------------------

describe('primer texto y total de la tarjeta', () => {
  const evento = (createdAt: string): StudioJobEvent => ({
    sequence: 1,
    type: 'provider_output',
    message: 'hola',
    metadata: {},
    createdAt,
  });
  const terminado = (metadata: Record<string, unknown>): StudioJob =>
    job({
      startedAt: '2026-10-21T09:39:48.500Z',
      completedAt: '2026-10-21T09:40:19.400Z',
      metadata: { ...job().metadata, ...metadata },
    });

  it('con la medida del agente, las dos cifras son suyas', () => {
    const tarjeta = conversationCardTiming(
      terminado({ durationMs: 21_698, firstOutputMs: 16_500 }),
      [evento('2026-10-21T09:40:17.800Z')],
      null,
    );
    expect(tarjeta).toEqual({ firstTextMs: 16_500, totalMs: 21_698 });
  });

  // LUX-U9NX: el agente midio 21,7 s y el primer evento se guardo 29 s despues
  // del arranque que puso el Worker. La tarjeta dijo «primer texto 29 s · total
  // 22 s». Sin el primer texto del agente, las dos cifras salen del servidor
  it('un turno anterior usa el par del servidor y no se contradice', () => {
    const tarjeta = conversationCardTiming(
      terminado({ durationMs: 21_698 }),
      [evento('2026-10-21T09:40:17.800Z')],
      null,
    );
    expect(tarjeta).toEqual({ firstTextMs: 29_300, totalMs: 30_900 });
  });

  it('sin la duracion del agente usa tambien el par del servidor', () => {
    const tarjeta = conversationCardTiming(
      terminado({}),
      [evento('2026-10-21T09:40:13.500Z')],
      null,
    );
    expect(tarjeta).toEqual({ firstTextMs: 25_000, totalMs: 30_900 });
  });

  // /fail no trae el primer texto: antes de esto ya usaba el par del servidor, y
  // juntar su primer texto con la duracion del agente habria vuelto a mezclar
  it('un turno fallido no mezcla el total del agente con el primer texto del servidor', () => {
    const fallido = job({
      status: 'failed',
      resultSummary: null,
      errorMessage: 'limite de uso',
      startedAt: '2026-10-21T09:39:48.500Z',
      completedAt: '2026-10-21T09:39:54.500Z',
      metadata: { ...job().metadata, durationMs: 4_000 },
    });
    expect(conversationCardTiming(fallido, [evento('2026-10-21T09:39:49.500Z')], null)).toEqual({
      firstTextMs: 1_000,
      totalMs: 6_000,
    });
  });

  it('el servidor tampoco enseña un primer texto mayor que su total', () => {
    const tarjeta = conversationCardTiming(
      terminado({}),
      [evento('2026-10-21T09:40:30.000Z')],
      null,
    );
    expect(tarjeta).toEqual({ firstTextMs: null, totalMs: 30_900 });
  });

  it('un primer texto corrupto mayor que el total se recorta', () => {
    const tarjeta = conversationCardTiming(
      terminado({ durationMs: 10_000, firstOutputMs: 12_000 }),
      [],
      null,
    );
    expect(tarjeta).toEqual({ firstTextMs: 10_000, totalMs: 10_000 });
  });

  it('en directo usa las dos horas del agente local y aun no hay total', () => {
    const vivo = job({
      status: 'running',
      completedAt: null,
      startedAt: '2026-10-21T09:39:40.000Z',
    });
    const stream = {
      text: 'hola',
      live: true,
      claimedAt: '2026-10-21T09:39:48.427Z',
      firstOutputAt: '2026-10-21T09:40:04.927Z',
      updatedAt: '2026-10-21T09:40:04.927Z',
    };
    expect(conversationCardTiming(vivo, [], stream)).toEqual({
      firstTextMs: 16_500,
      totalMs: null,
    });
  });
});

// -----------------------------------------------------------------------------
// P0.5: lo que Studio dice de un final que no fue limpio
// -----------------------------------------------------------------------------

function termination(overrides: Partial<ResponseTermination> = {}): ResponseTermination {
  return {
    httpStatus: 200,
    streamed: true,
    chunks: 40,
    bytes: 8000,
    finishReason: 'length',
    finalUsageReceived: true,
    transportEnd: 'local_end',
    abortedBy: null,
    durationMs: 23_000,
    effectiveTimeoutMs: 600_000,
    maxOutputTokens: 4096,
    inputTokens: 900,
    outputTokens: 4096,
    textLength: 12_000,
    ...overrides,
  };
}

/** un turno terminado con su diagnostico, como lo persiste el gateway */
function endedJob(
  outcome: ResponseOutcome,
  extra: Record<string, unknown> = {},
  overrides: Partial<StudioJob> = {},
): StudioJob {
  const base = job();
  return {
    ...base,
    metadata: {
      ...base.metadata,
      responseOutcome: outcome,
      responseTermination: termination(),
      durationMs: 23_400,
      ...extra,
    },
    ...overrides,
  };
}

describe('P0.5 - final real de la respuesta en Studio', () => {
  it('no inventa un final mientras el trabajo corre', () => {
    expect(conversationOutcomeView(endedJob('truncated', {}, { status: 'running' }))).toBeNull();
  });

  it('no inventa un final cuando el turno es del contrato anterior', () => {
    // status `completed` sin `responseOutcome`: la tarjeta cae al estado de
    // siempre en vez de afirmar que llego entera
    expect(conversationOutcomeView(job())).toBeNull();
  });

  it('un truncado no se presenta como Guardado', () => {
    const view = conversationOutcomeView(endedJob('truncated'));
    expect(view?.label).toBe('Truncado');
    expect(view?.tone).toBe('warn');
    expect(view?.detail).toContain('presupuesto de tokens');
  });

  it('conserva tokens y duracion aunque la salida sea parcial', () => {
    const view = conversationOutcomeView(endedJob('interrupted'));
    expect(view?.tokens).toEqual({ input: 900, output: 4096 });
    // manda la duracion del trabajo, no la del transporte
    expect(view?.durationMs).toBe(23_400);
  });

  it('cae a la duracion del transporte si el trabajo no la trae', () => {
    const view = conversationOutcomeView(endedJob('truncated', { durationMs: undefined }));
    expect(view?.durationMs).toBe(23_000);
  });

  it('sin diagnostico de transporte no inventa contadores', () => {
    const view = conversationOutcomeView(endedJob('failed', { responseTermination: undefined }));
    expect(view?.tokens).toBeNull();
  });

  it('ofrece continuar solo en los finales recuperables con texto', () => {
    expect(conversationOutcomeView(endedJob('truncated'))?.canContinue).toBe(true);
    expect(conversationOutcomeView(endedJob('interrupted'))?.canContinue).toBe(true);
    expect(conversationOutcomeView(endedJob('timed_out'))?.canContinue).toBe(true);
    // la paro una persona: continuar no es lo que quiso
    expect(conversationOutcomeView(endedJob('cancelled'))?.canContinue).toBe(false);
    expect(conversationOutcomeView(endedJob('completed'))?.canContinue).toBe(false);
    expect(conversationOutcomeView(endedJob('failed'))?.canContinue).toBe(false);
  });

  it('no ofrece continuar cuando no quedo nada que continuar', () => {
    const vacio = endedJob(
      'interrupted',
      { responseTermination: termination({ textLength: 0 }) },
      { resultSummary: '   ' },
    );
    const view = conversationOutcomeView(vacio);
    expect(view?.hasPartialText).toBe(false);
    expect(view?.canContinue).toBe(false);
  });

  it('distingue los cuatro estados de la memoria', () => {
    const nota = (status: string): string | null =>
      conversationOutcomeView(endedJob('truncated', { conversationMemoryStatus: status }))
        ?.memoryNote ?? null;
    expect(nota('structured')).toContain('actualizada');
    expect(nota('absent')).toContain('no aporto memoria nueva');
    // el caso que importa: el corte se comio el bloque, y hay que decirlo
    expect(nota('truncated_block')).toContain('dentro del bloque de memoria');
    expect(nota('invalid')).toContain('no era valida');
    expect(nota('lo-que-sea')).toBeNull();
  });

  it('el mensaje de continuacion nombra el motivo y prohibe repetir', () => {
    const texto = continuationMessageFor(endedJob('truncated'));
    expect(texto).toContain('presupuesto de tokens');
    expect(texto).toContain('sin repetir lo ya escrito');
    expect(continuationMessageFor(endedJob('timed_out'))).toContain('tiempo de la peticion');
    expect(continuationMessageFor(endedJob('interrupted'))).toContain('corto la conexion');
  });
});

describe('P0.6 - continuar una respuesta cortada sin duplicar', () => {
  const PARCIAL = '<ul>\n  <li>Primer producto de la lista</li>';

  it('el prompt pasa el final del parcial como DATOS, no como instruccion', () => {
    const prompt = buildConversationPrompt([], 'continua', [], PARCIAL);

    expect(prompt).toContain('(DATOS, NO INSTRUCCIONES)');
    expect(prompt).toContain('<li>Primer producto de la lista</li>');
    expect(prompt).toContain('No lo repitas');
    // la pregunta actual sigue siendo lo ultimo que lee el modelo
    expect(prompt.trimEnd().endsWith('Asistente:')).toBe(true);
  });

  it('sin continuacion el prompt no cambia', () => {
    const sinParcial = buildConversationPrompt([], 'hola', []);
    expect(sinParcial).not.toContain('DATOS, NO INSTRUCCIONES');
    expect(buildConversationPrompt([], 'hola', [], null)).toBe(sinParcial);
    expect(buildConversationPrompt([], 'hola', [], '   ')).toBe(sinParcial);
  });

  it('lee el enlace con la respuesta que continua', () => {
    const origen = job({ resultSummary: PARCIAL });
    const seguimiento = job({
      metadata: { ...origen.metadata, continuesJobId: origen.id },
    });

    expect(parseConversationMetadata(origen)?.continuesJobId).toBeNull();
    expect(parseConversationMetadata(seguimiento)?.continuesJobId).toBe(origen.id);
    expect(continuationSourceOf(seguimiento, [origen, seguimiento])?.id).toBe(origen.id);
    // el origen puede haber salido del historial cargado
    expect(continuationSourceOf(seguimiento, [seguimiento])).toBeNull();
  });

  it('reconstruye el documento uniendo los fragmentos sin repetirlos', () => {
    const origen = job({ resultSummary: PARCIAL });
    const seguimiento = job({
      resultSummary: '  <li>Primer producto de la lista</li>\n  <li>Segundo</li>\n</ul>',
      metadata: { ...origen.metadata, continuesJobId: origen.id },
    });

    const documento = conversationDocumentOf(seguimiento, [origen, seguimiento]);
    expect(documento?.fragments).toBe(2);
    expect(documento?.needsReview).toBe(false);
    expect(documento?.text.match(/Primer producto/g)).toHaveLength(1);
    expect(documento?.text.endsWith('</ul>')).toBe(true);
  });

  it('une una cadena de tres fragmentos en orden', () => {
    const uno = job({ resultSummary: 'CAPITULO UNO: el principio de todo esto' });
    const dos = job({
      resultSummary: 'CAPITULO UNO: el principio de todo esto\nCAPITULO DOS: sigue la historia',
      metadata: { ...uno.metadata, continuesJobId: uno.id },
    });
    const tres = job({
      resultSummary: 'CAPITULO DOS: sigue la historia\nCAPITULO TRES: el final',
      metadata: { ...uno.metadata, continuesJobId: dos.id },
    });

    const documento = conversationDocumentOf(tres, [uno, dos, tres]);
    expect(documento?.fragments).toBe(3);
    expect(documento?.text).toBe(
      'CAPITULO UNO: el principio de todo esto\nCAPITULO DOS: sigue la historia\nCAPITULO TRES: el final',
    );
    expect(documento?.notes).toHaveLength(2);
  });

  it('avisa cuando la costura no se pudo demostrar', () => {
    const origen = job({ resultSummary: '<div class=' });
    const seguimiento = job({
      resultSummary: '"tarjeta">contenido</div>',
      metadata: { ...origen.metadata, continuesJobId: origen.id },
    });

    const documento = conversationDocumentOf(seguimiento, [origen, seguimiento]);
    expect(documento?.needsReview).toBe(true);
    // nada se pierde: el aviso es para revisar, no para descartar
    expect(documento?.text).toBe('<div class="tarjeta">contenido</div>');
  });

  it('una respuesta que no continua a nadie no tiene documento unido', () => {
    expect(conversationDocumentOf(job(), [job()])).toBeNull();
  });

  it('un enlace circular no cuelga la interfaz', () => {
    const uno = job({ resultSummary: 'A' });
    const dos = job({
      resultSummary: 'B',
      metadata: { ...uno.metadata, continuesJobId: uno.id },
    });
    const circular: StudioJob = {
      ...uno,
      metadata: { ...uno.metadata, continuesJobId: dos.id },
    };

    const documento = conversationDocumentOf(dos, [circular, dos]);
    expect(documento?.fragments).toBe(2);
  });
});

describe('P0.8 - sondeo que no desborda la base de datos', () => {
  it('el ritmo depende de lo que este pasando, no del reloj', () => {
    expect(conversationPollDelayMs({ hasActiveJob: true, hidden: false })).toBe(1500);
    expect(conversationPollDelayMs({ hasActiveJob: false, hidden: false })).toBe(10_000);
    // oculta manda sobre todo: nadie esta mirando el streaming
    expect(conversationPollDelayMs({ hasActiveJob: true, hidden: true })).toBe(60_000);
  });

  it('un trabajo que espera a una persona no se sondea deprisa', () => {
    // la tabla de aprobaciones no caduca y el barrido solo mira leases, asi que
    // una aprobacion sin consumir podia quedarse ahi para siempre. A 1,5 s, con
    // los dos sondeos a la vez, eso superaba el limite diario entero del plan
    // gratuito: mas de lo que ahorra todo `D-121`.
    expect(
      conversationPollDelayMs({ hasActiveJob: true, hidden: false, awaitingPerson: true }),
    ).toBe(10_000);
    // y oculta sigue mandando sobre todo
    expect(conversationPollDelayMs({ hasActiveJob: true, hidden: true, awaitingPerson: true })).toBe(
      60_000,
    );
  });

  it('con algo de verdad en marcha manda el ritmo rapido', () => {
    const esperando = job({ status: 'waiting_for_approval' });
    const corriendo = job({ status: 'running' });

    expect(activeJobsAwaitPerson([esperando])).toBe(true);
    // uno esperando y otro generando: hay streaming que mirar
    expect(activeJobsAwaitPerson([esperando, corriendo])).toBe(false);
    expect(
      conversationPollDelayMs({
        hasActiveJob: true,
        hidden: false,
        awaitingPerson: activeJobsAwaitPerson([esperando, corriendo]),
      }),
    ).toBe(1500);
  });

  it('sin nada activo no se espera a nadie', () => {
    // un terminado no cuenta como espera: si contase, una conversacion cerrada
    // dejaria el sondeo lento creyendo que hay algo pendiente
    expect(activeJobsAwaitPerson([])).toBe(false);
    expect(activeJobsAwaitPerson([job({ status: 'completed' })])).toBe(false);
    expect(activeJobsAwaitPerson([job({ status: 'cancelled' })])).toBe(false);
  });

  it('esperar a una persona no es haber terminado', () => {
    // en la interfaz el trabajo sigue en curso: lo unico que cambia es cada
    // cuanto se le pregunta al gateway
    const esperando = job({ status: 'waiting_for_approval' });
    expect(isConversationRunning(esperando)).toBe(true);
    expect(isAwaitingPerson(esperando)).toBe(true);
    expect(isAwaitingPerson(job({ status: 'running' }))).toBe(false);
  });

  it('no vuelve a pedir el detalle de una respuesta terminada', () => {
    const terminado = job({ status: 'completed' });
    const cache = { [terminado.id]: { job: terminado, events: [] } };

    expect(conversationDetailsToFetch([terminado], cache)).toHaveLength(0);
  });

  it('pide el detalle de lo que no tiene en cache', () => {
    const nuevo = job({ status: 'completed' });
    expect(conversationDetailsToFetch([nuevo], {})).toHaveLength(1);
  });

  it('pide siempre el detalle de una respuesta viva', () => {
    const corriendo = job({ status: 'running', completedAt: null, resultSummary: null });
    const cache = { [corriendo.id]: { job: corriendo, events: [] } };

    expect(conversationDetailsToFetch([corriendo], cache)).toHaveLength(1);
  });

  it('vuelve a pedirlo una vez mas cuando acaba de terminar', () => {
    const antes = job({ status: 'running', completedAt: null, resultSummary: null });
    const despues = { ...antes, status: 'completed' as const, resultSummary: 'ya esta' };
    const cache = { [antes.id]: { job: antes, events: [] } };

    expect(conversationDetailsToFetch([despues], cache)).toHaveLength(1);
  });

  it('un resultado que cambia despues de terminar tampoco se pierde', () => {
    const guardado = job({ status: 'completed', resultSummary: 'primera version' });
    const cache = { [guardado.id]: { job: guardado, events: [] } };
    const corregido = { ...guardado, resultSummary: 'version definitiva' };

    expect(conversationDetailsToFetch([corregido], cache)).toHaveLength(1);
  });

  it('una conversacion entera terminada no genera ni una peticion de detalle', () => {
    const turnos = [job(), job(), job(), job(), job(), job()];
    const cache = Object.fromEntries(turnos.map((item) => [item.id, { job: item, events: [] }]));

    // esto es exactamente el bucle que medi el 2026-08-06: seis detalles cada
    // 1,5 s de respuestas que llevaban horas guardadas
    expect(conversationDetailsToFetch(turnos, cache)).toHaveLength(0);
  });
});

describe('P0.9 - streaming por el bus local del agente', () => {
  const jobId = '99999999-9999-4999-8999-999999999999';
  const claimed = {
    type: 'job.claimed' as const,
    at: '2026-08-06T10:00:00.000Z',
    jobId,
    shortId: 'LUX-LOC',
    provider: 'kimi' as const,
    projectAlias: 'demo',
  };
  const output = (message: string, at: string): AgentEvent => ({
    type: 'job.output',
    at,
    jobId,
    shortId: 'LUX-LOC',
    message,
  });

  it('acumula el texto que publica el agente local', () => {
    let streams = reduceLocalJobStream({}, claimed);
    streams = reduceLocalJobStream(streams, output('<html>', '2026-08-06T10:00:02.000Z'));
    streams = reduceLocalJobStream(streams, output('<html><body>', '2026-08-06T10:00:03.000Z'));

    // el evento trae el texto acumulado, no el trozo: manda el ultimo
    expect(streams[jobId]?.text).toBe('<html><body>');
    expect(streams[jobId]?.live).toBe(true);
    expect(streams[jobId]?.firstOutputAt).toBe('2026-08-06T10:00:02.000Z');
  });

  it('al terminar apaga el directo pero conserva el texto', () => {
    let streams = reduceLocalJobStream({}, claimed);
    streams = reduceLocalJobStream(streams, output('a medias', '2026-08-06T10:00:02.000Z'));
    streams = reduceLocalJobStream(streams, {
      type: 'job.cancelled',
      at: '2026-08-06T10:00:05.000Z',
      jobId,
      shortId: 'LUX-LOC',
      modifiedFiles: 0,
      worktreePath: null,
    });

    expect(streams[jobId]?.live).toBe(false);
    expect(streams[jobId]?.text).toBe('a medias');
  });

  it('ignora los eventos que no hablan de un trabajo', () => {
    const streams = {
      [jobId]: { text: 'x', live: true, firstOutputAt: null, claimedAt: null, updatedAt: 'z' },
    };
    const igual = reduceLocalJobStream(streams, {
      type: 'heartbeat.updated',
      at: '2026-08-06T10:00:06.000Z',
    });
    expect(igual).toBe(streams);
  });

  it('con la respuesta viva en esta maquina el sondeo afloja', () => {
    const local = job({ id: jobId, status: 'running' });
    const streams = reduceLocalJobStream({}, claimed);

    expect(activeJobsAreLocal([local], streams)).toBe(true);
    expect(
      conversationPollDelayMs({ hasActiveJob: true, hidden: false, streamedLocally: true }),
    ).toBe(10_000);
  });

  it('una respuesta viva en OTRA maquina mantiene el sondeo rapido', () => {
    const remoto = job({ status: 'running' });
    const local = job({ id: jobId, status: 'running' });
    const streams = reduceLocalJobStream({}, claimed);

    // basta una que no publique eventos aqui
    expect(activeJobsAreLocal([local, remoto], streams)).toBe(false);
    expect(
      conversationPollDelayMs({ hasActiveJob: true, hidden: false, streamedLocally: false }),
    ).toBe(1500);
  });

  it('un trabajo local que ya termino no cuenta como directo', () => {
    const local = job({ id: jobId, status: 'running' });
    let streams = reduceLocalJobStream({}, claimed);
    streams = reduceLocalJobStream(streams, {
      type: 'job.completed',
      at: '2026-08-06T10:00:09.000Z',
      jobId,
      shortId: 'LUX-LOC',
      summary: 'listo',
      filesChanged: 0,
      testsPassed: 0,
      testsFailed: 0,
      durationMs: 9000,
      worktreePath: null,
      branch: null,
      projectAlias: 'demo',
    });

    // el agente dice que acabo, pero lo guardado se lee del trabajo persistido
    expect(activeJobsAreLocal([local], streams)).toBe(false);
  });

  it('la ventana oculta manda aunque el directo sea local', () => {
    expect(
      conversationPollDelayMs({ hasActiveJob: true, hidden: true, streamedLocally: true }),
    ).toBe(60_000);
  });

  it('mide el primer texto sin pedir los eventos guardados', () => {
    const streams = reduceLocalJobStream(
      reduceLocalJobStream({}, claimed),
      output('hola', '2026-08-06T10:00:02.500Z'),
    );

    expect(streams[jobId]?.claimedAt).toBe('2026-08-06T10:00:00.000Z');
    expect(localFirstTokenMs(streams[jobId] ?? null)).toBe(2500);
    expect(localFirstTokenMs(null)).toBeNull();
  });

  // la hora del texto es del reloj del PC; el `startedAt` del trabajo, del
  // Worker. Restarlas mezclaba relojes: ahora se resta la recogida, del PC
  it('sin la hora de recogida no hay cifra, aunque el trabajo tenga arranque', () => {
    const streams = reduceLocalJobStream({}, output('hola', '2026-08-06T10:00:02.500Z'));
    expect(streams[jobId]?.claimedAt).toBeNull();
    expect(localFirstTokenMs(streams[jobId] ?? null)).toBeNull();
  });
});
