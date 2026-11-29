import { useEffect, useState, type JSX } from 'react';
import type { IslandStudioBridge } from '../../shared/island.js';
import { Notice, Panel } from './primitives.js';

export function IslandSettings(): JSX.Element {
  const [settings, setSettings] = useState<Awaited<ReturnType<IslandStudioBridge['getIslandSettings']>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void window.luxy.getIslandSettings().then(value => { if (active) setSettings(value); })
      .catch(() => { if (active) setError('No se pudo leer la preferencia de la isla.'); });
    return () => { active = false; };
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
    {settings?.enabled && <div className="row"><button className="btn" disabled={busy} onClick={() => void update(() => window.luxy.openIsland())}>Abrir la barra</button>
      <span className="field__hint">{settings.shortcutAvailable ? <>Desde otra aplicación, pulsa <kbd>{settings.shortcutLabel}</kbd> para usar su selección o capturar su ventana.</> : 'El atajo no está disponible. Puedes abrir la barra aquí o desde la bandeja.'}</span></div>}
    {error && <Notice tone="fault">{error}</Notice>}
  </Panel>;
}
