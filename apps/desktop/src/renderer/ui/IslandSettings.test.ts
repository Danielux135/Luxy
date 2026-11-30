import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { IslandSettings, IslandStudioBridge } from '../../shared/island.js';
import { IslandSettingsForm } from './IslandSettings.js';

type Control = {
  type?: string; value?: string; checked?: boolean; disabled?: boolean; children?: ReactNode;
  onChange?: (event: {currentTarget: {value: string; checked: boolean}}) => void;
  onClick?: () => void;
};

function controls(view: ReactNode): ReactElement<Control>[] {
  return Children.toArray(view).flatMap(node =>
    isValidElement<Control>(node) ? [node, ...controls(node.props.children)] : []);
}

const initial: IslandSettings = { enabled: true, visibility: 'shortcut', positioned: false, corner: null,
  shortcutAvailable: true, shortcutLabel: 'Ctrl + Shift + Espacio', pausedBy: null };

function form(settings = initial) {
  const configureIsland = vi.fn<IslandStudioBridge['configureIsland']>().mockResolvedValue(settings);
  const openIsland = vi.fn<IslandStudioBridge['openIsland']>().mockResolvedValue(settings);
  const setIslandEnabled = vi.fn<IslandStudioBridge['setIslandEnabled']>().mockResolvedValue(settings);
  const view = IslandSettingsForm({ settings, busy: false, group: 'isla', bridge: { configureIsland, openIsland, setIslandEnabled },
    update: async action => { await action(); } });
  const find = (predicate: (el: ReactElement<Control>) => boolean) => {
    const control = controls(view).find(predicate);
    if (!control) throw Error('Falta un control de la isla.');
    return control.props;
  };
  return { html: renderToStaticMarkup(view), find, configureIsland, openIsland, setIslandEnabled };
}

describe('ajustes de la isla', () => {
  it('permite cambiar la visibilidad conservando la activación del atajo', () => {
    const { html, find, configureIsland, setIslandEnabled } = form();
    expect(html).toContain('Solo al abrirla');
    expect(html).toContain(initial.shortcutLabel);
    expect(find(el => el.props.value === 'shortcut').checked).toBe(true);
    find(el => el.props.value === 'always').onChange?.({currentTarget:{value:'always',checked:true}});
    expect(configureIsland).toHaveBeenCalledWith({visibility:'always'});
    expect(setIslandEnabled).not.toHaveBeenCalled();
  });

  it('ofrece cuatro esquinas a teclado, distingue la posición arrastrada y permite restablecerla', () => {
    const settings = form({...initial, positioned:true});
    expect(settings.html).toContain('Personalizada');
    const select = settings.find(el => el.type === 'select');
    for (const corner of ['top-left','top-right','bottom-left','bottom-right']) {
      select.onChange?.({currentTarget:{value:corner,checked:false}});
      expect(settings.configureIsland).toHaveBeenLastCalledWith({corner});
    }
    select.onChange?.({currentTarget:{value:'inexistente',checked:false}});
    expect(settings.configureIsland).toHaveBeenCalledTimes(4);
    settings.find(el => el.type === 'button' && renderToStaticMarkup(el).includes('Restablecer posición')).onClick?.();
    expect(settings.configureIsland).toHaveBeenLastCalledWith({resetPosition:true});
    expect(form().html).not.toContain('Restablecer posición');
  });

  it('explica la pausa de Privado y deshabilita el acceso a la barra', () => {
    const { html, find } = form({...initial, pausedBy:'vault', shortcutAvailable:false});
    expect(html).toContain('Bloquea la bóveda');
    expect(find(el => el.type === 'button' && el.props.children === 'Abrir la barra').disabled).toBe(true);
  });
});
