import type { StudioJob } from '@luxy/shared';
import { describe, expect, it } from 'vitest';
import { groupConversations } from '../conversation.js';
import { atlasChart, atlasDay, atlasProject, atlasStation, buildProjectAtlas } from './project-atlas.js';

function job(id: string, projectAlias = 'norte', createdAt = '2026-11-01T12:00:00', metadata: StudioJob['metadata'] = {}): StudioJob {
  return {
    id, projectAlias, createdAt, metadata, shortId: 'LUX-' + id, origin: 'studio', targetMachineId: null,
    provider: 'codex', model: null, prompt: 'Preparar el informe', status: 'completed', priority: 0,
    claimedBy: null, startedAt: null, completedAt: null, resultSummary: null, errorMessage: null,
  };
}

const thread = { studioMode: 'conversation', conversationId: 'hilo', conversationTurnId: 'turno',
  conversationTitle: 'Notas del proyecto', conversationUserMessage: 'El borrador', comparisonIndex: 0 };
const diff = { worktreePath: 'carpeta', branch: 'cambios', filesChanged: 2 };

function atlas(jobs: StudioJob[]) {
  return buildProjectAtlas(jobs, groupConversations(jobs), []);
}

describe('atlas de actividad de Studio', () => {
  it('sitúa un hilo con comparación, cambio de proyecto y archivo una sola vez y abre por su id de conversación', () => {
    const jobs = [
      job('a', 'sur', undefined, thread),
      job('b', 'sur', undefined, { ...thread, comparisonIndex: 1 }),
      job('c', 'norte', '2026-11-02T12:00:00', {
        ...thread, conversationTurnId: 'turno-2', conversationTitle: 'Informe final', conversationArchivedAt: '2026-11-03',
      }),
      job('d', 'norte'),
    ];
    const { projects } = atlas(jobs);
    expect(projects).toHaveLength(1);
    expect(projects[0]?.alias).toBe('norte');
    expect(projects[0]?.entries).toMatchObject([
      { id: 'hilo', kind: 'thread', title: 'Informe final', detail: 'Archivada', day: '2026-11-02' },
      { id: 'd', kind: 'job' },
    ]);
  });

  it('separa las revisiones de los trabajos resueltos, aparta una conversación ilegible y conserva los demás', () => {
    const original = job('pendiente', 'sur', undefined, diff);
    const { projects, unreadable } = atlas([
      original, original, job('roto', 'sur', undefined, { studioMode: 'conversation' }),
      job('aplicado', 'sur', undefined, { ...diff, studioDecision: { action: 'commit', state: 'applied' } }),
    ]);
    expect(unreadable).toBe(1);
    expect(projects[0]?.entries.map((item) => [item.id, item.kind])).toEqual([
      ['aplicado', 'job'], ['pendiente', 'review'],
    ]);
  });

  it('usa el proyecto más reciente, conserva el elegido mientras exista y vuelve al disponible tras un refresco', () => {
    const { projects } = atlas([job('a', 'sur'), job('b', 'norte', '2026-11-03T12:00:00')]);
    expect(atlasProject(projects, null)?.alias).toBe('norte');
    expect(atlasProject(projects, 'sur')?.alias).toBe('sur');
    expect(atlasProject(projects, 'eliminado')?.alias).toBe('norte');
    expect(atlasProject([], 'sur')).toBeNull();
  });

  it('agrupa por clase y fecha, muestra el recuento exacto y conserva únicamente estaciones vigentes', () => {
    const project = atlas([job('a'), job('b'), job('c', 'norte', undefined, diff)]).projects[0]!;
    const chart = atlasChart(project);
    expect(chart.columns).toBe(1);
    expect(chart.first).toBe(chart.last);
    const station = chart.stations.find((item) => item.kind === 'job');
    expect(station?.entries.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(atlasStation(chart.stations, station?.id ?? null)).toEqual(station);
    expect(atlasStation(chart.stations, 'retirada')).toBeNull();
    expect(chart.stations.find((item) => item.kind === 'review')?.entries).toHaveLength(1);
  });

  it.each([1, 5, 6, 7, 32])('conserva todos los registros de %i días al reunir los tramos del plano', (count) => {
    const rows = Array.from({ length: count }, (_, index) => {
      const day = new Date(2026, 9, index + 1, 12);
      return job(String(index), 'mapa', day.toISOString());
    });
    const chart = atlasChart(atlas(rows).projects[0]!);
    expect(chart.columns).toBe(Math.min(6, count));
    expect(chart.stations).toHaveLength(chart.columns);
    expect(chart.stations.flatMap((station) => station.entries.map((entry) => entry.id)).sort())
      .toEqual(rows.map((row) => row.id).sort());
  });

  it('muestra las fechas ilegibles aparte y conserva una fecha completa incluso si cruza el año', () => {
    const chart = atlasChart(atlas([job('x', 'norte', 'ilegible'), job('y', 'norte', '2025-12-31T12:00:00'),
      job('z', 'norte', '2026-01-01T12:00:00')]).projects[0]!);
    expect(chart).toMatchObject({ columns: 3, first: '2025-12-31', last: '2026-01-01', hasUndated: true });
    expect(chart.stations.find((item) => item.column === 2)?.range).toBe('Sin fecha');
    expect(atlasDay(chart.first, true)).toContain('2025');
    const undated = atlasChart(atlas([job('m', 'norte', '')]).projects[0]!);
    expect(undated).toMatchObject({ columns: 1, first: null, last: null });
    expect(undated.stations[0]?.entries[0]?.id).toBe('m');
  });
});
