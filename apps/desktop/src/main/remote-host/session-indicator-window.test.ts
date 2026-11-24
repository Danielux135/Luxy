import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionIndicator } from './session-indicator.js';

const windows = vi.hoisted(() => ({
  current: null as
    | (EventEmitter & {
        webContents: EventEmitter;
        destroy(): void;
      })
    | null,
}));
vi.mock('electron', () => ({
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 800 } }) },
  BrowserWindow: class extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      executeJavaScript: vi.fn().mockResolvedValue(undefined),
      isLoading: () => false,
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
    showInactive() {}
    async loadURL() {}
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
  it('el botón Cortar funciona también cuando el enlace sólo cambia el fragmento', () => {
    const cut = vi.fn();
    new SessionIndicator(cut).show(state);
    windows.current?.webContents.emit(
      'did-navigate-in-page',
      {},
      'data:text/html,test#cortar',
      true,
    );
    expect(cut).toHaveBeenCalledOnce();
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
