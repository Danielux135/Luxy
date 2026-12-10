import type { QualityState } from '@luxy/remote-protocol';
import { mountQualityPanel } from './quality-panel.js';
import { availableVideoCodecs } from './receive-codec.js';
import type { ViewerSession } from './session.js';
import { loadVideoPreferences, saveVideoPreferences, type Pairing } from './store.js';
import { resolveVideoSettings, videoQualityRequest, type VideoCodec, type VideoPreferences, type VideoSettings } from './video-settings.js';

export function bindViewerQuality(root: HTMLElement, gateway: string, session: () => ViewerSession | null) {
  const supportedCodecs = availableVideoCodecs();
  let pair: Pairing | null = null;
  let preferences: VideoPreferences = { selected: { preset: 'auto' } };
  let connectedCodec: VideoCodec | undefined;
  let ready = false;
  let latestSeq: number | undefined;
  let waiting = false;
  let retry = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let status = '';
  let storageMessage = '';
  let writes = Promise.resolve();
  const panel = mountQualityPanel(root, select);

  function render() {
    const changedCodec = connectedCodec !== undefined && connectedCodec !== resolveVideoSettings(preferences.selected).codec;
    panel.setState({
      settings: preferences.selected, supportedCodecs, active: connectedCodec !== undefined, retry: retry || !!storageMessage,
      ...(preferences.custom && { custom: preferences.custom }), target: pair?.hostId ?? '',
      status: [status, storageMessage, changedCodec ? 'La nueva preferencia de códec se usará al volver a conectar.' : ''].filter(Boolean).join(' '),
    });
  }

  function select(settings: VideoSettings) {
    if (!pair) return;
    preferences = { ...preferences, selected: settings };
    if (settings.preset === 'custom') preferences.custom = settings;
    const hostId = pair.hostId;
    const selected = preferences;
    storageMessage = '';
    writes = writes.then(() => saveVideoPreferences(gateway, hostId, selected)).catch(() => {
      if (preferences === selected) {
        storageMessage = 'No se pudo guardar la preferencia en este visor.';
        render();
      }
    });
    if (ready) send();
    else {
      status = 'Se aplicará al conectar con el equipo.';
      render();
    }
  }

  function send(retryOnSilence = true) {
    clearTimeout(timer);
    latestSeq = session()?.setVideoQuality(videoQualityRequest(preferences.selected));
    waiting = latestSeq !== undefined;
    retry = !waiting;
    status = waiting ? 'Esperando confirmación del anfitrión…' : 'No se pudo enviar el ajuste al anfitrión.';
    if (waiting) {
      // El visor puede abrir el canal antes de que el anfitrión termine de activar la sesión.
      timer = retryOnSilence ? setTimeout(() => send(false), 1000) : setTimeout(() => {
        retry = true;
        status = 'El anfitrión aún no ha confirmado los ajustes enviados.';
        render();
      }, 4000);
    }
    render();
  }

  return {
    async load(target: Pairing | null) {
      pair = target;
      storageMessage = '';
      try {
        preferences = target ? await loadVideoPreferences(gateway, target.hostId) : { selected: { preset: 'auto' } };
      } catch {
        preferences = { selected: { preset: 'auto' } };
        storageMessage = 'No se pudo leer la preferencia guardada en este visor.';
      }
      render();
    },
    start(): VideoCodec {
      connectedCodec = resolveVideoSettings(preferences.selected).codec;
      status = '';
      render();
      return connectedCodec;
    },
    ready() {
      ready = true;
      send();
    },
    acknowledge(state: QualityState) {
      if (!ready || (state.requestSeq === undefined ? waiting || retry : state.requestSeq !== latestSeq)) return;
      clearTimeout(timer);
      waiting = false;
      retry = state.status === 'rejected';
      const { effective } = state;
      if (state.status === 'rejected') {
        status = 'El anfitrión rechazó los ajustes de vídeo.';
      } else {
        const values = [];
        if (effective?.maxFps !== undefined) values.push(effective.maxFps + ' FPS');
        if (effective?.maxBitrateKbps !== undefined) values.push((effective.maxBitrateKbps / 1000).toLocaleString('es-ES') + ' Mbps');
        status = 'Aplicado por el anfitrión' + (values.length ? ' · límite actual de ' + values.join(' y ') : '') + '.';
      }
      render();
    },
    end() {
      clearTimeout(timer);
      connectedCodec = undefined;
      latestSeq = undefined;
      ready = false;
      waiting = false;
      retry = false;
      status = '';
      render();
    },
  };
}
