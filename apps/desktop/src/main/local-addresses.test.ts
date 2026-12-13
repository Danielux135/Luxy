import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { offerLocalAddresses } from './local-addresses.js';

it.each([
  ['', 'WebRtcHideLocalIpsWithMdns'],
  ['Otra', 'Otra,WebRtcHideLocalIpsWithMdns'],
])('ofrece la dirección local sin perder lo ya desactivado (%j)', (previous, expected) => {
  const appendSwitch = vi.fn();
  offerLocalAddresses({ getSwitchValue: () => previous, appendSwitch });
  expect(appendSwitch.mock.calls).toEqual([['disable-features', expected]]);
});

it('no repite el ajuste', () => {
  const appendSwitch = vi.fn();
  offerLocalAddresses({ getSwitchValue: () => 'WebRtcHideLocalIpsWithMdns', appendSwitch });
  expect(appendSwitch).not.toHaveBeenCalled();
});

it('el arranque lo aplica antes de que Electron esté listo', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const applied = source.indexOf('offerLocalAddresses(app.commandLine)');
  expect(applied).toBeGreaterThan(-1);
  expect(applied).toBeLessThan(source.indexOf('await app.whenReady()'));
});
