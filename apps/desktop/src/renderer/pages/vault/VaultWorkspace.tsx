import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon.js';
import { ButterflyPerch } from '../../butterfly/ButterflyPerch.js';
import { Notice } from '../../ui/primitives.js';
import type { VaultController } from '../../useVault.js';
import { PrivateLibrary } from './PrivateLibrary.js';
import { PrivateThreadPicker } from './PrivateThreadPicker.js';

type Place = 'library' | 'reader' | 'files' | 'vision' | 'account';

export function VaultWorkspace({ vault, reader, vision, account, trash, initialTrash = false }: {
  vault: VaultController;
  reader: (files: boolean, showFiles: () => void, visible: boolean) => ReactNode;
  vision: ReactNode;
  account: ReactNode;
  trash: ReactNode;
  initialTrash?: boolean;
}): JSX.Element {
  const [place, setPlace] = useState<Place>(() => {
    if (vault.status.account.openedWithRecoveryKey) return 'account';
    if (initialTrash) return 'library';
    if (vault.sending || vault.generating || vault.composer.message || vault.openConversationId) return 'reader';
    return 'library';
  });
  const [readerVisited, setReaderVisited] = useState(place === 'reader');
  const [visionVisited, setVisionVisited] = useState(false);
  const [accountVisited, setAccountVisited] = useState(place === 'account');
  const [picking, setPicking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousPlace = useRef(place);
  useEffect(() => {
    if (place !== previousPlace.current) heading.current?.focus();
    previousPlace.current = place;
  }, [place]);
  const navigate = (next: Place): void => {
    if (next === 'reader' || next === 'files') setReaderVisited(true);
    if (next === 'vision') setVisionVisited(true);
    if (next === 'account') setAccountVisited(true);
    setPlace(next);
  };
  const reading = place === 'reader' || place === 'files';
  const waiting = vault.sending || vault.generating || vault.attaching;
  const open = (id: string | null, files = false): void => {
    if (id !== vault.openConversationId) {
      if (waiting || vault.readingConversation) return;
      void vault.openConversation(id);
    }
    setPicking(false);
    navigate(files ? 'files' : 'reader');
  };
  const currentTitle = vault.conversations.find((item) => item.conversationId === vault.openConversationId)?.title;
  const titles: Record<Place, string> = {
    library: 'Biblioteca privada', reader: currentTitle ?? 'Conversación privada',
    files: 'Archivos del hilo', vision: 'Prueba de visión', account: 'Cuenta y sincronización',
  };
  return (
    <section className={place === 'reader' ? 'private-room private-room--reader' : 'private-room'}>
      <div className="private-room__head">
        <div>
          <div className="butterfly-heading"><h2 ref={heading} tabIndex={-1}>{titles[place]}</h2>
            <ButterflyPerch place="panel" scene={place}/></div>
          {place === 'files' && currentTitle && <p>{currentTitle}</p>}
        </div>
        {reading && <button type="button" className="btn private-change-thread" aria-haspopup="dialog"
          disabled={waiting || vault.readingConversation} onClick={() => setPicking(true)}>
          <Icon name="list" size={16}/> Cambiar de hilo
        </button>}
        <button type="button" className="btn btn--quiet private-lock" aria-label="Cerrar la bóveda" title="Cerrar la bóveda" disabled={vault.busy} onClick={() => void vault.lock()}>
          <Icon name="lock" size={16} /><span>Cerrar la bóveda</span>
        </button>
      </div>
      <nav className="private-places" aria-label="Secciones de Privado">
        <button type="button" aria-pressed={place === 'library'} onClick={() => navigate('library')}><Icon name="models" />Biblioteca</button>
        <button type="button" aria-pressed={reading} onClick={() => navigate('reader')}><Icon name="chat" />Conversación</button>
        <button type="button" aria-pressed={place === 'vision'} onClick={() => navigate('vision')}><Icon name="lab" />Visión</button>
        <button type="button" aria-pressed={place === 'account'} onClick={() => navigate('account')}><Icon name="settings" />Cuenta</button>
      </nav>
      <div hidden={place !== 'library'}>
        {initialTrash && trash}
        {vault.libraryError && <Notice tone="fault">{vault.libraryError}{' '}
          <button type="button" className="btn btn--quiet" disabled={vault.readingLibrary}
            onClick={() => void vault.reloadConversations()}>Volver a leer el índice</button>
        </Notice>}
        {!vault.libraryError && <PrivateLibrary conversations={vault.conversations} current={vault.openConversationId}
          opening={vault.readingConversation} loading={vault.readingLibrary} sending={waiting} onOpen={open} />}
        {!initialTrash && trash}
      </div>
      {readerVisited && <div className="private-reader-shell" hidden={!reading}>
        <nav className="private-reader-nav" aria-label="Dentro de la conversación">
          <button type="button" className="btn btn--quiet" aria-pressed={place === 'reader'} onClick={() => navigate('reader')}>Hilo</button>
          <button type="button" className="btn btn--quiet" aria-pressed={place === 'files'} onClick={() => navigate('files')}>Archivos</button>
          <button type="button" className="btn btn--quiet" onClick={() => navigate('library')}>Biblioteca</button>
        </nav>
        {vault.readingConversation && <p role="status">Leyendo la conversación…</p>}
        {vault.conversationReadError && <Notice tone="fault">{vault.conversationReadError.message}
          {' '}<button className="btn btn--quiet" disabled={vault.readingConversation || waiting}
            onClick={() => void vault.openConversation(vault.openConversationId)}>Volver a leer</button>
        </Notice>}
        <div className={place === 'files' ? 'private-reader private-reader--files' : 'private-reader'}
          hidden={vault.readingConversation || (vault.conversationReadError !== null &&
            !(place === 'files' ? vault.conversationReadError.canSeeFiles : vault.conversationReadError.canRead))}>
          {reader(place === 'files', () => navigate('files'), place === 'reader')}
        </div>
      </div>}
      {visionVisited && <div hidden={place !== 'vision'}>{vision}</div>}
      {accountVisited && <div hidden={place !== 'account'}>{account}</div>}
      {picking && <PrivateThreadPicker conversations={vault.conversations} current={vault.openConversationId}
        close={() => setPicking(false)} open={open}
        library={() => { setPicking(false); navigate('library'); }} />}
    </section>
  );
}
