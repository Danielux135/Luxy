import { useMemo, useRef, useState, type JSX, type ReactNode } from 'react';
import { clipAtWord, type StudioJob } from '@luxy/shared';
import {
  normalizedSearchText,
  parseConversationMetadata,
  type ConversationTurn,
} from '../conversation.js';
import { Icon } from '../ui/Icon.js';
import { matchingPassage } from '../thread-find.js';
import { studioLensMessages, type LensMessage } from '../thread-lens.js';
import { ThreadLens } from '../ui/ThreadLens.js';
import { revealThreadMessage } from '../ui/reveal-thread-message.js';
import { MAX_CHAT_MESSAGE_LENGTH } from './chat-draft-key.js';

export function readerTurnPosition(turns: ConversationTurn[], pinned: string | null): number {
  const position = turns.findIndex((turn) => turn.id === pinned);
  return position < 0 ? turns.length - 1 : position;
}

type ReaderHit = { id: string; number: number; title: string; excerpt?: string };

export function readerQuestions(turns: ConversationTurn[], query: string): ReaderHit[] {
  const needle = normalizedSearchText(query);
  return turns.flatMap<ReaderHit>((turn, index) => {
    const question = {id:turn.id, number:index+1, title:clipAtWord(turn.userMessage.trim().replace(/\s+/g,' '),96)};
    if (!needle || normalizedSearchText(turn.userMessage).includes(needle)) return [question];
    for (const job of turn.jobs) {
      const excerpt = job.resultSummary && matchingPassage(job.resultSummary, needle);
      if (excerpt) return [{ ...question, excerpt:(job.model ?? job.provider) + ' · ' + excerpt }];
    }
    return [];
  });
}

// un trabajo en cola tiene tarjeta propia, pero aún no hay dos textos que comparar.
export function comparableAnswers(
  turn: ConversationTurn,
  currentJob: (job: StudioJob) => StudioJob,
): boolean {
  if (turn.jobs.length !== 2) return false;
  const [first, second] = turn.jobs;
  if (first === undefined || second === undefined || first.id === second.id) return false;
  const left = parseConversationMetadata(first);
  const right = parseConversationMetadata(second);
  return (
    left !== null &&
    right !== null &&
    left.conversationId === right.conversationId &&
    left.turnId === turn.id &&
    right.turnId === turn.id &&
    left.comparisonIndex === 0 &&
    right.comparisonIndex === 1 &&
    turn.jobs.every((job) => Boolean(currentJob(job).resultSummary?.trim()))
  );
}

function TurnAnswers({
  turn,
  currentJob,
  renderAnswer,
}: {
  turn: ConversationTurn;
  currentJob: (job: StudioJob) => StudioJob;
  renderAnswer: (job: StudioJob, turn: ConversationTurn) => ReactNode;
}): JSX.Element {
  const [solo, setSolo] = useState<string | null>(null);
  const paired = comparableAnswers(turn, currentJob);
  const visible =
    paired && turn.jobs.some((job) => job.id === solo)
      ? turn.jobs.filter((job) => job.id === solo)
      : turn.jobs;
  return (
    <>
      {paired && (
        <div
          className="folio-comparison"
          role="group"
          aria-label="Comparar las respuestas de este turno"
        >
          <span>Comparar respuestas</span>
          <button type="button" aria-pressed={visible.length === 2} onClick={() => setSolo(null)}>
            Ambas
          </button>
          {turn.jobs.map((job) => (
            <button
              key={job.id}
              type="button"
              aria-pressed={solo === job.id}
              onClick={() => setSolo(job.id)}
            >
              {job.model === null ? job.provider : `${job.provider} / ${job.model}`}
            </button>
          ))}
        </div>
      )}
      <div className="folio-answers" data-paired={paired && visible.length === 2}>
        {visible.map((job) => (
          <div className="folio-answer" key={job.id} id={'folio-reply-' + job.id} tabIndex={-1}>
            {renderAnswer(job, turn)}
          </div>
        ))}
      </div>
    </>
  );
}

