import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import type { IslandAction, IslandBridge, IslandState } from '../../shared/island.js';
import { Icon } from '../ui/Icon.js';
import { IslandComposer } from './IslandComposer.js';
import { IslandHandle, IslandSettingsButton } from './IslandChrome.js';
import { ActivityRelief, ActivitySignal, IslandMark } from './IslandMark.js';
import { islandActivityCopy } from './island-controls.js';

export function Island({bridge}: {bridge: IslandBridge}): JSX.Element {
  const [state,setState] = useState<IslandState|null>(null);
  const [localError,setLocalError] = useState<string|null>(null);
  const revision = useRef(0);
  const mounted = useRef(false);
  const mode = state?.mode;
  const commit = useCallback((next: IslandState) => {
    revision.current++;
    setState(next);
    setLocalError(null);
  }, []);
  const failed = useCallback((error: unknown) => {
    setLocalError(error instanceof Error ? error.message : 'La isla ha perdido la conexión con Luxy.');
  }, []);
  useEffect(() => {
    mounted.current = true;
    const before = revision.current;
    const off = bridge.onState(commit);
    void bridge.getState().then((next) => {
      if (mounted.current && revision.current === before) commit(next);
    },(error: unknown) => { if (mounted.current && revision.current === before) failed(error); });
    return () => { mounted.current = false; revision.current++; off(); };
  }, [bridge,commit,failed]);

  const act = useCallback((action: IslandAction) => {
    const before = ++revision.current;
    void bridge.action(action).then((next) => {
      // una notificación del host puede haber cerrado esta sesión mientras se leía la ventana.
      if (mounted.current && revision.current === before) commit(next);
    },(error: unknown) => { if (mounted.current && revision.current === before) failed(error); });
  }, [bridge,commit,failed]);
  useEffect(() => {
    function escape(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !document.querySelector('dialog[open]')) {
        event.preventDefault(); act({type:'collapse'});
      }
    }
    window.addEventListener('keydown',escape);
    return () => window.removeEventListener('keydown',escape);
  }, [act]);

  if (!state) return <div className="isl-splash" role="status">{localError ?? 'Abriendo la isla…'}</div>;
  const copy = islandActivityCopy(state.activity);
  const error = localError ?? state.error;
  return <div className="isl-window" data-mode={mode} data-activity={state.activity}>
    {mode === 'compose' ? <IslandComposer key={state.session} state={state} act={act} localError={localError}/>
      : mode === 'compact' ? <div className="isl-pill">
        <IslandHandle/>
        <button className="isl-pill-open" type="button" onClick={() => act({type:'compose'})}
          aria-label={'Abrir isla de Luxy · ' + copy.compact}>
          <IslandMark/><strong>Luxy</strong><span className="isl-pill-label">{copy.compact}</span><ActivitySignal/>
        </button>
        <IslandSettingsButton compact open={() => act({type:'openSettings'})}/>
      </div> : <main className="isl-peek">
        <header className="isl-peek-head">
          <IslandHandle/>
          <button type="button" className="isl-peek-open" title="Escribir una petición" onClick={() => act({type:'compose'})}>
            <span className="isl-identity"><IslandMark/><strong>Luxy</strong><i/><span>Isla</span></span><ActivitySignal/>
          </button>
          <IslandSettingsButton open={() => act({type:'openSettings'})}/>
        </header>
        <div className="isl-peek-body">
          <ActivityRelief activity={state.activity}/>
          <div className="isl-peek-line"><span className="isl-dot"/><h1>{copy.title}</h1></div>
          <p>{state.activity === 'idle'
            ? state.shortcutAvailable ? 'Abre la barra desde cualquier aplicación.' : 'El atajo está ocupado. Puedes abrir la barra desde aquí.'
            : state.activity === 'work' ? 'Puedes seguir trabajando mientras Luxy ejecuta la tarea.'
            : state.activity === 'remote' ? 'El visor remoto tiene una sesión abierta.'
            : 'Puedes abrir la respuesta en Conversaciones.'}</p>
          {error && <p role="alert" className="isl-error">{error}</p>}
        </div>
        <footer className="isl-peek-actions">
          {state.activity !== 'idle' && <button type="button" className="isl-text-button" onClick={() => act({type:'openActivity'})}>
            {copy.action}<Icon name="chevron" size={12}/></button>}
          <button className="isl-peek-compose" type="button" onClick={() => act({type:'compose'})}>
            <Icon name="edit" size={14}/>Escribir {state.shortcutAvailable && state.activity === 'idle' && <kbd>{state.shortcutLabel}</kbd>}
          </button>
        </footer>
      </main>}
  </div>;
}
