import { afterEach, expect, it, vi } from 'vitest';
import { fixture, openViewer } from './enrollment-test-fixture.js';
import type { ViewerSession } from './session.js';

type Hooks = ConstructorParameters<typeof ViewerSession>[4];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('./session.js');
});

it('cablea solicitud, permiso, foco y pausa de Windows con la barra del visor real', async () => {
  let hooks!: Hooks;
  const start = vi.fn(async () => {});
  vi.doMock('./session.js', () => ({
    ViewerSession: class {
      sid = crypto.randomUUID();
      start = start;
      send = () => true;
      setVideoQuality = () => 1;
      constructor(...args: ConstructorParameters<typeof ViewerSession>) { hooks = args[4]; }
    },
  }));
  const f = await fixture(false);
  await openViewer(f, async () => Response.json({ gateway: f.pins.gatewayOrigin }));
  const get = f.element;
  const video = get('screen');
  let first = () => {};
  Object.assign(video, {
    focus() { Object.assign(document, { activeElement: video }); },
    requestVideoFrameCallback(fn: () => void) { first = fn; return 1; },
    cancelVideoFrameCallback() {},
  });
  const control = get('viewer-control');
  Object.assign(control, { focus() { Object.assign(document, { activeElement: control }); } });
  Object.assign(document, { hasFocus: () => true });
  const state = () => get('viewer-control-status').textContent;
  Object.assign(get('control'), { checked: true });
  await get('connect').onclick();
  expect(state()).toContain('Esperando la respuesta');
  hooks.permissions?.(['view']);
  hooks.qualityReady?.();
  expect(state()).toContain('no concedió');
  expect(control.hidden).toBe(true);
  hooks.ended('Fin de prueba');
  await get('connect').onclick();
  hooks.permissions?.(['view', 'control']);
  expect(state()).toContain('Conectando el control');
  hooks.qualityReady?.();
  expect(control.disabled).toBe(true);
  hooks.media({} as MediaStream, () => {}, {} as RTCRtpReceiver);
  first();
  expect(control.disabled).toBe(false);
  expect(state()).toContain('Haz clic en la imagen');
  await control.onclick();
  expect(document.activeElement).toBe(video);
  expect(state()).toContain('Pulsa F6');
  hooks.inputProtection?.(true);
  expect(state()).toContain('Si Luxy se ejecuta como administrador');
  hooks.inputProtection?.(false);
  expect(state()).toContain('Pulsa F6');
  await control.onclick();
  expect(document.activeElement).toBe(control);
  expect(state()).toContain('Haz clic en la imagen');
});
