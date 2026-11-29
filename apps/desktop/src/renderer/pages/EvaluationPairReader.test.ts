import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { StoredModelEvaluationResult } from '@luxy/shared';
import type {
  ModelEvaluationComparison,
  ModelEvaluationComparisonMember,
  ModelEvaluationHistoryEntry,
} from '../evaluation-history.js';
import {
  EvaluationPairReader,
  EvaluationPairSheet,
  savedMemberEvidence,
} from './EvaluationPairReader.js';

function member(index: 0 | 1): ModelEvaluationComparisonMember {
  const model = 'model-' + String(index);
  const result: StoredModelEvaluationResult = {
    evaluationId: 'speed-exact-v1',
    evaluationVersion: 1,
    promptVersion: 1,
    fixtureId: null,
    validationMode: 'automatic',
    scoring: 'timing',
    model,
    status: 'passed',
    checks: [{ label: 'Salida exacta', passed: true }],
    reason: null,
    responseOutcome: 'completed',
    outputChars: 5,
    durationMs: 80,
    inputTokens: null,
    outputTokens: 0,
  };
  return {
    jobId: model + '-job',
    shortId: model,
    index,
    model,
    status: 'completed',
    createdAt: '2026-11-01T12:00:00Z',
    result,
  };
}

const left = member(0);
const right = member(1);
const group: ModelEvaluationComparison = {
  groupId: 'group',
  evaluationId: 'speed-exact-v1',
  evaluationVersion: 1,
  members: [left, right],
  issue: null,
  createdAt: left.createdAt,
};
function row(item: ModelEvaluationComparisonMember): ModelEvaluationHistoryEntry {
  if (item.result === null) throw new Error('El miembro de prueba necesita resultado.');
  return {
    jobId: item.jobId,
    shortId: item.shortId,
    createdAt: item.createdAt,
    validatedAt: null,
    provider: 'codex',
    projectAlias: 'project',
    targetMachineId: null,
    prompt: 'Pregunta',
    response: 'Salida de ' + item.model,
    result: item.result,
  };
}
const foreign = { ...row(left), jobId: 'other-job', response: 'Salida de otra comparación' };
const history = [foreign, row(left), row(right)];
describe('comparaciones guardadas del Laboratorio', () => {
  it('solo abre la evidencia del trabajo perteneciente al par y de la misma versión y modelo', () => {
    expect(savedMemberEvidence(group, left, history)).toBe(history[1]);
    expect(savedMemberEvidence(group, left, [foreign])).toBeNull();
    expect(savedMemberEvidence(group, left, [row(left), row(left)])).toBeNull();
    expect(
      savedMemberEvidence(group, left, [
        { ...row(left), result: { ...row(left).result, model: 'otro' } },
      ]),
    ).toBeNull();
    expect(savedMemberEvidence({ ...group, evaluationVersion: 2 }, left, history)).toBeNull();
  });
  it('conserva la incidencia del grupo y cierra sus respuestas si los contratos difieren', () => {
    const invalid = { ...group, issue: 'Contratos incompatibles' };
    const html = renderToStaticMarkup(
      createElement(EvaluationPairSheet, { group: invalid, history, view: 'answers' }),
    );
    expect(html).toContain('Contratos incompatibles');
    expect(html).toContain('Modelo A');
    expect(html).not.toContain('Salida de ');
  });
  it('muestra solo las dos respuestas elegidas y el valor ausente cuando falta una', () => {
    const html = renderToStaticMarkup(
      createElement(EvaluationPairSheet, {
        group,
        history: [foreign, row(left), { ...row(right), response: null }],
        view: 'answers',
      }),
    );
    expect(html).toContain('Salida de model-0');
    expect(html).toContain('Sin respuesta guardada');
    expect(html).not.toContain('otra comparación');
  });
  it('presenta las mediciones sin confundir cero y dato desconocido y aísla las comprobaciones', () => {
    const html = renderToStaticMarkup(
      createElement(EvaluationPairReader, { groups: [group], history }),
    );
    expect(html).toContain('<dd>Sin dato</dd>');
    expect(html).toContain('<dd>0</dd>');
    expect(html).not.toContain('Salida de ');
    const checks = renderToStaticMarkup(
      createElement(EvaluationPairSheet, { group, history, view: 'checks' }),
    );
    expect(checks).toContain('Salida exacta');
    expect(checks).not.toContain('Salida de ');
  });
  it('distingue un historial vacío de una pareja pendiente', () => {
    const empty = renderToStaticMarkup(
      createElement(EvaluationPairReader, { groups: [], history: [] }),
    );
    const pending = renderToStaticMarkup(
      createElement(EvaluationPairSheet, {
        group: { ...group, members: [left, { ...right, status: 'running', result: null }] },
        history,
        view: 'answers',
      }),
    );
    expect(empty).toContain('Todavía no hay pares');
    expect(pending).toContain('Resultado pendiente');
    expect(pending).not.toContain('Salida de model-1');
  });
});
