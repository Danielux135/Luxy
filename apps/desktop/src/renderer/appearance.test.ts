import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE, initializeAppearance, readableAccent } from './appearance.js';

afterEach(() => vi.unstubAllGlobals());

function simulatedWindow(stored: string | null, initialDark: boolean) {
  let dark = initialDark;
  let change: (() => void) | undefined;
  const root = { dataset: { theme: '', palette: '', font: '', motion: '' }, style: { setProperty: vi.fn() } };
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('window', {
    localStorage: { getItem: () => stored },
    matchMedia: () => ({
      matches: dark,
      addEventListener: (_: string, callback: () => void) => { change = callback; },
    }),
  });
  initializeAppearance();
  return {
    root,
    changeSystem(value: boolean) { dark = value; change?.(); },
  };
}

describe('preferencias de apariencia', () => {
  it.each([null, '{', '{"mode":"unknown","accent":"black"}'])(
    'abre en oscuro si el perfil carece de una preferencia válida (%s)', (stored) => {
      const { root, changeSystem } = simulatedWindow(stored, false);
      changeSystem(false);
      expect(root.dataset.theme).toBe('dark');
      expect(root.style.setProperty).toHaveBeenCalledWith('--accent-fill', DEFAULT_APPEARANCE.accent);
    },
  );

  it('mantiene el color personalizado tras volver a abrir y elige tinta legible para el botón', () => {
    const { root, changeSystem } = simulatedWindow('{"mode":"light","accent":"#001a44"}', true);
    changeSystem(true);
    expect(root.dataset.theme).toBe('light');
    expect(root.style.setProperty).toHaveBeenCalledWith('--accent-fill', '#001a44');
    expect(root.style.setProperty).toHaveBeenCalledWith('--on-accent', '#ffffff');
  });

  it('sigue los cambios de Windows solo en modo sistema y conserva el acento elegido', () => {
    const { root, changeSystem } = simulatedWindow('{"mode":"system","accent":"#ffee00"}', false);
    expect(root.dataset.theme).toBe('light');
    changeSystem(true);
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.setProperty).toHaveBeenCalledWith('--on-accent', '#000000');
    changeSystem(false);
    expect(root.dataset.theme).toBe('light');
  });

  it('conserva el fondo y aplica la tipografía propia de la paleta si el usuario la elige', () => {
    const { root } = simulatedWindow('{"mode":"dark","accent":"#96b4d2","theme":"amethyst","font":"theme"}', true);
    expect(root.dataset).toEqual({ theme: 'dark', palette: 'amethyst', font: 'reading', motion:'system' });
  });

  it('permite cambiar la letra sin perder la selección de colores y el modo', () => {
    const { root } = simulatedWindow('{"mode":"light","accent":"#bc6064","theme":"forest","font":"technical"}', true);
    expect(root.dataset).toEqual({ theme: 'light', palette: 'forest', font: 'technical', motion:'system' });
    expect(root.style.setProperty).toHaveBeenCalledWith('--accent-fill', '#bc6064');
  });
  it('recupera la preferencia local de movimiento reducido', () => {
    const { root } = simulatedWindow('{"mode":"dark","accent":"#a4cfff","motion":"reduced"}', true);
    expect(root.dataset.motion).toBe('reduced');
  });
  it('aplica el tamaño de lectura guardado y admite preferencias anteriores', () => {
    const old = simulatedWindow('{"mode":"dark","accent":"#9988aa"}',true);
    expect(old.root.style.setProperty).toHaveBeenCalledWith('--reading-size','16px');
    const custom = simulatedWindow('{"mode":"dark","accent":"#9988aa","readingSize":22}',true);
    expect(custom.root.style.setProperty).toHaveBeenCalledWith('--reading-size','22px');
  });

  it('conserva un acento legible y aclara u oscurece los extremos al usarlos como texto', () => {
    expect(readableAccent('#ffffff', 'dark')).toBe('#ffffff');
    expect(readableAccent('#000000', 'light')).toBe('#000000');
    expect(readableAccent('#000000', 'dark')).not.toBe('#000000');
    expect(readableAccent('#ffffff', 'light')).not.toBe('#ffffff');
  });
});
