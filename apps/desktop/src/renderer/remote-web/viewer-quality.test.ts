import { afterEach, expect, it, vi } from 'vitest';
import type { QualityPanelState } from './quality-panel.js';
import type { ViewerSession } from './session.js';
import type { VideoSettings } from './video-settings.js';
import { bindViewerQuality } from './viewer-quality.js';

const ui = vi.hoisted(() => ({ setState: vi.fn<(state: QualityPanelState) => void>(), select: (_: VideoSettings) => {} }));
const store = vi.hoisted(() => ({ loadVideoPreferences: vi.fn(), saveVideoPreferences: vi.fn() }));
vi.mock('./quality-panel.js', () => ({ mountQualityPanel: (_: HTMLElement, select: typeof ui.select) => {
  ui.select = select;
  return ui;
} }));
vi.mock('./store.js', () => store);
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });
const pair = { hostId: 'host-a', deviceId: 'local', name: 'Casa', hostKey: 'key' };

it('envía el perfil guardado al abrir el canal, correlaciona las confirmaciones y conserva Personalizado', async () => {
  vi.useFakeTimers();
  const custom: VideoSettings = { preset: 'custom', maxFps: 81, codec: 'vp8' };
  store.loadVideoPreferences.mockResolvedValue({ selected: custom, custom });
  store.saveVideoPreferences.mockResolvedValue(undefined);
  let seq = 0;
  const setVideoQuality = vi.fn(() => ++seq);
  const quality = bindViewerQuality({} as HTMLElement, 'gateway', () => ({ setVideoQuality }) as unknown as ViewerSession);
  await quality.load(pair);
  expect(quality.start()).toBe('vp8');
  expect(setVideoQuality).not.toHaveBeenCalled();
  quality.ready();
  expect(setVideoQuality).toHaveBeenCalledWith(expect.objectContaining({ preset: 'custom', maxFps: 81, maxBitrateKbps: 5000 }));
  ui.select({ preset: 'saver' });
  expect(setVideoQuality).toHaveBeenLastCalledWith({ preset: 'saver' });
  const count = ui.setState.mock.calls.length;
  quality.acknowledge({ type: 'quality.state', status: 'applied', requestSeq: 1 });
  expect(ui.setState).toHaveBeenCalledTimes(count);
  await vi.advanceTimersByTimeAsync(5001);
  expect(setVideoQuality).toHaveBeenCalledTimes(3);
  const status = () => ui.setState.mock.lastCall?.[0].status;
  expect(status()).toContain('aún no ha confirmado');
  quality.acknowledge({ type: 'quality.state', status: 'applied', requestSeq: 3, effective: {
    preset: 'saver', maxFps: 12, maxBitrateKbps: 1500, adaptiveBitrate: false,
  } });
  expect(status()).toContain('12 FPS y 1,5 Mbps');
  expect(status()).toContain('volver a conectar');
  expect(store.saveVideoPreferences).toHaveBeenCalledWith('gateway', 'host-a', { selected: { preset: 'saver' }, custom });
  ui.select({ preset: 'high' });
  quality.acknowledge({ type: 'quality.state', status: 'rejected', requestSeq: 4 });
  quality.acknowledge({ type: 'quality.state', status: 'applied', effective: { preset: 'saver', adaptiveBitrate: false } });
  expect(ui.setState.mock.lastCall?.[0].retry).toBe(true);
  expect(status()).toContain('rechazó');
  quality.end();
  expect(quality.start()).toBe('auto');
  quality.end();
});
