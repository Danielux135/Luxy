import { EventEmitter } from 'node:events';
import type { Rectangle } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionIndicator } from './session-indicator.js';

const windows = vi.hoisted(() => ({
  current: null as
    | (EventEmitter & {
        webContents: EventEmitter;
        bounds: Rectangle;
        url: string;
        destroy(): void;
      })
    | null,
}));
vi.mock('electron', () => ({
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }),
    getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }),
  },
  BrowserWindow: class extends EventEmitter {
    bounds: Rectangle;
    url = '';
    webContents = Object.assign(new EventEmitter(), {
      executeJavaScript: vi.fn().mockResolvedValue(undefined),
      setWindowOpenHandler: vi.fn(),
    });
    constructor({ x, y, width, height }: Rectangle) {
      super();
      this.bounds = { x, y, width, height };
      windows.current = this;
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setFocusable() {}
    isDestroyed() {
      return false;
    }
    showInactive() {}
    getBounds() { return this.bounds; }
    setBounds(bounds: Rectangle) { this.bounds = bounds; }
    async loadURL(url: string) { this.url = url; }
    destroy() {
      this.emit('closed');
    }
  },
}));
const state = { controlling: true, deviceName: 'portátil', since: 1000 };

describe('corte local durante una sesión visible', () => {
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
  it('pliega y despliega desde el mismo borde y permite cortar con el aviso plegado', () => {
    const cut = vi.fn();
    const indicator = new SessionIndicator(cut);
    indicator.show(state);
    const window = windows.current!;
    const initial = window.bounds;
    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#plegar`, true);
    expect(window.bounds.width).toBeLessThan(initial.width);
    expect(window.bounds.height).toBeLessThan(initial.height);
    expect(window.bounds.x + window.bounds.width).toBe(initial.x + initial.width);
    expect(window.bounds.y).toBe(initial.y);

    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#desplegar`, true);
    expect(window.bounds).toEqual(initial);
    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#plegar`, true);
    expect(cut).not.toHaveBeenCalled();
    window.webContents.emit('did-navigate-in-page', {}, `${window.url}#cortar`, true);
    expect(cut).toHaveBeenCalledOnce();
  });
  it('ignora acciones de otras páginas y vuelve al tamaño normal en la siguiente sesión', () => {
    const cut = vi.fn();
    const indicator = new SessionIndicator(cut);
    indicator.show(state);
    const first = windows.current!;
    const initial = first.bounds;
    first.webContents.emit('did-navigate-in-page', {}, 'https://example.test/#cortar', true);
    first.webContents.emit('did-navigate-in-page', {}, `${first.url}#plegar`, false);
    expect(first.bounds).toEqual(initial);
    first.webContents.emit('did-navigate-in-page', {}, `${first.url}#plegar`, true);
    indicator.hide();

    indicator.show(state);
    expect(windows.current!.bounds).toEqual(initial);
    first.webContents.emit('did-navigate-in-page', {}, `${first.url}#cortar`, true);
    expect(cut).not.toHaveBeenCalled();
  });
  it('si el indicador desaparece de forma inesperada se corta la sesión', () => {
    const cut = vi.fn();
    new SessionIndicator(cut).show(state);
    windows.current?.destroy();
    expect(cut).toHaveBeenCalledOnce();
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
