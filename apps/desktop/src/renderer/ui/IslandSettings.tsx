import { useEffect, useState, type JSX } from 'react';
import type { IslandStudioBridge } from '../../shared/island.js';
import { Notice, Panel } from './primitives.js';

export function IslandSettings(): JSX.Element {
  const [settings, setSettings] = useState<Awaited<ReturnType<IslandStudioBridge['getIslandSettings']>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let receivedChange = false;
    const stop = window.luxy.onIslandSettingsChanged(value => {
      receivedChange = true;
      if (active) { setSettings(value); setError(''); }
    });
    void window.luxy.getIslandSettings().then(value => { if (active && !receivedChange) setSettings(value); })
      .catch(() => { if (active && !receivedChange) setError('No se pudo leer la preferencia de la isla.'); });
    return () => { active = false; stop(); };
  }, []);
  const update = async (command: () => ReturnType<IslandStudioBridge['getIslandSettings']>): Promise<void> => {
    setBusy(true); setError('');
    try { setSettings(await command()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cambiar la isla.'); }
    finally { setBusy(false); }
  };
  return <Panel title="La isla de Luxy">
    <label className="check"><input type="checkbox" checked={settings?.enabled ?? false} disabled={busy || !settings}
      onChange={event => { const enabled = event.currentTarget.checked; void update(() => window.luxy.setIslandEnabled(enabled)); }}/>
      <span>Mostrar la isla sobre mis ventanas<small>Pasa el ratón para ver la actividad. La isla se oculta mientras la bóveda está desbloqueada.</small></span>
    </label>
    {settings?.enabled && <div className="row"><button className="btn" disabled={busy || !!settings.pausedBy} onClick={() => void update(() => window.luxy.openIsland())}>Abrir la barra</button>
      <span className="field__hint" role="status">{settings.pausedBy === 'vault' ? 'Bloquea la bóveda en Privado para volver a usar la isla y su atajo.'
        : settings.pausedBy === 'windows' ? 'La isla se reactivará cuando vuelvas al escritorio de Windows.'
        : settings.shortcutAvailable ? <>Atajo activo: <kbd>{settings.shortcutLabel}</kbd>. Úsalo desde la ventana que quieras consultar.</>
        : 'Windows tiene ocupados los atajos. Puedes abrir la barra aquí mientras Luxy vuelve a intentarlo.'}</span></div>}
    {error && <Notice tone="fault">{error}</Notice>}
  </Panel>;
}
