import { EventEmitter } from 'node:events';
import type { MenuItem, MenuItemConstructorOptions } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionIndicator } from './session-indicator.js';

const windows = vi.hoisted(() => ({
  current: null as
    | (EventEmitter & {
        webContents: EventEmitter;
        visible: boolean;
        url: string;
        destroy(): void;
      })
    | null,
}));
vi.mock('electron', () => ({
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }),
  },
  BrowserWindow: class extends EventEmitter {
    visible = false;
    url = '';
    webContents = Object.assign(new EventEmitter(), {
      executeJavaScript: vi.fn().mockResolvedValue(undefined),
      setWindowOpenHandler: vi.fn(),
    });
    constructor() {
      super();
      windows.current = this;
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setFocusable() {}
    isDestroyed() {
      return false;
    }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    async loadURL(url: string) { this.url = url; }
    destroy() {
      this.emit('closed');
    }
  },
}));
const state = { controlling: true, deviceName: 'portátil', since: 1000 };

function action(items: MenuItemConstructorOptions[], label: string) {
  const click = items.find(item => item.label === label)?.click;
  if (!click) throw new Error('No se encontró la acción ' + label);
  return () => click({} as MenuItem, undefined, {});
}

describe('aviso y corte local de la sesión remota', () => {
  beforeEach(() => {
    windows.current = null;
  });
  it('el botón Cortar funciona cuando cambia el fragmento de la ventana', () => {
    const cut = vi.fn();
    new SessionIndicator(cut).show(state);
    const window = windows.current!;
    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#cortar`, true);
    expect(cut).toHaveBeenCalledOnce();
  });
  it('minimiza por completo y permite restaurar o cortar desde la bandeja', () => {
    const cut = vi.fn();
    const active = vi.fn();
    const indicator = new SessionIndicator(cut, active);
    indicator.show(state);
    const window = windows.current!;
    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#minimizar`, true);
    expect(window.visible).toBe(false);
    indicator.update({ ...state, controlling: false });
    expect(window.visible).toBe(false);
    expect(active.mock.calls).toEqual([[true]]);
    expect(indicator.menuItems()[0]).toMatchObject({ label: 'Sesión activa · Solo ver' });
    action(indicator.menuItems(), 'Restaurar aviso de sesión')();
    expect(window.visible).toBe(true);
    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#minimizar`, true);
    expect(window.visible).toBe(false);
    expect(cut).not.toHaveBeenCalled();
    action(indicator.menuItems(), 'Cortar sesión')();
    expect(cut).toHaveBeenCalledOnce();
  });
  it('ignora acciones de otras páginas y borra la minimización al terminar la sesión', () => {
    const cut = vi.fn();
    const active = vi.fn();
    const indicator = new SessionIndicator(cut, active);
    indicator.show(state);
    const first = windows.current!;
    first.webContents.emit('did-navigate-in-page', {}, 'https://example.test/#cortar', true);
    first.webContents.emit('did-navigate-in-page', {}, `${first.url}#minimizar`, false);
    expect(first.visible).toBe(true);
    first.webContents.emit('did-navigate-in-page', {}, `${first.url}#minimizar`, true);
    const staleRestore = action(indicator.menuItems(), 'Restaurar aviso de sesión');
    const staleCut = action(indicator.menuItems(), 'Cortar sesión');
    indicator.hide();
    expect(indicator.menuItems()).toEqual([]);
    expect(active.mock.calls).toEqual([[true], [false]]);
    staleRestore();
    staleCut();

    indicator.show(state);
    expect(windows.current!.visible).toBe(true);
    staleCut();
    first.webContents.emit('did-navigate-in-page', {}, `${first.url}#cortar`, true);
    expect(cut).not.toHaveBeenCalled();
  });
  it('si el indicador desaparece de forma inesperada se corta la sesión', () => {
    const cut = vi.fn();
    new SessionIndicator(cut).show(state);
    windows.current?.destroy();
    expect(cut).toHaveBeenCalledOnce();
  });
  it('ofrece retirar control sólo mientras está concedido y descarta el menú de una ventana anterior', () => {
    const withdraw = vi.fn(), cut = vi.fn();
    const indicator = new SessionIndicator(cut, undefined, withdraw);
    indicator.show(state);
    const old = action(indicator.menuItems(), 'Retirar ratón y teclado');
    old();
    expect(withdraw).toHaveBeenCalledOnce();
    indicator.update({ ...state, controlling: false });
    expect(indicator.menuItems().map(item => item.label)).not.toContain('Retirar ratón y teclado');
    old();
    indicator.hide();
    indicator.show(state);
    old();
    expect(withdraw).toHaveBeenCalledOnce();
    action(indicator.menuItems(), 'Retirar ratón y teclado')();
    expect(withdraw).toHaveBeenCalledTimes(2);
    expect(cut).not.toHaveBeenCalled();
  });
  it('un cierre normal no vuelve a cortar y un fallo del renderer sí corta', () => {
    const cut = vi.fn();
    const indicator = new SessionIndicator(cut);
    indicator.show(state);
    windows.current?.webContents.emit('render-process-gone');
    expect(cut).toHaveBeenCalledOnce();
    indicator.hide();
    expect(cut).toHaveBeenCalledOnce();
  });
});
