import { useMemo, type JSX } from 'react';
import { PRIVATE_MESSAGE_LIMIT } from '../../../shared/private-message-limit.js';
import { privateLensMessages } from '../../thread-lens.js';
import { ThreadLens } from '../../ui/ThreadLens.js';

export function PrivateTurnSearch({turns, owner, draft, setDraft, open}: {
  turns: Parameters<typeof privateLensMessages>[0];
  owner: Parameters<typeof privateLensMessages>[1];
  draft: string;
  setDraft?: ((value:string) => void) | undefined;
  open: (sequence:number) => void;
}): JSX.Element {
  const messages = useMemo(() => privateLensMessages(turns, owner), [turns, owner]);
  return (
    <div className="private-find-trigger">
      <ThreadLens messages={messages} draft={draft} maxDraftLength={PRIVATE_MESSAGE_LIMIT}
        {...(setDraft ? {setDraft} : {})} onOpenMessage={message => open(Number(message.id))} />
    </div>
  );
}
