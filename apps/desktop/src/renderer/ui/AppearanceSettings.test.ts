import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as preferences from '../appearance.js';
import { AppearanceSettings } from './AppearanceSettings.js';

type Control = {
  children?: ReactNode;
  type?: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  'aria-pressed'?: boolean;
  onClick?: () => void;
  onChange?: (event: { currentTarget: { value: string } }) => void;
};

function elements(tree: ReactNode): ReactElement<Control>[] {
  return Children.toArray(tree).flatMap((child) =>
    isValidElement<Control>(child) ? [child, ...elements(child.props.children)] : [],
  );
}

function choice(
  view: ReactNode,
  matches: (element: ReactElement<Control>) => boolean,
): ReactElement<Control> {
  const result = elements(view).find(matches);
  if (!result) throw new Error('Falta el control de apariencia esperado.');
  return result;
}

afterEach(() => vi.restoreAllMocks());

describe('preferencias de apariencia en Ajustes', () => {
  function openSettings() {
    let appearance = preferences.DEFAULT_APPEARANCE;
    const setAppearance = vi.fn((next: typeof appearance) => {
      appearance = next;
    });
    vi.spyOn(preferences, 'useAppearance').mockImplementation(() => ({
      appearance,
      setAppearance,
    }));
    return { view: AppearanceSettings, setAppearance };
  }

  it('ofrece los tres modos a teclado y conserva el acento al seguir el sistema', () => {
    const { view, setAppearance } = openSettings();
    const html = renderToStaticMarkup(view());
    expect(html.match(/name="luxy-appearance-mode"/g)).toHaveLength(3);
    expect(html).toContain('Oscuro');
    expect(html).toContain('Claro');
    expect(html).toContain('Según el sistema');
    expect(choice(view(), (el) => el.props.value === 'dark').props.checked).toBe(true);
    choice(view(), (el) => el.props.value === 'system').props.onChange?.({
      currentTarget: { value: 'system' },
    });
    expect(setAppearance).toHaveBeenCalledWith({
      ...preferences.DEFAULT_APPEARANCE,
      mode: 'system',
    });
    expect(choice(view(), (el) => el.props.value === 'system').props.checked).toBe(true);
  });

  it('cambia de tema conservando el fondo y la fuente, y admite una fuente distinta del tema', () => {
    const { view, setAppearance } = openSettings();
    const font = () => choice(view(), (el) => el.type === 'select');
    font().props.onChange?.({ currentTarget: { value: 'reading' } });
    const forest = preferences.THEMES.find((item) => item.id === 'forest');
    if (!forest) throw new Error('Falta el tema Bosque.');
    expect(renderToStaticMarkup(view()).match(/name="luxy-appearance-theme"/g)).toHaveLength(4);
    choice(view(), (el) => el.props.value === forest.id).props.onChange?.({ currentTarget: { value: forest.id } });
    expect(setAppearance).toHaveBeenLastCalledWith({ ...preferences.DEFAULT_APPEARANCE, theme: forest.id, font: 'reading', accent: forest.color });
    expect(choice(view(), (el) => el.props.value === forest.id).props.checked).toBe(true);
    expect(font().props.value).toBe('reading');
    choice(view(), (el) => el.props.children === 'Restablecer apariencia').props.onClick?.();
    expect(font().props.value).toBe('theme');
  });

  it('aplica una muestra o un color libre, y restablece ambos ajustes', () => {
    const { view, setAppearance } = openSettings();
    const indigo = preferences.ACCENT_PRESETS[2];
    const preset = () =>
      choice(
        view(),
        (el) => el.type === 'button' && Children.toArray(el.props.children).includes(indigo.label),
      );
    preset().props.onClick?.();
    expect(preset().props['aria-pressed']).toBe(true);
    expect(setAppearance).toHaveBeenLastCalledWith({
      ...preferences.DEFAULT_APPEARANCE,
      accent: indigo.color,
    });
    const picker = choice(view(), (el) => el.props.type === 'color');
    picker.props.onChange?.({ currentTarget: { value: '#0600f0' } });
    expect(choice(view(), (el) => el.props.type === 'color').props.value).toBe('#0600f0');
    expect(elements(view()).filter((el) => el.props['aria-pressed'] === true)).toHaveLength(0);
    choice(view(), (el) => el.props.children === 'Restablecer apariencia').props.onClick?.();
    expect(setAppearance).toHaveBeenLastCalledWith(preferences.DEFAULT_APPEARANCE);
    expect(
      choice(view(), (el) => el.props.children === 'Restablecer apariencia').props.disabled,
    ).toBe(true);
  });
  it('restablece el movimiento aunque sea el único cambio', () => {
    const { view } = openSettings();
    const select = choice(view(), (el) => el.type === 'select' && el.props.value === 'system');
    select.props.onChange?.({ currentTarget: { value: 'reduced' } });
    const reset = choice(view(), (el) => el.props.children === 'Restablecer apariencia');
    expect(reset.props.disabled).toBe(false);
    reset.props.onClick?.();
    expect(choice(view(), (el) => el.props.children === 'Restablecer apariencia').props.disabled).toBe(true);
  });
});
