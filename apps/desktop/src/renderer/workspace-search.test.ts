import { describe, expect, it } from 'vitest';
import { desktopSections } from './desktop-navigation.js';
import { finderMarks, indexWorkspace, workspaceHits } from './workspace-search.js';
import { workspaceJob } from './workspace-job.fixture.js';

describe('explorador del escritorio', () => {
  it('abre directamente las preferencias de la isla al buscar su posición', () => {
    expect(workspaceHits('posición isla', [])[0]?.target).toEqual({
      section: 'ajustes', intent: 'island', recordId: null, projectScope: null,
    });
  });
  it('permite examinar un tipo antes de escribir y guarda el contexto de la respuesta encontrada', () => {
    const chat = workspaceJob();
    const task = workspaceJob({ id: 'task', prompt: 'Tipografía del proyecto', metadata: {} });
    const indexed = indexWorkspace([chat, task], {});
    expect(workspaceHits('', indexed, 'chats').map((hit) => hit.kind)).toEqual([
      'Hilo',
      'Pregunta',
    ]);
    expect(workspaceHits('tipografia', indexed, 'work').map((hit) => hit.key)).toEqual([
      'job-task',
    ]);
    const [question] = workspaceHits('tipografia', indexed, 'chats');
    expect(question?.preview).toEqual({
      context: 'Notas de diseño · Proyecto norte · Activas',
      source: 'Respuesta de Modelo A',
      excerpt: 'La prueba de tipografía mejora la lectura.',
    });
    expect(workspaceHits('tipografia', indexed, 'navigation')).toEqual([]);
  });
  it('trae al extracto la coincidencia aunque esté al final de una petición larga', () => {
    const prompt = 'Texto anterior. '.repeat(60) + 'Punto de encuentro en el margen interior.';
    const task = workspaceJob({ prompt, metadata: {} });
    const [hit] = workspaceHits('encuentro', indexWorkspace([task], {}), 'work');
    expect(hit?.preview?.excerpt).toMatch(/^… .*Punto de encuentro/);
    expect(hit?.label).not.toContain('encuentro');
  });
  it('resalta las palabras reales sin perder signos, acentos ni espacios', () => {
    const value = 'Un margen  óptico, aquí.';
    const marks = finderMarks(value, 'MARGEN optico');
    expect(marks.map((part) => part.text).join('')).toBe(value);
    expect(marks.filter((part) => part.match).map((part) => part.text)).toEqual([
      'margen',
      'óptico,',
    ]);
    expect(finderMarks(value, '')).toEqual([{ text: value, match: false }]);
  });
  it('un modo desconocido no se convierte en un trabajo navegable', () => {
    const hidden = workspaceJob({ metadata: { studioMode: 'private' }, prompt: 'texto ajeno' });
    expect(workspaceHits('ajeno', indexWorkspace([hidden], {}))).toEqual([]);
  });
  it('da acceso a cada espacio y abre el formulario de las acciones', () => {
    const home = workspaceHits('', []);
    expect(home.filter((hit) => hit.kind === 'Espacio').map((hit) => hit.target.section)).toEqual(
      desktopSections.map((item) => item.id),
    );
    expect(workspaceHits('escribir', [])[0]?.target.intent).toBe('compose');
    expect(workspaceHits('preparar', [])[0]?.target.section).toBe('trabajos');
    expect(workspaceHits('archivadas', [])[0]?.target.intent).toBe('archive');
    expect(workspaceHits('papelera', [])[0]?.target).toMatchObject({
      section: 'privado',
      intent: 'trash',
    });
  });
  it('encuentra por la respuesta de la comparación y lleva al turno preciso incluso si está archivado', () => {
    const job = workspaceJob();
    const other = workspaceJob({
      id: 'source-two',
      model: 'Modelo B',
      resultSummary: 'Dejaría un margen óptico en el pliego.',
      metadata: { ...job.metadata, comparisonIndex: 1, conversationArchivedAt: job.createdAt },
    });
    const index = indexWorkspace([other, job], {});
    const [hit] = workspaceHits('margen optico', index);
    expect(hit?.target).toEqual({
      section: 'conversaciones',
      projectScope: null,
      recordId: 'thread',
      turnId: 'turn',
    });
    expect(hit?.detail).toContain('Modelo B');
    expect(hit?.detail).toContain('margen óptico');
    expect(workspaceHits('cambiarias', index)).toHaveLength(1);
  });
  it('descarta conversaciones dañadas y evaluaciones, y localiza los trabajos por alias o identificador corto', () => {
    const jobs = [
      workspaceJob({ metadata: { studioMode: 'conversation' }, prompt: 'fragmento roto' }),
      workspaceJob({ metadata: { studioMode: 'evaluation' }, prompt: 'ensayo interno' }),
      workspaceJob({
        id: 'work',
        shortId: 'LUX-PAPEL',
        prompt: 'Preparar el pliego',
        metadata: {},
      }),
    ];
    const index = indexWorkspace(jobs, {});
    expect(workspaceHits('fragmento roto', index)).toHaveLength(0);
    expect(workspaceHits('ensayo interno', index)).toHaveLength(0);
    expect(workspaceHits('lux-papel', index)[0]?.target.recordId).toBe('work');
    expect(workspaceHits('norte', index)[0]?.target.recordId).toBe('work');
  });
});
