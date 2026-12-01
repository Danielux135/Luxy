import {
  buildCatalogForConnection,
  configurableProviderIdSchema,
  storedAgentConfigSchema,
} from '@luxy/shared';
import { expect, it } from 'vitest';
import {
  fixedEvaluationModels,
  localEvaluationPair,
  savedTestsForPair,
  type CatalogEvaluationPair,
} from './catalog-evaluation-pair.js';
import type { ModelEvaluationComparison } from './evaluation-history.js';
import { workspaceJob } from './workspace-job.fixture.js';
import { evaluationOriginScope } from './evaluation-origin-index.js';

const first = configurableProviderIdSchema.parse('first');
const second = configurableProviderIdSchema.parse('second');
const config = storedAgentConfigSchema.parse({
  machineName: 'local',
  gatewayUrl: 'https://example.invalid',
  projects: {},
  providers: {
    http: [first, second].map((id) => ({
      id,
      displayName: id,
      enabled: true,
      baseUrl: 'https://example.invalid/v1',
      model: 'A',
      apiKeyEnv: 'connection:' + id,
    })),
  },
});
const summary = {
  configured: true,
  configPath: '',
  config,
  secrets: {
    encryptionAvailable: true,
    configured: { 'connection:first': true, 'connection:second': true },
  },
};
const pair: CatalogEvaluationPair = {
  origin: { source: 'http', id: first, displayName: first, family: first },
  names: ['A', 'B'],
};

it('resuelve ambos nombres en orden por el origen que ejecuta, incluso con homónimos', () => {
  const choices = [second, first].flatMap((id) => buildCatalogForConnection(id, ['B', 'A'], id));
  const resolve = (models: typeof choices) =>
    fixedEvaluationModels(pair, models, summary, [first, second]);
  expect(resolve(choices).map((model) => [model?.apiModel, model?.connectionId])).toEqual([
    ['A', first],
    ['B', first],
  ]);
  expect(
    resolve(choices.filter((model) => model.connectionId !== first || model.apiModel !== 'B'))[1],
  ).toBeNull();
  expect(
    fixedEvaluationModels(
      pair,
      choices,
      { ...summary, secrets: { ...summary.secrets, configured: {} } },
      [first],
    ),
  ).toEqual([null, null]);
});

it('el Laboratorio libre registra sólo los miembros del mismo origen local comprobado', () => {
  const left = buildCatalogForConnection(first, ['A'], first)[0]!;
  const right = buildCatalogForConnection(first, ['B'], first)[0]!;
  expect(localEvaluationPair(summary, left, first, right, first)?.names).toEqual(['A', 'B']);
  expect(localEvaluationPair(summary, left, first, right, second)).toBeNull();
  expect(
    localEvaluationPair(summary, left, first, { ...right, connectionId: second }, first),
  ).toBeNull();
});

function savedPair() {
  const jobs = [
    workspaceJob({ id: 'one', model: 'B', provider: first, targetMachineId: 'local' }),
    workspaceJob({ id: 'two', model: 'A', provider: first, targetMachineId: 'local' }),
  ];
  const group: ModelEvaluationComparison = {
    groupId: 'pair',
    evaluationId: 'speed-exact-v1',
    evaluationVersion: 1,
    issue: null,
    createdAt: jobs[0]!.createdAt,
    members: jobs.map((job, i) => ({
      index: i === 0 ? 0 : 1,
      model: job.model!,
      jobId: job.id,
      shortId: job.shortId,
      createdAt: job.createdAt,
      status: job.status,
      result: null,
    })),
  };
  return { jobs, group };
}

it('muestra la pareja en cualquier orden y descarta otra máquina, otro origen y parciales sin identificar', () => {
  const { jobs, group } = savedPair();
  const partial = { ...group, members: group.members.slice(0, 1) };
  const lookup = (groups = [group], data = jobs, origins = new Map<string, string>()) =>
    savedTestsForPair(groups, data, pair, 'local', origins);
  expect(lookup()).toEqual([group]);
  expect(lookup([group], [jobs[0]!, { ...jobs[1]!, targetMachineId: 'remote' }])).toEqual([]);
  expect(lookup([group], [jobs[0]!, { ...jobs[1]!, provider: second }])).toEqual([]);
  expect(lookup([partial])).toEqual([]);
  expect(
    lookup([partial], jobs, new Map([['pair', evaluationOriginScope(pair, 'local')]])),
  ).toEqual([partial]);
  expect(lookup([group], jobs, new Map([['pair', evaluationOriginScope(pair, 'other')]]))).toEqual(
    [],
  );
});

it('un proveedor de fábrica sin recibo puede haber usado un origen diferente cuando se ejecutó', () => {
  const { jobs, group } = savedPair();
  const historical = jobs.map((job) => ({ ...job, provider: 'qwen' as const }));
  for (const source of ['http', 'connection'] as const) {
    const current = { ...pair, origin: { ...pair.origin, id: 'qwen', source } };
    expect(savedTestsForPair([group], historical, current, 'local', new Map())).toEqual([]);
    const receipts = new Map([[group.groupId, evaluationOriginScope(current, 'local')]]);
    expect(savedTestsForPair([group], historical, current, 'local', receipts)).toEqual([group]);
  }
});
