import { expect, it, vi } from 'vitest';
import { mountFullscreen, type FullscreenControlsState } from './fullscreen.js';

const connected: FullscreenControlsState = {
  sessionActive: true, videoReady: true, audioAvailable: true, muted: true,
  controlAccess: 'available', inputProtected: false, inputActive: false,
};

function fixture() {
  class Control {
    hidden = false;
    disabled = false;
    textContent = '';
    readonly focus = vi.fn();
    readonly setAttribute = vi.fn();
    readonly removeAttribute = vi.fn();
    readonly classList = { toggle: vi.fn() };
    onclick?: () => void;
    onpointerdown?: (event: Event & { button: number }) => void;
  }
  const controls = new Map<string, Control>();
  const button = (id: string) => {
    if (!controls.has(id)) controls.set(id, new Control());
    return controls.get(id)!;
  };
  const ownerDocument = Object.assign(new EventTarget(), {
    fullscreenEnabled: true,
    fullscreenElement: null as EventTarget | null,
    exitFullscreen: vi.fn(async () => nativeChange(false)),
  });
  const root = Object.assign(new EventTarget(), {
    ownerDocument,
    querySelector: (id: string) => button(id.slice(8)),
    requestFullscreen: vi.fn(async () => nativeChange(true)),
  });
  function nativeChange(active: boolean) {
    ownerDocument.fullscreenElement = active ? root : null;
    ownerDocument.dispatchEvent(new Event('fullscreenchange'));
  }
  const actions = { releaseInput: vi.fn(), toggleMuted: vi.fn(), toggleControl: vi.fn(), disconnect: vi.fn() };
  const panel = mountFullscreen(root as unknown as HTMLElement, actions);
  const key = (key: string) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key });
    root.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { actions, button, key, nativeChange, ownerDocument, panel, root };
}

it('muestra el audio y permite desconectar en la vista normal', () => {
  const ui = fixture();
  expect(ui.button('toolbar').hidden).toBe(true);
  ui.panel.setState({ ...connected, videoReady: false, controlAccess: 'view-only',
    audioAvailable: false, audioStatus: 'Esperando sonido' });
  expect(ui.button('toolbar').hidden).toBe(false);
  expect(ui.button('fullscreen').disabled).toBe(true);
  expect(ui.button('mute').disabled).toBe(true);
  expect(ui.button('audio-status').textContent).toBe('Esperando sonido');
  expect(ui.button('control').hidden).toBe(true);
  expect(ui.button('control-status').textContent).toContain('marca «Solicitar ratón y teclado»');
  ui.button('mute').onclick?.();
  expect(ui.actions.toggleMuted).not.toHaveBeenCalled();
  ui.panel.setState(connected);
  ui.button('mute').onclick?.();
  expect(ui.actions.toggleMuted).toHaveBeenCalledOnce();
  expect(ui.button('mute').textContent).toBe('Activar audio');
  ui.panel.setState({ ...connected, muted: false });
  expect(ui.button('audio-status').textContent).toBe('Audio activo');
  expect(ui.button('mute').textContent).toBe('Silenciar audio');
  ui.button('disconnect').onclick?.();
  expect(ui.actions.disconnect).toHaveBeenCalledOnce();
  expect(ui.actions.releaseInput).toHaveBeenCalledOnce();
});

