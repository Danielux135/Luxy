import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { STUDIO_CHAT_FRAME, type StudioJob } from '@luxy/shared';
import { readStudioReceipt } from '../studio-source-receipt.js';
import { PromptSources } from '../ui/PromptSources.js';
import { ResponseSourcesEntry } from '../ui/ResponseSourcesEntry.js';

function SavedInspection({ id, prompt, frame, query, response, close }: {
  id: string; prompt: string; frame: unknown; query: string; response: string; close: () => void;
}): JSX.Element {
  const [result, setResult] = useState<Awaited<ReturnType<typeof readStudioReceipt>> | null>(null);
  useEffect(() => {
    let active = true;
    void readStudioReceipt({ id, prompt }).then((next) => {
      if (active) setResult(next);
    });
    return () => { active = false; };
  }, [id, prompt]);
  const known = frame === STUDIO_CHAT_FRAME.revision;
  const layers = result?.layers ?? [];
  return <PromptSources mode="after" layers={known ? [
    { id: 'before', label: 'Instrucciones del agente', text: STUDIO_CHAT_FRAME.before, included: true, outsideBudget: true }, ...layers,
    { id: 'after', label: 'Instrucciones de memoria', text: STUDIO_CHAT_FRAME.after, included: true, outsideBudget: true },
  ] : layers} promptText={known ? [STUDIO_CHAT_FRAME.before, prompt, STUDIO_CHAT_FRAME.after].join('\n') : prompt}
    budget={result?.budget} response={response} initialQuery={query} loading={result === null}
    notice={`${result?.notice ?? ''} ${known ? 'Se incluyen las instrucciones que confirmó el agente.' : 'No consta el texto de las instrucciones del agente para esta respuesta.'} El sistema interno del proveedor no está registrado.`}
    onClose={close} />;
}

export function StudioSavedSources({ job, children, joined }: { job: StudioJob; children: ReactNode; joined: boolean }): JSX.Element {
  return <ResponseSourcesEntry pointable={!joined && Boolean(job.resultSummary)} inspect={(query, close) =>
    <SavedInspection key={job.id + ':' + job.prompt} id={job.id} prompt={job.prompt} frame={job.metadata['studioFrame']}
      response={job.resultSummary ?? ''} query={query} close={close} />}>{children}</ResponseSourcesEntry>;
}