export function ConversationReader({
  turns,
  initialTurnId = null,
  focused,
  onFocusMode,
  currentJob,
  renderAnswer,
  draft,
  setDraft,
}: {
  turns: ConversationTurn[];
  initialTurnId?: string | null;
  focused: boolean;
  onFocusMode: (value: boolean) => void;
  currentJob: (job: StudioJob) => StudioJob;
  renderAnswer: (job: StudioJob, turn: ConversationTurn) => ReactNode;
  draft?: string;
  setDraft?: ((value: string) => void) | undefined;
}): JSX.Element | null {
  const [pinned, setPinned] = useState<string | null>(initialTurnId);
  const [query, setQuery] = useState('');
  const [indexOpen, setIndexOpen] = useState(false);
  const [reveal, setReveal] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const position = readerTurnPosition(turns, pinned);
  const turn = turns[position];
  const questions = useMemo(() => readerQuestions(turns, query), [turns, query]);
  const sources = useMemo(() => studioLensMessages(turns, currentJob), [turns, currentJob]);
  if (turn === undefined) return null;
  const go = (id: string | null): void => {
    setPinned(id);
    setIndexOpen(false);
    window.requestAnimationFrame(() => heading.current?.focus());
  };
  const openSource = (source: LensMessage): void => {
    setPinned(source.turnId);
    setIndexOpen(false);
    setReveal(version => version + 1);
    window.requestAnimationFrame(() => {
      const element = source.role === 'assistant' ? document.getElementById('folio-reply-' + source.id) : heading.current;
      const port = element?.closest<HTMLElement>('.chat-reader__body') ?? null;
      const toolbar = port?.querySelector<HTMLElement>('.folio-toolbar');
      revealThreadMessage(port, element, toolbar?.offsetHeight);
    });
  };
  return (
    <div className="folio">
      <div className="folio-toolbar">
        <ThreadLens messages={sources} initialTurnId={turn.id} onOpenMessage={openSource} draft={draft ?? ''}
          {...(setDraft ? {setDraft, maxDraftLength: MAX_CHAT_MESSAGE_LENGTH} : {})} />
        <button
          type="button"
          className="folio-index-toggle"
          aria-controls="folio-map"
          aria-expanded={indexOpen}
          onClick={() => setIndexOpen(!indexOpen)}
        >
          Índice de preguntas
        </button>
        <button
          type="button"
          className="folio-focus"
          aria-pressed={focused}
          onClick={() => onFocusMode(!focused)}
        >
          {focused ? 'Salir de lectura' : 'Modo lectura'}
        </button>
      </div>
      <div className="folio-spread">
        <nav
          className="folio-map"
          id="folio-map"
          data-open={indexOpen}
          aria-label="Índice de preguntas"
        >
          <h3>Índice de preguntas</h3>
          <label className="chat-search">
            <Icon name="search" size={16} />
            <input
              type="search"
              aria-label="Buscar en las preguntas y respuestas de este hilo"
              placeholder="Pregunta o frase de una respuesta"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {questions.length === 0 ? (
            <div className="folio-no-match">
              <p role="status">Ninguna pregunta ni respuesta coincide.</p>
              <button type="button" className="chat-text-button" onClick={() => setQuery('')}>
                Limpiar búsqueda
              </button>
            </div>
          ) : (
            <ol className="folio-contents">
              {questions.map((item) => (
                <li key={item.id} value={item.number}>
                  <button
                    type="button"
                    aria-current={item.id === turn.id ? 'location' : undefined}
                    onClick={() => go(item.id)}
                  >
                    <span className="folio-number">{item.number}</span>
                    <span>{item.title}{item.excerpt && <small className="thread-hit-text">{item.excerpt}</small>}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </nav>
        <section className="folio-page" aria-labelledby="folio-question">
          <div className="folio-position">
            <span>
              Turno <strong>{position + 1}</strong> de {turns.length}
            </span>
            <div className="folio-paging" role="group" aria-label="Recorrer turnos">
              <button
                type="button"
                aria-label="Turno anterior"
                disabled={position === 0}
                onClick={() => go(turns[position - 1]?.id ?? null)}
              >
                <Icon name="back" size={16} />
              </button>
              <button
                type="button"
                aria-label="Turno siguiente"
                disabled={position === turns.length - 1}
                onClick={() => go(turns[position + 1]?.id ?? null)}
              >
                <Icon name="chevron" size={16} />
              </button>
              <button
                type="button"
                disabled={position === turns.length - 1 && pinned === null}
                onClick={() => go(null)}
              >
                Último turno
              </button>
            </div>
          </div>
          <h3 id="folio-question" className="folio-question" ref={heading} tabIndex={-1}>
            {turn.userMessage}
          </h3>
          <TurnAnswers
            key={turn.id + '-' + reveal}
            turn={turn}
            currentJob={currentJob}
            renderAnswer={renderAnswer}
          />
        </section>
      </div>
    </div>
  );
}
