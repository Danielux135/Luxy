import {
  SPECIAL_KEYS,
  SHORTCUT_KEYS,
  type ControlMessage,
  type Modifier,
  type MouseButton,
} from '@luxy/remote-protocol';

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function picturePoint(x: number, y: number, box: Box, width: number, height: number) {
  if (Math.min(box.width, box.height, width, height) <= 0) return null;
  const scale = Math.min(box.width / width, box.height / height);
  const paintedW = width * scale;
  const paintedH = height * scale;
  const nx = (x - box.left - (box.width - paintedW) / 2) / paintedW;
  const ny = (y - box.top - (box.height - paintedH) / 2) / paintedH;
  return nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1 ? { x: nx, y: ny } : null;
}

type KeyboardInput = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'isComposing'
> &
  Partial<Pick<KeyboardEvent, 'getModifierState' | 'code'>>;

export function translateKey(event: KeyboardInput): ControlMessage | null {
  if (event.isComposing) return null;
  if (!event.metaKey && event.getModifierState?.('AltGraph') && [...event.key].length === 1)
    return { type: 'key.text', text: event.key };
  const name = event.key === ' ' ? 'space' : event.key.toLowerCase().replace(/^arrow/, '');
  // Los atajos usan la posición que mantiene el usuario; el texto conserva su distribución/IME.
  const shortcut = event.ctrlKey || event.altKey || event.metaKey
    ? SHORTCUT_KEYS.find((value) => value === event.code)
    : undefined;
  const key = SPECIAL_KEYS.find((value) => value === name) ?? shortcut;
  if (key) {
    const modifiers: Modifier[] = [];
    if (event.ctrlKey) modifiers.push('ctrl');
    if (event.altKey) modifiers.push('alt');
    if (event.shiftKey) modifiers.push('shift');
    if (event.metaKey) modifiers.push('meta');
    return { type: 'key.press', key, modifiers };
  }
  if (event.ctrlKey || event.altKey || event.metaKey || [...event.key].length !== 1) return null;
  return { type: 'key.text', text: event.key };
}

const buttons: Partial<Record<number, MouseButton>> = { 0: 'left', 1: 'middle', 2: 'right' };

export function bindInput(
  video: HTMLVideoElement,
  send: (message: ControlMessage) => boolean,
  focusLocal: () => void = () => video.blur(),
) {
  const point = (event: MouseEvent) =>
    picturePoint(
      event.clientX,
      event.clientY,
      video.getBoundingClientRect(),
      video.videoWidth,
      video.videoHeight,
    );
  const release = () => send({ type: 'input.release_all' });
  video.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return;
    const coords = point(event);
    const button = buttons[event.button];
    if (!coords || !button) return;
    video.focus();
    if (send({ type: 'mouse.button', action: 'down', button, ...coords })) {
      event.preventDefault();
      video.setPointerCapture(event.pointerId);
    }
  });
  video.addEventListener('pointerup', (event) => {
    if (!event.isPrimary) return;
    const coords = point(event);
    const button = buttons[event.button];
    if (!coords || !button) {
      release();
      return;
    }
    if (send({ type: 'mouse.button', action: 'up', button, ...coords })) event.preventDefault();
  });
  video.addEventListener('pointermove', (event) => {
    if (!event.isPrimary || document.activeElement !== video) return;
    const coords = point(event);
    if (coords) send({ type: 'mouse.move', ...coords });
  });
  video.addEventListener(
    'wheel',
    (event) => {
      if (document.activeElement !== video) return;
      const coords = point(event);
      if (!coords) return;
      if (
        send({
          type: 'mouse.scroll',
          dx: Math.sign(event.deltaX),
          dy: -Math.sign(event.deltaY),
          ...coords,
        })
      )
        event.preventDefault();
    },
    { passive: false },
  );
  video.addEventListener('keydown', (event) => {
    // F6 devuelve siempre el foco a los controles locales.
    if (event.key === 'F6') {
      event.preventDefault();
      release();
      focusLocal();
      return;
    }
    const message = translateKey(event);
    if (message && send(message)) event.preventDefault();
  });
  video.addEventListener('contextmenu', (event) => event.preventDefault());
  for (const name of ['blur', 'pointercancel', 'lostpointercapture'])
    video.addEventListener(name, release);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
}
