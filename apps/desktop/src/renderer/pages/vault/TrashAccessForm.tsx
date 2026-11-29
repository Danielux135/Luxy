import { useRef, useState, type FormEvent, type JSX } from 'react';
import { Notice } from '../../ui/primitives.js';
import type { TrashAuthorization } from './StudioTrashPanel.js';

export function TrashAccessForm({ access }: { access: TrashAuthorization }): JSX.Element | null {
  const [method, setMethod] = useState<'password' | 'recovery'>('password');
  const [attempted, setAttempted] = useState(false);
  const credential = useRef<HTMLInputElement>(null);
  const verifying = useRef(false);
  if (access.state === 'ready') return null;
  if (access.state === 'checking') return <p role="status">{access.message}</p>;
  if (access.state !== 'personal' && access.state !== 'session') {
    return <div><Notice tone="warn">{access.message}</Notice>
      <button type="button" className="btn" onClick={access.recheck}>Volver a comprobar</button>
    </div>;
  }
  const verify = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const input = credential.current;
    if (!input || !input.value || verifying.current || access.busy) return;
    verifying.current = true;
    const value = input.value;
    input.value = '';
    setAttempted(true);
    try { await access.authenticate(method, value); }
    finally { verifying.current = false; }
  };
  return <form className="trash-access-form" onSubmit={(event) => void verify(event)}>
    <p>{access.message}</p>
    {access.email && <p>Usa la cuenta de Privado vinculada a este equipo.</p>}
    <label className="field"><span>{method === 'password' ? 'Contraseña de Privado' : 'Clave de recuperación'}</span>
      <input key={method} ref={credential} type="password" autoComplete="off" required disabled={access.busy}/>
    </label>
    {attempted && access.error && <Notice tone="fault">{access.error}</Notice>}
    <div className="row">
      <button type="submit" className="btn btn--primary" disabled={access.busy}>{access.busy ? 'Verificando…' : 'Verificar identidad'}</button>
      <button type="button" className="btn btn--quiet" disabled={access.busy} onClick={() => {
        setAttempted(false);
        setMethod((current) => current === 'password' ? 'recovery' : 'password');
      }}>{method === 'password' ? 'Usar clave de recuperación' : 'Usar contraseña'}</button>
    </div>
  </form>;
}
