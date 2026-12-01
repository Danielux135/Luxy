import { useState, type JSX } from 'react';
import { MODEL_EVALUATIONS, TERMINAL_JOB_STATUSES } from '@luxy/shared';
import type {
  ModelEvaluationComparison,
  ModelEvaluationComparisonMember,
  ModelEvaluationHistoryEntry,
} from '../evaluation-history.js';
import { Empty, Notice, Tag } from '../ui/primitives.js';
import { EvaluationReplay } from './EvaluationReplay.js';
import type { ReplayTrack } from '../evaluation-replay.js';
import {
  RESULT_LABELS,
  durationLabel,
  responseTime,
  resultTone,
  when,
} from './evaluation-format.js';

function titleOf(group: ModelEvaluationComparison): string {
  return (
    MODEL_EVALUATIONS.find((item) => item.id === group.evaluationId)?.title ?? group.evaluationId
  );
}

// el grupo comprueba el contrato de ambos trabajos. el historial comprueba además
// el prompt y el resultado persistidos. solo su intersección permite abrir el texto.
export function savedMemberEvidence(
  group: ModelEvaluationComparison,
  member: ModelEvaluationComparisonMember,
  history: readonly ModelEvaluationHistoryEntry[],
): ModelEvaluationHistoryEntry | null {
  if (group.issue !== null || member.result === null || !group.members.includes(member))
    return null;
  const matches = history.filter(
    (entry) =>
      entry.jobId === member.jobId &&
      entry.result.evaluationId === group.evaluationId &&
      entry.result.evaluationVersion === group.evaluationVersion &&
      entry.result.model === member.model,
  );
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

type EvidenceView = 'metrics' | 'checks' | 'answers';
const views: ReadonlyArray<[EvidenceView, string]> = [
  ['metrics', 'Mediciones'],
  ['checks', 'Comprobaciones'],
  ['answers', 'Respuestas'],
];

function MemberEvidence({
  entry,
  view,
}: {
  entry: ModelEvaluationHistoryEntry;
  view: EvidenceView;
}): JSX.Element {
  const result = entry.result;
  if (view === 'answers')
    return (
      <div className="lab-output">
        {entry.response?.trim() ? <pre>{entry.response}</pre> : <p>Sin respuesta guardada.</p>}
      </div>
    );
  if (view === 'checks')
    return (
      <div className="lab-checks">
        {result.checks.length === 0 ? (
          <p>Sin comprobaciones guardadas.</p>
        ) : (
          <ul>
            {result.checks.map((check, index) => (
              <li key={index}>
                <span>{check.label}</span>
                <strong>{check.passed ? 'Cumple' : 'No cumple'}</strong>
              </li>
            ))}
          </ul>
        )}
        {result.reason !== null && <p>{result.reason}</p>}
      </div>
    );
  return (
    <dl className="lab-measures">
      <div className="lab-duration">
        <dt>{durationLabel(result)}</dt>
        <dd>{responseTime(result.durationMs)}</dd>
      </div>
      <div>
        <dt>Caracteres de salida</dt>
        <dd>{result.outputChars.toLocaleString('es-ES')}</dd>
      </div>
      <div>
        <dt>Tokens de entrada</dt>
        <dd>{result.inputTokens?.toLocaleString('es-ES') ?? 'Sin dato'}</dd>
      </div>
      <div>
        <dt>Tokens de salida</dt>
        <dd>{result.outputTokens?.toLocaleString('es-ES') ?? 'Sin dato'}</dd>
      </div>
      <div>
        <dt>Proveedor</dt>
        <dd>{entry.provider}</dd>
      </div>
    </dl>
  );
}

export function EvaluationPairSheet({
  group,
  history,
  view,
}: {
  group: ModelEvaluationComparison;
  history: readonly ModelEvaluationHistoryEntry[];
  view: EvidenceView;
}): JSX.Element {
  return (
    <section className="lab-pair" aria-label="Resultados del par seleccionado">
      <div className="lab-pair__heading">
        <h3>{titleOf(group)}</h3>
        <span>Versión {group.evaluationVersion}</span>
      </div>
      <p className="lab-provenance">
        Grupo <code>{group.groupId}</code>
      </p>
      {group.issue !== null && <Notice tone="warn">{group.issue}</Notice>}
      <div className="lab-specimens">
        {group.members.map((member) => {
          const entry = savedMemberEvidence(group, member, history);
          const terminal = TERMINAL_JOB_STATUSES.some((status) => status === member.status);
          return (
            <article key={member.jobId} className="lab-specimen">
              <header>
                <div className="lab-slot">Modelo {member.index === 0 ? 'A' : 'B'}</div>
                <h4>{member.model}</h4>
                <p>
                  {member.shortId} · {when(member.createdAt)}
                </p>
                <div className="row">
                  <Tag>{member.status}</Tag>
                  {entry !== null && (
                    <Tag tone={resultTone(entry.result.status)}>
                      {RESULT_LABELS[entry.result.status]}
                    </Tag>
                  )}
                </div>
              </header>
              {entry !== null ? (
                <MemberEvidence entry={entry} view={view} />
              ) : (
                <p className="lab-unavailable">
                  {group.issue !== null
                    ? 'Evidencia conjunta no disponible.'
                    : terminal
                      ? 'Sin resultado validado para este miembro.'
                      : 'Resultado pendiente.'}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function PairInspector({
  group,
  history,
}: {
  group: ModelEvaluationComparison;
  history: readonly ModelEvaluationHistoryEntry[];
}): JSX.Element {
  const [view, setView] = useState<EvidenceView>('metrics');
  const tracks: ReplayTrack[] = view === 'metrics' && !group.issue ? group.members.map((member) => {
    const entry = savedMemberEvidence(group, member, history);
    return { slot: member.index === 0 ? 'A' : 'B', model: member.model,
      first: entry?.firstTextMs ?? null, end: entry?.result.durationMs ?? null };
  }) : [];
  return (
    <>
      <div className="lab-evidence-choices" role="group" aria-label="Evidencia del par">
        {views.map(([id, label]) => (
          <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {tracks.length === 2 && <EvaluationReplay key={JSON.stringify(tracks)} tracks={tracks}/>}
      <EvaluationPairSheet group={group} history={history} view={view} />
    </>
  );
}

export function EvaluationPairReader({
  groups,
  history,
  initialGroupId,
}: {
  groups: readonly ModelEvaluationComparison[];
  history: readonly ModelEvaluationHistoryEntry[];
  initialGroupId?: string | null;
}): JSX.Element {
  const [selected, setSelected] = useState<string | null>(() => initialGroupId ?? groups[0]?.groupId ?? null);
  const group = selected === null ? groups[0] : groups.find((item) => item.groupId === selected);
  if (groups.length === 0)
    return (
      <Empty title="Todavía no hay pares guardados">
        Al ejecutar la misma prueba con dos modelos desde «Diseñar ensayo», sus resultados
        aparecerán aquí.
      </Empty>
    );
  return (
    <div className="lab-inspector">
      <label className="lab-session">
        Comparación guardada
        <select value={group?.groupId ?? ''} onChange={(event) => setSelected(event.target.value)}>
          {group === undefined && <option value="">Elige otra comparación</option>}
          {groups.map((item) => (
            <option key={item.groupId} value={item.groupId}>
              {titleOf(item)} · {when(item.createdAt)} ·{' '}
              {item.members.map((member) => member.shortId).join(' / ')}
            </option>
          ))}
        </select>
      </label>
      {group === undefined ? (
        <p>
          {selected === null
            ? 'Elige una comparación para ver su evidencia.'
            : 'La comparación seleccionada ya no aparece en los trabajos cargados.'}
        </p>
      ) : (
        <PairInspector key={group.groupId} group={group} history={history} />
      )}
    </div>
  );
}
