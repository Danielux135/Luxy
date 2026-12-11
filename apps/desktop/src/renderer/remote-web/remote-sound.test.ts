import { describe, expect, it, vi } from 'vitest';
import { bindRemoteSound } from './remote-sound.js';

function fixture() {
  const video = { muted: true, srcObject: null, play: vi.fn(async () => {}) };
  const stream = { addTrack: vi.fn(), removeTrack: vi.fn() };
  const track = Object.assign(new EventTarget(), { readyState: 'live', muted: false });
  const sound = bindRemoteSound(video as unknown as HTMLVideoElement, vi.fn());
  return { video, stream, track, sound,
    addAudio: () => sound.setAudio(track as unknown as MediaStreamTrack),
    addVideo: () => sound.setVideo(stream as unknown as MediaStream) };
}

describe('reproducción del sonido remoto', () => {
  it.each([true, false])('conserva una sola imagen sincronizada cuando el audio llega primero=%s', audioFirst => {
    const f = fixture();
    f.sound.begin('viewer-only');
    f.sound.authorize(true);
    if (audioFirst) { f.addAudio(); f.addVideo(); }
    else { f.addVideo(); f.addAudio(); }
    expect(f.video.muted).toBe(true);
    f.sound.setStatus('active');
    expect(f.video.srcObject).toBe(f.stream);
    expect(f.stream.addTrack).toHaveBeenCalledOnce();
    expect(f.stream.addTrack).toHaveBeenCalledWith(f.track);
    expect(f.video.muted).toBe(false);
    expect(f.sound.state.audioStatus).toMatch(/sólo en este equipo/);
    f.sound.toggle();
    expect(f.video.muted).toBe(true);
    f.sound.toggle();
    expect(f.video.muted).toBe(false);
    f.sound.end();
    expect(f.stream.removeTrack).toHaveBeenCalledWith(f.track);
    expect(f.video.srcObject).toBeNull();
    expect(f.video.muted).toBe(true);
  });
  it('mantiene el vídeo si falta el dispositivo o si termina la pista', () => {
    const f = fixture();
    f.sound.begin('both');
    f.sound.authorize(true);
    f.addVideo(); f.addAudio(); f.sound.setStatus('unavailable');
    expect(f.sound.state.audioAvailable).toBe(false);
    expect(f.video.srcObject).toBe(f.stream);
    f.sound.setStatus('active');
    f.track.dispatchEvent(new Event('ended'));
    expect(f.video.muted).toBe(true);
    expect(f.video.srcObject).toBe(f.stream);
  });
  it('permite activar el sonido con un gesto si Chromium bloquea la reproducción automática', async () => {
    const f = fixture();
    f.sound.begin('both'); f.sound.authorize(true); f.addVideo(); f.addAudio();
    f.video.play.mockRejectedValueOnce(Error('NotAllowedError'));
    f.sound.setStatus('active');
    await vi.waitFor(() => expect(f.sound.state.audioStatus).toContain('Pulsa'));
    f.sound.toggle();
    expect(f.video.muted).toBe(false);
  });
});