it('F6 devuelve el foco local y Escape o la salida del navegador liberan el control', async () => {
  const ui = fixture();
  ui.panel.setState(connected);
  expect(ui.key('F6')).toBe(false);
  ui.button('fullscreen').onclick?.();
  await Promise.resolve();
  expect(ui.ownerDocument.fullscreenElement).toBe(ui.root);
  expect(ui.button('fullscreen').textContent).toBe('Salir de pantalla completa');
  expect(ui.actions.releaseInput).toHaveBeenCalledOnce();
  expect(ui.key('F6')).toBe(true);
  expect(ui.actions.releaseInput).toHaveBeenCalledTimes(2);
  expect(ui.ownerDocument.fullscreenElement).toBe(ui.root);
  ui.ownerDocument.exitFullscreen.mockImplementationOnce(() => {
    ui.nativeChange(false);
    return new Promise(() => {});
  });
  expect(ui.key('Escape')).toBe(true);
  expect(ui.ownerDocument.exitFullscreen).toHaveBeenCalledOnce();
  expect(ui.actions.releaseInput).toHaveBeenCalledTimes(3);
  expect(ui.button('control').focus).toHaveBeenLastCalledWith({ preventScroll: true });
  // El cambio nativo ya observado permite volver a entrar aunque tarde la promesa.
  ui.button('fullscreen').onclick?.();
  await Promise.resolve();
  expect(ui.ownerDocument.fullscreenElement).toBe(ui.root);
  ui.nativeChange(false);
  expect(ui.actions.releaseInput).toHaveBeenCalledTimes(5);
  expect(ui.button('fullscreen').textContent).toBe('Pantalla completa');
});

it('distingue la solicitud, la decisión del anfitrión y la protección de Windows en la barra', () => {
  const ui = fixture();
  for (const [access, text] of [
    ['requested', 'Esperando la respuesta'], ['declined', 'no concedió'], ['connecting', 'Conectando el control'],
  ] as const) {
    ui.panel.setState({ ...connected, controlAccess: access });
    expect(ui.button('control-status').textContent).toContain(text);
    expect(ui.button('control').hidden).toBe(true);
    ui.button('control').onclick?.();
    expect(ui.actions.toggleControl).not.toHaveBeenCalled();
  }
  ui.panel.setState({ ...connected, videoReady: false });
  expect(ui.button('control-status').textContent).toContain('Esperando la imagen');
  expect(ui.button('control').disabled).toBe(true);
  ui.panel.setState(connected);
  expect(ui.button('control-status').textContent).toContain('Haz clic en la imagen');
  ui.panel.setState({ ...connected, inputActive: true });
  expect(ui.button('control-status').textContent).toContain('Pulsa F6');
  ui.panel.setState({ ...connected, inputActive: true, inputProtected: true });
  expect(ui.button('control-status').textContent).toContain('Si Luxy se ejecuta como administrador');
  ui.nativeChange(true);
  expect(ui.button('control-status').textContent).toContain('Esc sale de pantalla completa');
});

it('el clic para liberar el ratón del visor no vuelve a tomar el control', () => {
  const ui = fixture();
  ui.panel.setState({ ...connected, inputActive: true });
  const button = ui.button('control');
  expect(button.textContent).toBe('Volver al control local');
  const pointer = Object.assign(new Event('pointerdown', { cancelable: true }), { button: 0 });
  button.onpointerdown?.(pointer);
  expect(pointer.defaultPrevented).toBe(true);
  button.onclick?.();
  expect(ui.actions.releaseInput).toHaveBeenCalledOnce();
  expect(ui.actions.toggleControl).not.toHaveBeenCalled();
  ui.panel.setState(connected);
  button.onclick?.();
  expect(ui.actions.toggleControl).toHaveBeenCalledOnce();
});

it('sale si la sesión acaba durante la entrada y anuncia un fallo de pantalla completa', async () => {
  const ui = fixture();
  ui.panel.setState(connected);
  ui.root.requestFullscreen.mockRejectedValueOnce(new Error('API denegada'));
  ui.button('fullscreen').onclick?.();
  await Promise.resolve();
  expect(ui.button('fullscreen-status').textContent).toBe('No se pudo abrir la pantalla completa.');
  let open = () => {};
  ui.root.requestFullscreen.mockImplementationOnce(() => new Promise(resolve => {
    open = () => { ui.nativeChange(true); resolve(); };
  }));
  ui.button('fullscreen').onclick?.();
  ui.panel.setState({ ...connected, sessionActive: false });
  open();
  await Promise.resolve();
  expect(ui.ownerDocument.fullscreenElement).toBe(null);
  expect(ui.button('toolbar').hidden).toBe(true);
});
