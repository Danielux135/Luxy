export type ControlAccess = 'view-only' | 'requested' | 'declined' | 'withdrawn' | 'connecting' | 'available';

export interface FullscreenControlsState {
  sessionActive: boolean;
  videoReady: boolean;
  audioAvailable: boolean;
  muted: boolean;
  controlAccess: ControlAccess;
  inputProtected: boolean;
  inputActive: boolean;
  audioStatus?: string;
}

interface FullscreenActions {
  toggleMuted(): void;
  toggleControl(): void;
  disconnect(): void;
  releaseInput(): void;
}

function controlMessage(state: FullscreenControlsState) {
  switch (state.controlAccess) {
    case 'view-only': return 'Solo ver. Para controlar, desconecta, marca «Solicitar ratón y teclado» y solicita otra sesión.';
    case 'requested': return 'Ratón y teclado solicitados. Esperando la respuesta del otro equipo.';
    case 'declined': return 'El otro equipo no concedió ratón y teclado. Puedes desconectar y pedir otra sesión.';
    case 'withdrawn': return 'El anfitrión ha retirado el control. Puedes seguir viendo la pantalla.';
    case 'connecting': return 'Ratón y teclado autorizados. Conectando el control…';
    case 'available':
      if (state.inputProtected) return 'Control en pausa. En el otro PC, vuelve a una ventana del escritorio autorizado. Si el anfitrión necesita autorizar el control de su cuenta, solicita una sesión atendida.';
      if (!state.videoReady) return 'Ratón y teclado autorizados. Esperando la imagen…';
      return state.inputActive
        ? 'Ratón y teclado en el otro PC. Pulsa F6 para volver a la barra.'
        : 'Control autorizado. Haz clic en la imagen o pulsa «Activar ratón y teclado» para dirigir la entrada al otro PC.';
  }
}

export function mountFullscreen(root: HTMLElement, actions: FullscreenActions) {
  function element<T extends HTMLElement>(id: string): T {
    const node = root.querySelector<T>('#' + id);
    if (!node) throw Error('Falta un control de pantalla del visor.');
    return node;
  }

  const document = root.ownerDocument;
  const toolbar = element('viewer-toolbar');
  const fullscreen = element<HTMLButtonElement>('viewer-fullscreen');
  const mute = element<HTMLButtonElement>('viewer-mute');
  const control = element<HTMLButtonElement>('viewer-control');
  const disconnect = element<HTMLButtonElement>('viewer-disconnect');
  const audioStatus = element('viewer-audio-status');
  const controlStatus = element('viewer-control-status');
  const fullscreenStatus = element('viewer-fullscreen-status');
  const isFullscreen = () => document.fullscreenElement === root;
  const supported = document.fullscreenEnabled && typeof root.requestFullscreen === 'function' &&
    typeof document.exitFullscreen === 'function';
  let state: FullscreenControlsState = {
    sessionActive: false, videoReady: false, audioAvailable: false, muted: true,
    controlAccess: 'view-only', inputProtected: false, inputActive: false,
  };
  let wasFullscreen = isFullscreen();
  let pending: object | undefined;

  function setText(node: HTMLElement, text: string) {
    if (node.textContent !== text) node.textContent = text;
  }

  function render() {
    const full = isFullscreen();
    toolbar.hidden = !state.sessionActive && !full;
    fullscreen.disabled = !full && (!state.videoReady || !supported);
    setText(fullscreen, full ? 'Salir de pantalla completa' : 'Pantalla completa');
    if (full) fullscreen.setAttribute('aria-keyshortcuts', 'Escape');
    else fullscreen.removeAttribute('aria-keyshortcuts');
    mute.disabled = !state.sessionActive || !state.audioAvailable;
    setText(mute, state.muted ? 'Activar audio' : 'Silenciar audio');
    setText(audioStatus, state.audioStatus ??
      (!state.audioAvailable ? 'Sin audio remoto' : state.muted ? 'Audio silenciado' : 'Audio activo'));
    control.hidden = !state.sessionActive || state.controlAccess !== 'available';
    control.disabled = !state.videoReady;
    setText(control, state.inputActive ? 'Volver al control local' : 'Activar ratón y teclado');
    setText(controlStatus, state.sessionActive
      ? controlMessage(state) + (full ? ' Esc sale de pantalla completa.' : '') : '');
    disconnect.disabled = !state.sessionActive;
    if (!supported && state.sessionActive) setText(fullscreenStatus, 'Pantalla completa no disponible en este visor.');
  }

  function focusLocal() {
    if (!toolbar.hidden)
      [control, fullscreen, mute, disconnect].find(button => !button.hidden && !button.disabled)
        ?.focus({ preventScroll: true });
  }

  async function change(enter: boolean) {
    if (pending || enter === isFullscreen() || (enter && fullscreen.disabled)) return;
    const request = {};
    pending = request;
    setText(fullscreenStatus, '');
    try {
      if (enter) {
        actions.releaseInput();
        await root.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      if (pending === request && (enter || isFullscreen())) {
        if (!enter) actions.releaseInput();
        focusLocal();
        setText(fullscreenStatus, enter ? 'No se pudo abrir la pantalla completa.' : 'No se pudo salir. Pulsa Esc.');
      }
    } finally {
      if (pending === request) pending = undefined;
    }
  }

  fullscreen.onclick = () => { void change(!isFullscreen()); };
  mute.onclick = () => { if (!mute.disabled) actions.toggleMuted(); };
  // Mantiene la intención de «Volver al control local» aunque el foco del vídeo
  // se libere al activar la barra. El clic sigue funcionando con ratón y toque.
  control.onpointerdown = event => {
    if (state.inputActive && event.button === 0) event.preventDefault();
  };
  control.onclick = () => {
    if (control.hidden || control.disabled) return;
    if (state.inputActive) {
      actions.releaseInput();
      focusLocal();
    } else actions.toggleControl();
  };
  disconnect.onclick = () => {
    if (disconnect.disabled) return;
    actions.releaseInput();
    actions.disconnect();
  };
  root.addEventListener('keydown', event => {
    if (!isFullscreen() || (event.key !== 'Escape' && event.key !== 'F6')) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') void change(false);
    else {
      actions.releaseInput();
      focusLocal();
    }
  }, true);
  document.addEventListener('fullscreenchange', () => {
    const full = isFullscreen();
    if (full === wasFullscreen) return;
    wasFullscreen = full;
    pending = undefined;
    if (!full) actions.releaseInput();
    render();
    focusLocal();
    if (full && !state.sessionActive) void change(false);
  });
  render();
  return {
    focusLocal,
    setState(next: FullscreenControlsState) {
      if (!next.sessionActive) setText(fullscreenStatus, '');
      state = next;
      render();
      if (!next.sessionActive && isFullscreen()) void change(false);
    },
  };
}
