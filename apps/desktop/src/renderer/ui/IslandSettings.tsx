import { useEffect, useId, useRef, useState, type JSX } from 'react';
import type { IslandSettings as Preferences, IslandStudioBridge } from '../../shared/island.js';
import { Icon } from './Icon.js';
import { Notice, Panel } from './primitives.js';
import './island-settings.css';

const corners = {
  'top-left': 'Arriba a la izquierda',
  'top-right': 'Arriba a la derecha',
  'bottom-left': 'Abajo a la izquierda',
  'bottom-right': 'Abajo a la derecha',
} satisfies Record<NonNullable<Preferences['corner']>, string>;

type Update = (command: () => Promise<Preferences>) => Promise<void>;

export function IslandSettings(): JSX.Element {
  const [settings, setSettings] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const group = useId();
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    const initial = revision.current;
    const stop = window.luxy.onIslandSettingsChanged(value => {
      if (active) { revision.current++; setSettings(value); setError(''); }
    });
    void window.luxy.getIslandSettings().then(value => { if (active && initial === revision.current) setSettings(value); })
      .catch(() => { if (active && initial === revision.current) setError('No se pudieron leer los ajustes de la isla.'); });
    return () => { active = false; revision.current++; stop(); };
  }, []);
  const update: Update = async (command) => {
    setBusy(true); setError('');
    const before = ++revision.current;
    try {
      const result = await command();
      if (before === revision.current) setSettings(result);
    }
    catch (cause) { if (before === revision.current) setError(cause instanceof Error ? cause.message : 'No se pudo cambiar la isla.'); }
    finally { setBusy(false); }
  };
  return <Panel title="La isla de Luxy">
    {!settings && !error && <p role="status">Cargando ajustes…</p>}
    {settings && <IslandSettingsForm settings={settings} busy={busy} group={group} bridge={window.luxy} update={update}/>}
    {error && <Notice tone="fault">{error}</Notice>}
  </Panel>;
}

export function IslandSettingsForm({settings, busy, group, bridge, update}: {
  settings: Preferences; busy: boolean; group: string;
  bridge: Pick<IslandStudioBridge, 'setIslandEnabled' | 'configureIsland' | 'openIsland'>;
  update: Update;
}): JSX.Element {
  return <div className="island-preferences">
      <label className="check"><input type="checkbox" checked={settings.enabled} disabled={busy}
        onChange={event => { const enabled = event.currentTarget.checked; void update(() => bridge.setIslandEnabled(enabled)); }}/>
        <span>Activar la isla<small>La isla se oculta mientras Privado está desbloqueado.</small></span>
      </label>
      <fieldset className="island-visibility" disabled={busy}>
        <legend>Cuándo mostrarla</legend>
        <div className="island-visibility-options">
          {(['shortcut','always'] as const).map(visibility => <label key={visibility} className="island-visibility-option">
            <input type="radio" name={group} value={visibility} checked={settings.visibility === visibility}
              onChange={() => void update(() => bridge.configureIsland({visibility}))}/>
            <span><strong>{visibility === 'shortcut' ? 'Solo al abrirla' : 'Siempre visible'}</strong>
              <small>{visibility === 'shortcut' ? 'Abre con el atajo y oculta con Esc.' : 'La píldora muestra la actividad sobre tus ventanas.'}</small>
            </span>
          </label>)}
        </div>
      </fieldset>
      <div className="island-position">
        <label htmlFor={group+'position'}>Posición</label>
        <div className="island-position-controls">
          <select id={group+'position'} disabled={busy} value={settings.corner ?? 'current'}
            onChange={event => {
              const choice = event.currentTarget.value;
              if (Object.hasOwn(corners, choice)) {
                void update(() => bridge.configureIsland({corner:choice as keyof typeof corners}));
              }
            }}>
            {!settings.corner && <option value="current" disabled>{settings.positioned ? 'Personalizada' : 'Centro superior'}</option>}
            {Object.entries(corners).map(([value, text]) => <option value={value} key={value}>{text}</option>)}
          </select>
          {settings.positioned && <button type="button" className="btn" disabled={busy}
            onClick={() => void update(() => bridge.configureIsland({resetPosition:true}))}>
            <Icon name="restore" size={15}/>Restablecer posición
          </button>}
        </div>
        <small>También puedes arrastrar la isla por el asa de seis puntos.</small>
      </div>
      {settings.enabled && <div className="island-launch">
        <button type="button" className="btn" disabled={busy || !!settings.pausedBy} onClick={() => void update(() => bridge.openIsland())}>Abrir la barra</button>
        <span className="field__hint" role="status">{settings.pausedBy === 'vault' ? 'Bloquea la bóveda en Privado para volver a usar la isla y su atajo.'
          : settings.pausedBy === 'windows' ? 'La isla se reactivará cuando vuelvas al escritorio de Windows.'
          : settings.shortcutAvailable ? <>Atajo activo <kbd>{settings.shortcutLabel}</kbd></>
          : 'Windows tiene ocupados los atajos. Puedes abrir la barra aquí mientras Luxy vuelve a intentarlo.'}</span>
      </div>}
    </div>;
}
