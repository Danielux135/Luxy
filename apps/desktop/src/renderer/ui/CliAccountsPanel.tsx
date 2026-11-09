// la tarjeta «Cuentas» de Inicio y el boton de iniciar sesion que tambien sale
// en un fallo de sesion de Privado (`D-115`).
//
// La contrasena se escribe en la pagina oficial, que abre el propio CLI en el
// navegador. Aqui solo se ensena el enlace por si no se abrio y, en Claude, se
// pega el codigo que da esa pagina.
import { useId, useState, type JSX } from 'react';
import type { LocalCliProvider } from '@luxy/shared';
import {
  CLI_LABELS,
  canStartLogin,
  cancelCliLoginFromUi,
  cliAccountWarning,
  describeCliSession,
  loadCliAccounts,
  loginInProgress,
  sendCliLoginCodeFromUi,
  startCliLoginFromUi,
  useCliAccounts,
} from '../cli-accounts.js';
import { Notice, Panel, Skeleton, Tag } from './primitives.js';

const PHASE_TEXT = {
  starting: 'Abriendo el inicio de sesión…',
  waiting: 'Termina los pasos en el navegador. Luxy espera.',
  'needs-code':
    'Termina los pasos en el navegador. Si la página te da un código, pégalo aquí.',
} as const;

/** lo que se ve mientras un inicio de sesion esta abierto, y al acabar */
function CliLoginBox({ provider }: { provider: LocalCliProvider }): JSX.Element | null {
  const { login } = useCliAccounts();
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeId = useId();

  if (login === null || login.provider !== provider) return null;

  if (login.phase === 'succeeded') {
    return <Notice tone="ok">Sesión iniciada en {CLI_LABELS[provider]}.</Notice>;
  }
  if (login.phase === 'cancelled') {
    return <Notice tone="idle">Inicio de sesión cancelado.</Notice>;
  }
  if (login.phase === 'failed') {
    return <Notice tone="fault">{login.message ?? 'No se pudo iniciar sesión.'}</Notice>;
  }

  const submit = async (): Promise<void> => {
    const trimmed = code.trim();
    if (trimmed.length === 0) return;
    setSending(true);
    const failure = await sendCliLoginCodeFromUi(provider, trimmed);
    setSending(false);
    setError(failure);
    if (failure === null) setCode('');
  };

  return (
    <div className="stack">
      <Notice tone="busy">{PHASE_TEXT[login.phase]}</Notice>
      {login.url !== null && (
        <p className="field__hint">
          ¿No se ha abierto el navegador?{' '}
          <a href={login.url} target="_blank" rel="noreferrer">
            Abre la página de inicio de sesión
          </a>
          .
        </p>
      )}
      {login.phase === 'needs-code' && (
        <div className="field">
          <label htmlFor={codeId}>Código de la página</label>
          <div className="row">
            <input
              id={codeId}
              value={code}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit();
              }}
            />
            <button
              className="btn btn--primary"
              disabled={sending || code.trim().length === 0}
              onClick={() => void submit()}
            >
              Enviar código
            </button>
          </div>
          <p className="field__hint">Va solo a {CLI_LABELS[provider]}: Luxy no lo guarda.</p>
        </div>
      )}
      {error !== null && <Notice tone="fault">{error}</Notice>}
      <div className="row">
        <button
          className="btn btn--quiet"
          onClick={() => {
            void cancelCliLoginFromUi(provider).then(setError);
          }}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** «Iniciar sesion» de un CLI, con su bloque de seguimiento debajo */
export function CliLoginButton({ provider }: { provider: LocalCliProvider }): JSX.Element {
  const { accounts, login } = useCliAccounts();
  const [error, setError] = useState<string | null>(null);
  const account = accounts?.find((entry) => entry.provider === provider) ?? null;
  // sin datos todavia se deja pulsar: el proceso principal dice si no se puede
  const enabled = account === null ? !loginInProgress(login) : canStartLogin(account, login);

  return (
    <div className="stack">
      <div className="row">
        <button
          className="btn btn--primary"
          disabled={!enabled}
          onClick={() => {
            setError(null);
            void startCliLoginFromUi(provider).then(setError);
          }}
        >
          Iniciar sesión en {CLI_LABELS[provider]}
        </button>
      </div>
      {error !== null && <Notice tone="fault">{error}</Notice>}
      <CliLoginBox provider={provider} />
    </div>
  );
}

export function CliAccountsPanel(): JSX.Element {
  const { accounts, loading, error, agentRefreshed } = useCliAccounts();

  return (
    <Panel
      title="Cuentas"
      actions={
        <button className="btn" disabled={loading} onClick={() => void loadCliAccounts(true)}>
          {loading ? 'Comprobando…' : 'Volver a comprobar'}
        </button>
      }
    >
      <p className="field__hint">
        Claude Code y Codex usan tu sesión de este equipo. «Volver a comprobar» también relee sus
        modelos y niveles de razonamiento, por si se han actualizado.
      </p>
      {error !== null && <Notice tone="fault">{error}</Notice>}
      {agentRefreshed === false && (
        <Notice tone="warn">
          El agente no pudo volver a detectarlos. Reinícialo desde «Maquina» para que use lo nuevo.
        </Notice>
      )}
      {accounts === null ? (
        loading ? (
          <Skeleton rows={2} />
        ) : (
          <Notice tone="idle">Todavía no se ha comprobado.</Notice>
        )
      ) : (
        <ul className="list">
          {accounts.map((account) => {
            const session = describeCliSession(account);
            const warning = cliAccountWarning(account);
            return (
              <li key={account.provider}>
                <div className="list__main stack">
                  <div className="list__name">
                    {CLI_LABELS[account.provider]} <Tag tone={session.tone}>{session.text}</Tag>
                  </div>
                  <div className="list__meta">
                    {account.version ?? 'versión desconocida'}
                    {account.configuredModel !== null &&
                      ` · modelo por defecto: ${account.configuredModel}`}
                    {account.catalog !== null &&
                      account.catalog.models.length > 0 &&
                      ` · ${account.catalog.models.length} modelos`}
                  </div>
                  {warning !== null && <Notice tone="warn">{warning}</Notice>}
                  {account.installed && <CliLoginButton provider={account.provider} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
