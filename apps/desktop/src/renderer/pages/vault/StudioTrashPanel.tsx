import { useEffect, useRef, useState, type JSX } from 'react';
import { callBridge } from '../../bridge-call.js';
import { Notice } from '../../ui/primitives.js';
import { Icon } from '../../ui/Icon.js';
import type { VaultController, VaultStatusView } from '../../useVault.js';
import type { TrashAccessIssue, TrashOwnerCheck } from '../../../shared/trash-access.js';
import type { PrivateTrashItem } from '../../../shared/ipc.js';
import './studio-trash.css';

type TrashPage = Extract<
  Awaited<ReturnType<typeof window.luxy.listStudioTrash>>,
  { ok: true }
>['value'];
type Request =
  { kind: 'page'; cursor: string | null } | { kind: 'restore'; item: PrivateTrashItem };

const localDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'medium' });

export function studioTrashOwner(
  status: Pick<VaultStatusView, 'unlocked' | 'account'>,
  now: number,
): string | null {
  const { account } = status;
  if (!status.unlocked || !account.signedIn || !(Date.parse(account.expiresAt ?? '') > now))
    return null;
  return account.email;
}

export function recoverableTrashItems(items: PrivateTrashItem[], now: number): PrivateTrashItem[] {
  return items.filter((item) => Date.parse(item.expiresAt) > now);
}

export interface TrashAuthorization {
  scope: string;
  owner: string | null;
  email: string | null;
  state: 'ready' | 'checking' | 'unlinked' | TrashAccessIssue;
  message: string;
  busy: boolean;
  error: string | null;
  recheck: () => void;
  authenticate: (method: 'password' | 'recovery', secret: string) => Promise<void>;
}

export function useVerifiedTrashOwner(
  { status, busy, error, hint, unlock, loginAccount }: VaultController,
  origin: string,
): TrashAuthorization {
  const owner = studioTrashOwner(status, Date.now());
  const { email, expiresAt, signedIn } = status.account;
  const [attempt, setAttempt] = useState(0);
  const session = owner === null ? null : JSON.stringify([origin, owner, expiresAt, attempt]);
  const [verified, setVerified] = useState<{ session: string; result: TrashOwnerCheck } | null>(null);
  useEffect(() => {
    let active = true;
    if (session) {
      void callBridge(() => window.luxy.isTrashOwner()).then((result) => {
        if (active) setVerified({ session, result: result.ok ? result.value : {
          owner: false, reason: 'service', message: [result.error, result.hint].filter(Boolean).join(' '),
        } });
      });
    } else setVerified(null);
    return () => {
      active = false;
    };
  }, [session]);
  const recheck = (): void => setAttempt((value) => value + 1);
  const checked = verified?.session === session ? verified?.result : null;
  let state: TrashAuthorization['state'];
  let message = '';
  if (!email) {
    state = 'unlinked';
    message = 'Este equipo necesita una cuenta de Privado vinculada para usar la papelera. Puedes vincularla en Privado → Cuenta.';
  } else if (!signedIn || !(Date.parse(expiresAt ?? '') > Date.now())) {
    state = 'session';
    message = 'Renueva la sesión de tu cuenta de Privado para usar la papelera.';
  } else if (!status.unlocked) {
    state = 'personal';
    message = 'Desbloquea tu bóveda para usar la papelera.';
  } else if (!checked) {
    state = 'checking';
    message = 'Comprobando el acceso a tu papelera…';
  } else if (!checked.owner) {
    state = checked.reason;
    message = checked.message;
  } else state = 'ready';
  return {
    scope: JSON.stringify([origin, email, status.unlocked, signedIn, expiresAt]),
    owner: state === 'ready' ? owner : null, email, state, message, busy,
    error: error ? [error, hint].filter(Boolean).join(' ') : null, recheck,
    authenticate: async (method, secret) => {
      if (!secret || !email || busy || (state !== 'personal' && state !== 'session')) return;
      const ok = state === 'personal' && status.methods[method]
        ? await unlock(method, secret)
        : await loginAccount(email, secret, method);
      if (ok) recheck();
    },
  };
}

