import type { AudioStatus } from '@luxy/remote-protocol';
import type { ViewerAudioMode } from './session.js';

/** Mantiene las dos pistas en el mismo elemento para que el visor pueda sincronizarlas. */
export function bindRemoteSound(video: HTMLVideoElement, changed: () => void) {
  let stream: MediaStream | undefined;
  let audio: MediaStreamTrack | undefined;
  let mode: ViewerAudioMode = 'off';
  let source: AudioStatus | undefined;
  let granted: boolean | undefined;
  let muted = false;
  let needsGesture = false;
  let attempt = 0;

  function detachAudio() {
    if (!audio) return;
    audio.removeEventListener('ended', ended);
    audio.removeEventListener('mute', changed);
    audio.removeEventListener('unmute', changed);
    stream?.removeTrack(audio);
    audio = undefined;
  }

  function ended() {
    detachAudio();
    source = 'unavailable';
    ++attempt;
    video.muted = true;
    changed();
  }

  function play() {
    const token = ++attempt;
    video.muted = !audio || source !== 'active' || muted || needsGesture;
    if (!stream || video.muted) return;
    void video.play().catch(() => {
      if (token !== attempt) return;
      needsGesture = true;
      video.muted = true;
      void video.play().catch(() => {});
      changed();
    });
  }

  return {
    begin(nextMode: ViewerAudioMode) {
      mode = nextMode;
      source = undefined;
      granted = undefined;
      muted = false;
      needsGesture = false;
      video.muted = true;
      changed();
    },
    authorize(allow: boolean) {
      granted = allow;
      changed();
    },
    setStatus(status: AudioStatus) {
      source = status;
      play();
      changed();
    },
    setVideo(next: MediaStream) {
      if (stream && audio) stream.removeTrack(audio);
      stream = next;
      if (audio) stream.addTrack(audio);
      video.srcObject = stream;
      play();
      changed();
    },
    setAudio(track: MediaStreamTrack) {
      if (mode === 'off' || !granted || track.readyState === 'ended' || audio === track) return;
      detachAudio();
      audio = track;
      track.addEventListener('ended', ended);
      track.addEventListener('mute', changed);
      track.addEventListener('unmute', changed);
      stream?.addTrack(track);
      play();
      changed();
    },
    toggle() {
      if (!audio || source !== 'active') return;
      muted = needsGesture ? false : !muted;
      needsGesture = false;
      play();
      changed();
    },
    get state() {
      let audioStatus: string | undefined;
      if (mode === 'off') audioStatus = 'Sonido no solicitado';
      else if (granted === false) audioStatus = 'Sonido sin autorizar';
      else if (source === 'unavailable') audioStatus = 'El equipo remoto no ha podido compartir sonido';
      else if (!audio || !source) audioStatus = 'Esperando sonido';
      else if (needsGesture) audioStatus = 'Pulsa para activar el sonido';
      else if (audio.muted && !muted) audioStatus = 'Esperando señal de audio';
      else if (!muted) audioStatus = mode === 'viewer-only' ? 'Sonido sólo en este equipo' : 'Sonido en ambos equipos';
      return { muted: muted || needsGesture, audioAvailable: !!audio && source === 'active', audioStatus };
    },
    end() {
      ++attempt;
      detachAudio();
      stream = undefined;
      mode = 'off';
      source = undefined;
      granted = undefined;
      needsGesture = false;
      muted = false;
      video.muted = true;
      video.srcObject = null;
      changed();
    },
  };
}
