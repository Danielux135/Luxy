import { describe, expect, it, vi } from 'vitest';
import type { QualityState } from '@luxy/remote-protocol';
import { LiveVideoQuality } from './live-quality.js';

function fixture() {
  let value = { encodings: [{}] } as RTCRtpSendParameters;
  let height = 1080;
  let active = true;
  const track = { contentHint: '' };
  const set = vi.fn(async (next: RTCRtpSendParameters) => { value = structuredClone(next); });
  const sender = { getParameters: () => structuredClone(value), setParameters: set };
  const notice = vi.fn<(state: QualityState) => void>();
  const settings = new LiveVideoQuality(sender as unknown as RTCRtpSender, track as MediaStreamTrack,
    () => height, () => active, notice);
  return { settings, track, set, notice, last: () => notice.mock.lastCall?.[0],
    resize: (next: number) => { height = next; return settings.resize(); },
    stop: () => { active = false; } };
}
const custom = { preset: 'custom', maxFps: 144, maxBitrateKbps: 8000, maxHeight: 720,
  contentHint: 'text', degradationPreference: 'maintain-framerate', adaptiveBitrate: true } as const;

describe('ajustes del emisor durante una sesión', () => {
  it('confirma los parámetros leídos, conserva el perfil al cambiar monitor y vuelve a automático', async () => {
    const f = fixture();
    await f.settings.select(custom, 7);
    expect(f.last()).toEqual({ type:'quality.state', status:'applied', requestSeq:7,
      effective:{ ...custom, scaleResolutionDownBy:1.5 } });
    await f.resize(1440);
    expect(f.last()?.effective).toMatchObject({ scaleResolutionDownBy:2, maxFps:144 });
    await f.settings.select({ ...custom, preset:'auto' }, 8);
    expect(f.last()?.effective).toEqual({ preset:'auto', maxFps:96, maxBitrateKbps:5000, scaleResolutionDownBy:1,
      adaptiveBitrate:true, contentHint:'motion', degradationPreference:'maintain-resolution' });
    expect(f.track.contentHint).toBe('motion');
  });

  it('preserva el techo y la pista al fallar, y permite otra selección con el mismo emisor', async () => {
    const f = fixture();
    await f.settings.select({ preset:'auto' }, 1);
    f.set.mockRejectedValueOnce(Error('fixture'));
    await f.settings.select(custom, 2);
    expect(f.last()).toMatchObject({ status:'rejected', requestSeq:2, effective:{ preset:'auto', maxFps:96 } });
    expect(f.track.contentHint).toBe('motion');
    await f.settings.select({ preset:'saver' }, 3);
    expect(f.last()).toMatchObject({ status:'applied', requestSeq:3, effective:{ maxFps:12, adaptiveBitrate:false } });
  });

  it('serializa las selecciones, descarta el estado de otra sesión y no confirma una escritura tras el cierre', async () => {
    const f = fixture();
    let release!: () => void;
    f.set.mockImplementationOnce(() => new Promise<void>(done => { release = done; }));
    const first = f.settings.select(custom, 1);
    const second = f.settings.select({ preset:'balanced' }, 2);
    await Promise.resolve();
    expect(f.set).toHaveBeenCalledTimes(1);
    f.stop(); release();
    await Promise.all([first, second]);
    expect(f.set).toHaveBeenCalledTimes(1);
    expect(f.notice).not.toHaveBeenCalled();
  });

  it.each([
    [100, 100],
    [200, 100],
    [900, 225],
    [8000, 1250],
  ])('adapta un presupuesto personalizado de %i kbps hasta %i kbps', async (budget, floor) => {
    const f = fixture();
    await f.settings.select({ ...custom, maxBitrateKbps: budget });
    await f.settings.observe({ streamId: 'video', timestamp: 0, rttMs: 20, packetsLost: 0 });
    await f.settings.observe({ streamId: 'video', timestamp: 2000, rttMs: 20, packetsLost: 0 });
    for (let index = 1; index <= 45; index++) {
      await f.settings.observe({ streamId: 'video', timestamp: 2000 + index * 3000, rttMs: 400, packetsLost: index });
    }
    expect(f.last()?.effective).toMatchObject({ maxBitrateKbps: floor, adaptiveBitrate: true });
  });

  it('el techo adaptativo personalizado se reinicia al cambiar de presupuesto y se desactiva a petición', async () => {
    const f = fixture();
    await f.settings.select(custom, 1);
    const congestion = async (offset:number, losses:number) => {
      for (const [ms,rtt,lost] of [[0,20,0],[2000,22,0],[4000,400,4],[7000,400,8],[10000,400,12]] as const) {
        await f.settings.observe({ streamId:'x', timestamp:offset+ms, rttMs:rtt, packetsLost:losses+lost });
      }
    };
    await congestion(0,0);
    expect(f.last()?.effective?.maxBitrateKbps).toBe(6000);
    await f.settings.select({ ...custom, maxBitrateKbps:2500 }, 2);
    expect(f.last()?.effective?.maxBitrateKbps).toBe(2500);
    await f.settings.select({ ...custom, adaptiveBitrate:false }, 3);
    await congestion(12000,12);
    expect(f.last()?.effective).toMatchObject({ maxBitrateKbps:8000, adaptiveBitrate:false });
    await f.settings.select({ preset:'auto' });
    expect(f.last()?.effective?.maxBitrateKbps).toBe(5000);
  });
});
