import { useEffect, useState, type JSX } from 'react';
import type { StudioJob } from '@luxy/shared';
import { readStudioReceipt } from '../studio-source-receipt.js';
import { PromptSources } from '../ui/PromptSources.js';
import { Icon } from '../ui/Icon.js';

function SavedInspection({ id, prompt, query, close }: {
  id: string; prompt: string; query: string; close: () => void;
}): JSX.Element {
  const [result, setResult] = useState<Awaited<ReturnType<typeof readStudioReceipt>> | null>(null);
  useEffect(() => {
    let active = true;
    void readStudioReceipt({ id, prompt }).then((next) => {
      if (active) setResult(next);
    });
    return () => { active = false; };
  }, [id, prompt]);
  return <PromptSources mode="after" layers={result?.layers ?? []} promptText={prompt}
    initialQuery={query} loading={result === null} notice={result?.notice ?? ''}
    onClose={close} />;
}

export function StudioSavedSources({ job }: { job: StudioJob }): JSX.Element {
  const [query, setQuery] = useState<string | null>(null);
  return <>
    <button type="button" className="btn btn--quiet" aria-haspopup="dialog"
      title="Busca una frase seleccionada de esta respuesta en las fuentes de su envío"
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        const selection = window.getSelection();
        const response = event.currentTarget.closest('.conversation-response')?.querySelector('.formatted-response');
        const fromResponse = selection?.rangeCount === 1 && !selection.isCollapsed &&
          response?.contains(selection.getRangeAt(0).commonAncestorContainer);
        const phrase = fromResponse ? selection.toString().trim() : '';
        event.currentTarget.focus({ preventScroll: true });
        setQuery(phrase);
      }}>
      <Icon name="models" size={15} /> Ver fuentes
    </button>
    {query !== null && <SavedInspection key={job.id + job.prompt.length} id={job.id} prompt={job.prompt}
      query={query} close={() => setQuery(null)} />}
  </>;
}
