export interface FullscreenControlsState {
  sessionActive: boolean;
  videoReady: boolean;
  audioAvailable: boolean;
  muted: boolean;
  controlAllowed: boolean;
  inputActive: boolean;
  audioStatus?: string;
}

interface FullscreenActions {
  toggleMuted(): void;
  toggleControl(): void;
  disconnect(): void;
  releaseInput(): void;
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
    sessionActive: false, videoReady: false, audioAvailable: false, muted: true, controlAllowed: false, inputActive: false,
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
    control.hidden = !state.sessionActive || !state.controlAllowed;
    setText(control, state.inputActive ? 'Volver al control local' : 'Tomar control remoto');
    controlStatus.classList.toggle('viewer-sr-only', !control.hidden);
    setText(controlStatus, control.hidden ? 'Solo ver'
      : state.inputActive ? 'Ratón y teclado en el equipo remoto.' : 'Ratón y teclado en este equipo.');
    disconnect.disabled = !state.sessionActive;
    if (!supported && state.sessionActive) setText(fullscreenStatus, 'Pantalla completa no disponible en este visor.');
  }

  function focusLocal() {
    if (!toolbar.hidden)
      [fullscreen, control, mute, disconnect].find(button => !button.hidden && !button.disabled)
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
    if (control.hidden) return;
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
