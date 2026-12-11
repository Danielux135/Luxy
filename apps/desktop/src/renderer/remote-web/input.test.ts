import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ControlMessage } from '@luxy/remote-protocol';
import { bindInput } from './input.js';

function fixture(resumeFromPicture?: () => boolean) {
  const document = Object.assign(new EventTarget(), { activeElement: null as EventTarget | null, fullscreenElement: null as EventTarget | null });
  const window = new EventTarget();
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  const captured = new Set<number>();
  const video = Object.assign(new EventTarget(), {
    videoWidth: 200, videoHeight: 100, clientWidth: 200, clientHeight: 200,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }),
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    focus() { document.activeElement = video; },
  });
  const messages: ControlMessage[] = [];
  const focusLocal = vi.fn(() => {
    document.activeElement = null;
    video.dispatchEvent(new Event('blur'));
  });
  const input = bindInput(video as unknown as HTMLVideoElement, message => { messages.push(message); return true; }, focusLocal, resumeFromPicture);
  const event = (type: string, options: Record<string, unknown> = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { button: 0, isPrimary: true,
      pointerId: 7, clientX: 100, clientY: 100, ...options });
    video.dispatchEvent(e);
    return e;
  };
  return { input, messages, captured, event, document, window, focusLocal, video };
}
afterEach(() => vi.unstubAllGlobals());

describe('control local del vídeo', () => {
  it('tras la pausa, un clic primario en la imagen sólo recupera el foco autorizado', () => {
    const resume = vi.fn(() => false);
    const { input, video, event, messages } = fixture(resume);
    input.setEnabled(false);
    messages.length = 0;
    event('pointerdown', { clientY: 20 });
    event('pointerdown', { button: 2 });
    event('pointerdown', { isPrimary: false });
    expect(resume).not.toHaveBeenCalled();
    expect(event('pointerdown').defaultPrevented).toBe(false);
    resume.mockImplementation(() => { input.setEnabled(true); video.focus(); return true; });
    expect(event('pointerdown').defaultPrevented).toBe(true);
    event('pointerup');
    expect(messages).toEqual([]);
    event('pointerdown'); event('pointerup');
    expect(messages).toMatchObject([{ type: 'mouse.button', action: 'down' }, { type: 'mouse.button', action: 'up' }]);
  });
  it('suelta un arrastre antes de pausar y descarta el final del gesto después de reactivar', () => {
    const { input, messages, captured, event } = fixture();
    event('pointerdown');input.setEnabled(false);input.setEnabled(false);
    for (const type of ['pointermove','pointerup','pointerdown','wheel','keydown']) event(type,{key:'a'});
    expect(messages.map(m=>m.type)).toEqual(['mouse.button','input.release_all']);
    expect(captured.size).toBe(0);
    input.setEnabled(true);event('pointerup');event('pointerdown');event('pointerup');
    expect(messages.slice(2)).toMatchObject([{type:'mouse.button',action:'down'},{type:'mouse.button',action:'up'}]);
  });
  it('libera al salir del área dibujada incluso con captura de puntero y blur duplicado', () => {
    const { messages, captured, event, window } = fixture();
    event('pointerdown');event('pointermove',{clientY:20});window.dispatchEvent(new Event('blur'));
    event('lostpointercapture');event('pointerup');
    expect(captured.size).toBe(0);
    expect(messages.map(m=>m.type)).toEqual(['mouse.button','input.release_all']);
  });
  it('reserva Escape al modo de pantalla completa y deja que Chromium salga', () => {
    const { messages, event, document, video, focusLocal } = fixture();
    document.fullscreenElement=video;event('pointerdown');
    expect(event('keydown',{key:'Escape'}).defaultPrevented).toBe(false);
    document.fullscreenElement=null;document.dispatchEvent(new Event('fullscreenchange'));
    expect(focusLocal).toHaveBeenCalledOnce();
    expect(messages.map(m=>m.type)).toEqual(['mouse.button','input.release_all']);
    event('pointerdown');event('keydown',{key:'Escape'});
    expect(messages.at(-1)).toMatchObject({type:'key.press',key:'escape'});
  });
  it('conserva los deltas pequeños del touchpad, las líneas de rueda y los límites del protocolo', () => {
    const { event, messages }=fixture();
    event('pointerdown');
    event('wheel',{deltaMode:0,deltaX:3,deltaY:-5});
    event('wheel',{deltaMode:1,deltaX:0,deltaY:3});
    event('wheel',{deltaMode:2,deltaX:-1000,deltaY:1000});
    expect(messages.slice(1)).toMatchObject([{dx:.03,dy:.05},{dx:0,dy:-1},{dx:-100,dy:-100}]);
  });
});
