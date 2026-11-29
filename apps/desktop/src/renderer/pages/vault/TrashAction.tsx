import { useState, type JSX } from 'react';
import { Icon } from '../../ui/Icon.js';

export function TrashAction({
  label,
  title,
  move,
  disabled = false,
  detail,
}: {
  label: string;
  title: string;
  move: () => Promise<boolean>;
  disabled?: boolean;
  detail?: string;
}): JSX.Element {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!confirm)
    return (
      <button
        type="button"
        className="btn btn--quiet"
        disabled={disabled}
        onClick={() => setConfirm(true)}
      >
        <Icon name="trash" size={15} /> {label}
      </button>
    );
  return (
    <div className="studio-trash__confirm" role="group" aria-label={label}>
      <p>
        ¿Mover «{title}» a la papelera? Podrás recuperarlo durante siete días en Privado → Papelera.{' '}
        {detail}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            setError('');
            setConfirm(false);
          }}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={busy || disabled}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            setError('');
            try {
              if (await move()) setConfirm(false);
              else
                setError('No se ha completado el movimiento. Comprueba el aviso de esta sección.');
            } catch {
              setError('No se pudo mover a la papelera. Vuelve a intentarlo.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Moviendo…' : 'Mover a la papelera'}
        </button>
      </div>
    </div>
  );
}
