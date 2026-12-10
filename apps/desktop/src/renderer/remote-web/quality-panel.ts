import { resolveVideoSettings, videoPresets, type VideoCodec, type VideoPreset, type VideoSettings } from './video-settings.js';

export interface QualityPanelState {
  settings: VideoSettings;
  supportedCodecs: readonly VideoCodec[];
  active: boolean;
  custom?: VideoSettings;
  target?: string;
  status?: string;
  busy?: boolean;
  retry?: boolean;
}

const codecLabels: Record<VideoCodec, string> = {
  auto: 'Automático',
  h264: 'H.264',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
};
const codecOrder = Object.keys(codecLabels) as VideoCodec[];
const mbps = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });

export function mountQualityPanel(root: HTMLElement, onChange: (settings: VideoSettings) => void) {
  function element<T extends HTMLElement>(id: string): T {
    const control = root.querySelector<T>('#' + id);
    if (!control) throw Error('Falta un control de calidad del vídeo.');
    return control;
  }

  const form = element<HTMLFormElement>('quality-form');
  const controls = element<HTMLFieldSetElement>('quality-controls');
  const profile = element<HTMLSelectElement>('quality-profile');
  const fps = element<HTMLInputElement>('quality-fps');
  const bandwidth = element<HTMLInputElement>('quality-mbps');
  const height = element<HTMLSelectElement>('quality-height');
  const codec = element<HTMLSelectElement>('quality-codec');
  const content = element<HTMLSelectElement>('quality-content');
  const priority = element<HTMLSelectElement>('quality-priority');
  const adaptive = element<HTMLInputElement>('quality-adaptive');
  const apply = element<HTMLButtonElement>('quality-apply');
  const summary = element('quality-summary');
  const status = element('quality-status');
  const codecHelp = element('quality-codec-help');

  profile.replaceChildren(...videoPresets.map(({ id, label }) => new Option(label, id)));
  let state: QualityPanelState | undefined;
  let applied: ReturnType<typeof resolveVideoSettings> | undefined;
  let savedKey = '';
  let codecChoices: VideoCodec[] = [];

  function show(settings: ReturnType<typeof resolveVideoSettings>) {
    profile.value = settings.preset;
    fps.value = String(settings.maxFps);
    bandwidth.value = String(settings.maxBitrateKbps / 1000);
    height.value = settings.maxHeight === undefined ? '' : String(settings.maxHeight);
    content.value = settings.contentHint;
    priority.value = settings.degradationPreference;
    adaptive.checked = settings.adaptiveBitrate;
    codec.value = settings.codec;
    if (!codec.value) codec.value = 'auto';
  }

  function formSettings(): VideoSettings {
    const preset = profile.value as VideoPreset;
    if (preset !== 'custom') return { preset };
    return {
      preset,
      maxFps: fps.valueAsNumber,
      maxBitrateKbps: Math.round(bandwidth.valueAsNumber * 1000),
      ...(height.value ? { maxHeight: Number(height.value) } : {}),
      codec: codec.value as VideoCodec,
      contentHint: content.value as NonNullable<VideoSettings['contentHint']>,
      degradationPreference: priority.value as NonNullable<VideoSettings['degradationPreference']>,
      adaptiveBitrate: adaptive.checked,
    };
  }

  function dirty() {
    if (!applied) return false;
    if (!fps.validity.valid || !bandwidth.validity.valid) return true;
    const draft = formSettings();
    if (draft.preset !== 'custom') return draft.preset !== applied.preset;
    // Un códec guardado puede faltar en este navegador. Mostrar el respaldo
    // automático por sí solo no cuenta como edición.
    const baseline = codecChoices.includes(applied.codec) ? applied : { ...applied, codec: 'auto' };
    return JSON.stringify(resolveVideoSettings(draft)) !== JSON.stringify(baseline);
  }

  function refresh() {
    if (!state || !applied) return;
    const { active, busy } = state;
    const changed = dirty();
    controls.disabled = !!busy;
    apply.disabled = !!busy || (!changed && !state.retry);
    apply.textContent = busy ? (active ? 'Aplicando…' : 'Guardando…') : active ? 'Aplicar cambios' : 'Guardar ajustes';
    const message = [state.status, !busy && changed ? 'Cambios pendientes.' : undefined].filter(Boolean).join(' ');
    if (status.textContent !== message) status.textContent = message;
    codecHelp.textContent = !codecChoices.includes(applied.codec) && codec.value === 'auto'
      ? 'El códec guardado no está disponible en este visor. Se usará Automático.'
      : active ? 'Se negociará en la próxima conexión.' : 'El códec se negocia al conectar.';
  }

  profile.onchange = () => {
    if (profile.value === 'custom') {
      if (state?.custom) show(resolveVideoSettings({ ...state.custom, preset: 'custom' }));
    } else {
      show(resolveVideoSettings({ preset: profile.value as VideoPreset }));
    }
    refresh();
  };
  function markCustom(event: Event) {
    if (event.target === profile) return;
    profile.value = 'custom';
    refresh();
  }
  form.oninput = markCustom;
  form.onchange = markCustom;
  form.onsubmit = (event) => {
    event.preventDefault();
    if (state && !state.busy && !apply.disabled && form.reportValidity()) onChange(formSettings());
  };

  return {
    setState(next: QualityPanelState) {
      const settings = resolveVideoSettings(next.settings);
      const key = JSON.stringify(settings);
      const supported = codecOrder.filter(id => id === 'auto' || next.supportedCodecs.includes(id));
      const changed = !state || state.target !== next.target || key !== savedKey;
      const codecsChanged = supported.join(',') !== codecChoices.join(',');
      const hadEdits = dirty();
      state = next;
      applied = settings;
      savedKey = key;
      if (codecsChanged) {
        const selected = codec.value as VideoCodec;
        codec.replaceChildren(...supported.map(id => new Option(codecLabels[id], id)));
        codecChoices = supported;
        codec.value = supported.includes(selected) ? selected : 'auto';
      }
      if (changed || (codecsChanged && !hadEdits)) show(settings);
      const label = videoPresets.find(preset => preset.id === settings.preset)?.label;
      const resolution = settings.maxHeight === undefined ? 'nativa' : settings.maxHeight + 'p';
      summary.textContent = `${label} · ${settings.maxFps} fps · ${mbps.format(settings.maxBitrateKbps / 1000)} Mbps · ${resolution}`;
      root.hidden = false;
      refresh();
    },
  };
}
