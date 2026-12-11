import { afterEach, expect, it, vi } from 'vitest';
import { fixture, openViewer } from './enrollment-test-fixture.js';
import type { ViewerSession } from './session.js';
import { inMemoryIdb } from './viewer-store-fixture.js';

type Hooks = ConstructorParameters<typeof ViewerSession>[4];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('./session.js');
});

it.each([false, true])('los botones sólo cambian el modo que elige la persona (guardado: %s)', async saved => {
  let args!: ConstructorParameters<typeof ViewerSession>;
  vi.doMock('./session.js', () => ({
    ViewerSession: class {
      sid = crypto.randomUUID();
      start = async () => {};
      send = () => true;
      constructor(...params: ConstructorParameters<typeof ViewerSession>) { args = params; }
    },
  }));
  const f = await fixture(false);
  const factor = { credentialId: 'AQID', spki: 'BAUG' };
  if (saved) Object.assign(f.pair, { remembered: { factor, hostId: f.pair.hostId, deviceId: f.pair.deviceId,
    hostKey: f.pair.hostKey, peerKey: f.identity.publicKey, gateway: f.pins.gatewayOrigin, origin: location.origin } });
  if (saved) vi.stubGlobal('indexedDB', inMemoryIdb({
    ['identity:' + f.pins.gatewayOrigin]: f.identity,
    ['pair:' + f.pins.gatewayOrigin]: f.pair,
  }));
  await openViewer(f, async () => Response.json({ gateway: f.pins.gatewayOrigin }), saved ? 'Equipo recordado' : 'Equipo emparejado');
  const get = f.element;
  expect(get('connect-remember').hidden).toBe(saved);
  expect(get('connect-remembered').hidden).toBe(false);
  expect(get('connect-remembered').disabled).toBe(!saved);
  await get('connect').onclick();
  expect(args[3]).toBeFalsy();
  expect(get('status').textContent).toContain('Solicitud sin ratón ni teclado.');
  expect(args[8]).toEqual({ mode: 'attended' });
  args[4].ended('Fin de prueba');
  Object.assign(get('control'), { checked: true });
  await get(saved ? 'connect-remembered' : 'connect-remember').onclick();
  expect(args[3]).toBe(true);
  expect(get('status').textContent).toContain('Solicitud con ratón y teclado.');
  expect(args[8]).toEqual(saved ? { mode: 'remembered', factor } : { mode: 'enroll' });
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
  expect(state()).toContain('solicita una sesión atendida');
  hooks.inputProtection?.(false);
  expect(state()).toContain('Pulsa F6');
  await control.onclick();
  expect(document.activeElement).toBe(control);
  expect(state()).toContain('Haz clic en la imagen');
  await control.onclick();
  hooks.inputRevoked?.();
  expect(state()).toContain('El anfitrión ha retirado el control');
  expect(control.hidden).toBe(true);
  expect(get('viewer-disconnect').disabled).toBe(false);
});
