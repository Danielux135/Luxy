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

// Chromium can deliver one wheel notch as roughly 100 CSS pixels or three lines.
// Preserve fractional touchpad deltas instead of rounding every tiny movement to a notch.
function wheelNotches(delta: number, mode: number, pagePixels: number): number {
  const steps = mode === 1 ? delta / 3 : mode === 2 ? delta * pagePixels / 100 : delta / 100;
  return Math.max(-100, Math.min(100, steps));
}

export function bindInput(
  video: HTMLVideoElement,
  send: (message: ControlMessage) => boolean,
  focusLocal: () => void = () => video.blur(),
  resumeFromPicture?: () => boolean,
) {
  let enabled = true;
  let released = false;
  let pointer: number | undefined;
  const point = (event: MouseEvent) =>
    picturePoint(
      event.clientX,
      event.clientY,
      video.getBoundingClientRect(),
      video.videoWidth,
      video.videoHeight,
    );
  const forward = (message: ControlMessage) => {
    if (!enabled || !send(message)) return false;
    released = false;
    return true;
  };
  const release = () => {
    const captured = pointer;
    pointer = undefined;
    if (enabled && !released) released = send({ type: 'input.release_all' });
    if (captured !== undefined && video.hasPointerCapture(captured))
      video.releasePointerCapture(captured);
  };
  video.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return;
    const coords = point(event);
    const button = buttons[event.button];
    if (!coords || !button) return;
    if (!enabled) {
      // Tras F6 el primer clic sólo devuelve el foco. El siguiente ya puede accionar el escritorio.
      if (button === 'left' && resumeFromPicture?.()) event.preventDefault();
      return;
    }
    if (forward({ type: 'mouse.button', action: 'down', button, ...coords })) {
      event.preventDefault();
      video.focus();
      pointer = event.pointerId;
      video.setPointerCapture(event.pointerId);
    }
  });
  video.addEventListener('pointerup', (event) => {
    if (!enabled || !event.isPrimary || event.pointerId !== pointer) return;
    const coords = point(event);
    const button = buttons[event.button];
    if (!coords || !button) {
      release();
      return;
    }
    if (forward({ type: 'mouse.button', action: 'up', button, ...coords })) event.preventDefault();
    else release();
  });
  video.addEventListener('pointermove', (event) => {
    if (!enabled || !event.isPrimary || document.activeElement !== video) return;
    const coords = point(event);
    if (coords) forward({ type: 'mouse.move', ...coords });
    else if (event.pointerId === pointer) release();
  });
  video.addEventListener(
    'wheel',
    (event) => {
      if (!enabled || document.activeElement !== video) return;
      const coords = point(event);
      if (!coords) return;
      if (
        forward({
          type: 'mouse.scroll',
          dx: wheelNotches(event.deltaX, event.deltaMode, video.clientWidth),
          dy: -wheelNotches(event.deltaY, event.deltaMode, video.clientHeight),
          ...coords,
        })
      )
        event.preventDefault();
    },
    { passive: false },
  );
  video.addEventListener('keydown', (event) => {
    // Leave Escape's normal fullscreen exit to the browser. F6 always returns local focus.
    if (event.key === 'F6' || (event.key === 'Escape' && document.fullscreenElement)) {
      if (event.key === 'F6') event.preventDefault();
      release();
      focusLocal();
      return;
    }
    if (!enabled) return;
    const message = translateKey(event);
    if (message && forward(message)) event.preventDefault();
  });
  video.addEventListener('contextmenu', (event) => { if (enabled) event.preventDefault(); });
  video.addEventListener('blur', release);
  for (const name of ['pointercancel', 'pointerleave', 'lostpointercapture'] as const)
    video.addEventListener(name, event => { if (event.pointerId === pointer) release(); });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) release();
  });
  return {
    release,
    setEnabled(next: boolean) {
      if (enabled === next) return;
      if (!next) release();
      enabled = next;
      released = !next;
      if (!next && document.activeElement === video) focusLocal();
    },
  };
}