export function trashDestination(item: PrivateTrashItem): [string, string] {
  switch (item.kind) {
    case 'private-conversation':
      return ['Conversación privada', 'Conversaciones de Privado'];
    case 'private-character':
      return ['Personaje', 'Personajes de Privado'];
    case 'private-attachment':
      return ['Archivo adjunto', 'Archivos de su conversación'];
    case 'private-memory':
      return ['Memoria propia', 'Memoria de su conversación'];
    case 'private-recap':
      return ['Ficha retroactiva', 'Fichas de Privado'];
    case 'worktree':
      return ['Archivos de trabajo', 'Artefactos del trabajo'];
    case 'config-settings':
      return ['Configuración', 'Su sección de configuración'];
    default:
      return item.kind && item.kind !== 'studio-conversation'
        ? ['Elemento', 'Su ubicación original']
        : ['Conversación', item.archived ? 'Archivadas' : 'Activas'];
  }
}

type Refresh = { onRestored?: (kind?: string) => void };
function TrashContents({ sessionEnd, onRestored }: { sessionEnd: number } & Refresh): JSX.Element {
  const afterRestore = useRef(onRestored);
  afterRestore.current = onRestored;
  const sessionEndRef = useRef(sessionEnd);
  sessionEndRef.current = sessionEnd;
  const [page, setPage] = useState<TrashPage | null>(null);
  const [request, setRequest] = useState<Request | null>({ kind: 'page', cursor: null });
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [recoveredJob, setRecoveredJob] = useState<string | null>(null);

  useEffect(() => {
    if (request === null) return;
    let active = true;
    async function load(): Promise<void> {
      if (request === null || Date.now() >= sessionEndRef.current) return;
      const fail = (message: string, hint: string | null): void => {
        setPage(null);
        setSelected(null);
        setCursors([null]);
        setNotice('');
        setRecoveredJob(null);
        setError(hint ? `${message} ${hint}` : message);
      };
      if (request.kind === 'page') {
        const result = await callBridge(() =>
          window.luxy.listStudioTrash({ cursor: request.cursor }),
        );
        if (!active || Date.now() >= sessionEndRef.current) return;
        if (result.ok) {
          setPage({
            ...result.value,
            items: recoverableTrashItems(result.value.items, Date.now()),
          });
          setError(null);
        } else fail(result.error, result.hint);
      } else if (Date.parse(request.item.expiresAt) > Date.now()) {
        const result = await callBridge(() =>
          window.luxy.restoreStudioTrash({
            conversationId: request.item.id,
            ...(request.item.kind ? { kind: request.item.kind } : {}),
            confirmed: true,
          }),
        );
        if (!active || Date.now() >= sessionEndRef.current) return;
        if (result.ok) {
          setPage((current) =>
            current === null
              ? null
              : {
                  ...current,
                  items: current.items.filter((item) => item.id !== request.item.id),
                },
          );
          const [type, destination] = trashDestination(request.item);
          setNotice(result.value.savedAs ? `Archivo recuperado en la ubicación que elegiste: ${request.item.title}.`
            : `Recuperado en ${destination}. ${type}: ${request.item.title}.`);
          setRecoveredJob(request.item.kind === 'worktree' ? (result.value.jobId ?? null) : null);
          afterRestore.current?.(request.item.kind);
        } else fail(result.error, result.hint);
      }
      if (active) setRequest(null);
    }
    void load();
    return () => {
      active = false;
    };
  }, [request]);

  useEffect(() => {
    if (!page?.items.length) return;
    const firstExpiry = Math.min(...page.items.map((item) => Date.parse(item.expiresAt)));
    const expire = (): void => {
      const now = Date.now();
      setPage((current) => {
        if (current === null) return null;
        const items = recoverableTrashItems(current.items, now);
        return items.length === current.items.length ? current : { ...current, items };
      });
    };
    const timer = window.setTimeout(expire, Math.max(0, firstExpiry - Date.now()));
    document.addEventListener('visibilitychange', expire);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [page]);

  const movePage = (next: Array<string | null>): void => {
    if (request !== null) return;
    setSelected(null);
    setCursors(next);
    setPage(null);
    setError(null);
    setNotice('');
    setRecoveredJob(null);
    setRequest({ kind: 'page', cursor: next.at(-1) ?? null });
  };
  const items = recoverableTrashItems(page?.items ?? [], Date.now());
  return (
    <div className="studio-trash__contents">
      {error !== null && <Notice tone="fault">{error}</Notice>}
      {error !== null && (
        <button type="button" className="btn" onClick={() => movePage([null])}>
          Volver a cargar
        </button>
      )}
      <div role="status">{request?.kind === 'page' ? 'Cargando papelera…' : notice}</div>
      {recoveredJob && (
        <button
          type="button"
          className="btn"
          onClick={async () => {
            const result = await callBridge(() => window.luxy.openArtifactFolder(recoveredJob));
            if (!result.ok) setError(result.hint ? result.error + ' ' + result.hint : result.error);
          }}
        >
          Abrir archivos recuperados
        </button>
      )}
      {page !== null && items.length === 0 && (
        <p>
          {cursors.length === 1 && page.nextCursor === null
            ? 'La papelera está vacía.'
            : 'Esta página no contiene elementos recuperables.'}
        </p>
      )}
      {items.length > 0 && (
        <ul className="studio-trash__items">
          {items.map((item) => {
            const [type, folder] = trashDestination(item);
            return (
              <li key={item.id}>
                <div className="studio-trash__item">
                  <div>
                    <strong>{item.title}</strong>
                    <p>
                      {type} · {folder}
                    </p>
                    <p>
                      Recuperable hasta el{' '}
                      <time dateTime={item.expiresAt}>
                        {localDate.format(new Date(item.expiresAt))}
                      </time>
                    </p>
                  </div>
                  {selected !== item.id && (
                    <button
                      type="button"
                      className="btn"
                      disabled={request !== null}
                      aria-label={`Recuperar «${item.title}» en ${folder}`}
                      onClick={() => {
                        setSelected(item.id);
                        setNotice('');
                        setRecoveredJob(null);
                      }}
                    >
                      <Icon name="restore" size={16} /> Recuperar
                    </button>
                  )}
                </div>
                {selected === item.id && (
                  <div
                    className="studio-trash__confirm"
                    role="group"
                    aria-label="Confirmar recuperación"
                  >
                    <p>
                      «{item.title}» volverá a {folder}.
                    </p>
                    {item.kind === 'private-attachment' && <p>Si esta conversación está en otro equipo,
                      podrás guardar el archivo sin cifrar en una ubicación que elijas. Si también está en la
                      papelera, recupera primero la conversación.</p>}
                    <div className="row">
                      <button type="button" className="btn" onClick={() => setSelected(null)}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => {
                          if (Date.parse(item.expiresAt) <= Date.now() || Date.now() >= sessionEnd)
                            return;
                          setSelected(null);
                          setRequest({ kind: 'restore', item });
                        }}
                      >
                        Recuperar en {folder}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {page !== null && (cursors.length > 1 || page.nextCursor !== null) && (
        <div className="row">
          <button
            type="button"
            className="btn"
            disabled={request !== null || cursors.length < 2}
            onClick={() => movePage(cursors.slice(0, -1))}
          >
            Anterior
          </button>
          <button
            type="button"
            className="btn"
            disabled={request !== null || page.nextCursor === null}
            onClick={() => {
              if (page.nextCursor !== null) movePage([...cursors, page.nextCursor]);
            }}
          >
            Siguiente
          </button>
        </div>
      )}
    </div>
  );
}

/** la sesión puede caducar mientras se lee una lista ya recibida */
export function StudioTrashPanel({
  expiresAt,
  onRestored,
  initialOpen = false,
}: { expiresAt: string; initialOpen?: boolean } & Refresh): JSX.Element | null {
  const [open, setOpen] = useState(initialOpen);
  const [clock, setClock] = useState(Date.now);
  const sessionEnd = Date.parse(expiresAt);
  useEffect(() => {
    if (!Number.isFinite(sessionEnd) || sessionEnd <= clock) return;
    const recheck = (): void => setClock(Date.now());
    const timer = window.setTimeout(
      recheck,
      Math.min(2_147_483_647, Math.max(0, sessionEnd - Date.now())),
    );
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [clock, sessionEnd]);
  if (!(sessionEnd > Math.max(clock, Date.now()))) return null;
  return (
    <section className="panel studio-trash" aria-labelledby="studio-trash-title">
      <header className="panel__head">
        <h2 id="studio-trash-title">
          <Icon name="trash" size={17} /> Papelera
        </h2>
        <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Cerrar papelera' : 'Abrir papelera'}
        </button>
      </header>
      {open && (
        <div className="panel__body">
          <p className="studio-trash__intro">
            Los elementos se conservan durante siete días. Junto a cada uno se indica dónde se
            recuperará y cuándo caduca.
          </p>
          <TrashContents sessionEnd={sessionEnd} {...(onRestored ? { onRestored } : {})} />
        </div>
      )}
    </section>
  );
}
