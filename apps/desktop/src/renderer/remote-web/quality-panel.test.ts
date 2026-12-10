import { afterEach, expect, it, vi } from 'vitest';
import { mountQualityPanel, type QualityPanelState } from './quality-panel.js';
import type { VideoPreset } from './video-settings.js';

class FixtureOption {
  constructor(readonly label: string, readonly value: string) {}
}

class Control {
  hidden = true;
  checked = false;
  disabled = false;
  textContent = '';
  validity = { valid: true };
  options?: FixtureOption[];
  oninput?: (event: Event) => void;
  onchange?: () => void;
  onsubmit?: (event: Pick<Event, 'preventDefault'>) => void;
  private selected = '';

  get value() { return this.selected; }
  set value(value: string) {
    this.selected = !this.options || this.options.some(option => option.value === value) ? value : '';
  }
  get valueAsNumber() { return this.value ? Number(this.value) : NaN; }
  replaceChildren(...options: FixtureOption[]) {
    this.options = options;
    this.value = options[0]?.value ?? '';
  }
  reportValidity() { return this.validity.valid; }
}

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  vi.stubGlobal('Option', FixtureOption);
  const fields = new Map<string, Control>();
  const field = (name: string) => {
    const key = '#quality-' + name;
    if (!fields.has(key)) fields.set(key, new Control());
    return fields.get(key)!;
  };
  const root = Object.assign(new Control(), { querySelector: (key: string) => field(key.slice('#quality-'.length)) });
  const apply = vi.fn();
  const panel = mountQualityPanel(root as unknown as HTMLElement, apply);
  const state: QualityPanelState = { active: false, settings: { preset: 'auto' }, supportedCodecs: ['auto', 'vp8'] };
  const update = (patch: Partial<QualityPanelState> = {}) => panel.setState({ ...state, ...patch });
  const choose = (preset: VideoPreset) => {
    field('profile').value = preset;
    field('profile').onchange?.();
  };
  const edit = (name: string, value: string) => {
    field(name).value = value;
    field('form').oninput?.({ target: field(name) } as unknown as Event);
  };
  const submit = () => field('form').onsubmit?.({ preventDefault: vi.fn() });
  return { apply, choose, edit, field, root, submit, update };
}

it('muestra los valores exactos del perfil y emite su selección al guardar', () => {
  const ui = fixture();
  ui.update();
  expect(ui.root.hidden).toBe(false);
  expect(ui.field('summary').textContent).toBe('Por defecto · 96 fps · 5 Mbps · nativa');
  expect(ui.field('apply').disabled).toBe(true);
  expect(ui.field('codec').options?.map(option => option.value)).toEqual(['auto', 'vp8']);
  const expected = [
    ['saver', '12', '1.5'],
    ['balanced', '24', '4'],
    ['high', '90', '24'],
  ] as const;
  for (const [preset, fps, bandwidth] of expected) {
    ui.choose(preset);
    expect(ui.field('fps').value).toBe(fps);
    expect(ui.field('mbps').value).toBe(bandwidth);
    expect(ui.field('height').value).toBe('');
  }
  expect(ui.apply).not.toHaveBeenCalled();
  ui.submit();
  expect(ui.apply).toHaveBeenCalledOnce();
  expect(ui.apply).toHaveBeenCalledWith({ preset: 'high' });
});

it('personaliza el perfil elegido y mantiene el borrador al cambiar el estado de sesión', () => {
  const ui = fixture();
  ui.update();
  ui.choose('balanced');
  ui.edit('fps', '36');
  ui.edit('mbps', '1.25');
  ui.edit('height', '720');
  ui.edit('codec', 'vp8');
  ui.edit('content', 'text');
  ui.edit('priority', 'maintain-resolution');
  ui.update({ active: true, busy: true, status: 'Guardando…' });
  expect(ui.field('controls').disabled).toBe(true);
  ui.submit();
  expect(ui.apply).not.toHaveBeenCalled();
  ui.update({ active: true, status: 'Conectado.' });
  expect(ui.field('profile').value).toBe('custom');
  expect(ui.field('apply').textContent).toBe('Aplicar cambios');
  expect(ui.field('status').textContent).toContain('Cambios pendientes.');
  expect(ui.field('codec-help').textContent).toContain('próxima conexión');
  ui.submit();
  expect(ui.apply).toHaveBeenCalledOnce();
  expect(ui.apply).toHaveBeenCalledWith({
    preset: 'custom',
    maxFps: 36,
    maxBitrateKbps: 1250,
    maxHeight: 720,
    codec: 'vp8',
    contentHint: 'text',
    degradationPreference: 'maintain-resolution',
    adaptiveBitrate: false,
  });
});

it('recupera la personalización guardada y descarta el borrador al cambiar de equipo', () => {
  const ui = fixture();
  ui.update({ target: 'host-a', custom: { preset: 'custom', maxFps: 72, maxHeight: 900 } });
  ui.choose('custom');
  expect(ui.field('fps').value).toBe('72');
  expect(ui.field('height').value).toBe('900');
  ui.edit('fps', '18');
  ui.update({ target: 'host-b' });
  expect(ui.field('profile').value).toBe('auto');
  expect(ui.field('fps').value).toBe('96');
  expect(ui.field('apply').disabled).toBe(true);
});

it('muestra el respaldo automático si falta el códec guardado y lo recupera si aparece', () => {
  const ui = fixture();
  const settings = { preset: 'custom', codec: 'h264' } as const;
  ui.update({ settings });
  expect(ui.field('codec').value).toBe('auto');
  expect(ui.field('codec-help').textContent).toContain('no está disponible');
  expect(ui.field('apply').disabled).toBe(true);
  ui.update({ settings, supportedCodecs: ['auto', 'h264', 'vp8'] });
  expect(ui.field('codec').value).toBe('h264');
  expect(ui.field('apply').disabled).toBe(true);
});
