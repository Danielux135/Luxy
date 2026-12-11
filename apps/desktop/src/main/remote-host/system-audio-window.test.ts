import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const state = vi.hoisted(() => ({
  frame: { postMessage: vi.fn() }, contents: { mainFrame: {}, setWindowOpenHandler: vi.fn(), on: vi.fn(), getURL: vi.fn() },
  grant: vi.fn(), pick: vi.fn(), check: vi.fn(), load: vi.fn(), destroyed: false, windows: vi.fn(),
}));
vi.mock('electron', () => ({
  session: { fromPartition: () => ({ setPermissionCheckHandler: state.check, setPermissionRequestHandler: state.grant,
    setDisplayMediaRequestHandler: state.pick }) },
  BrowserWindow: class {
    constructor(options: unknown) { state.windows(options); }
    webContents = state.contents;
    loadFile = state.load;
    isDestroyed() { return state.destroyed; }
    destroy() { state.destroyed = true; }
    once() {}
  },
  MessageChannelMain: class { port1 = {}; port2 = {}; },
}));
import { SystemAudioWindow } from './system-audio-window.js';

function setup(mute = false) {
  vi.useFakeTimers();
  vi.clearAllMocks(); state.destroyed = false; state.contents.mainFrame = state.frame;
  const page = resolve('system-audio.html');
  const url = pathToFileURL(page).href;
  state.contents.getURL.mockReturnValue(url);
  let live = true;
  const window = new SystemAudioWindow(page, 'capture.cjs', () => live, mute);
  const grant = (types: string[] | undefined, changes = {}, contents: unknown = state.contents) => {
    const reply = vi.fn();
    state.grant.mock.lastCall![0](contents, 'media', reply, { mediaTypes: types, isMainFrame: true, requestingUrl: url, ...changes });
    return reply.mock.lastCall![0];
  };
  const pick = (changes = {}) => {
    const reply = vi.fn();
    state.pick.mock.lastCall![0]({ frame: state.frame, audioRequested: true, videoRequested: true, ...changes }, reply);
    return reply.mock.lastCall![0];
  };
  return { window, grant, pick, revoke: () => { live = false; } };
}
afterEach(() => vi.useRealTimers());
describe('permiso de sonido del documento dedicado', () => {
  it.each([false, true])('concede una única salida del sistema con silencio local %s', mute => {
    const f = setup(mute);
    try {
      expect(state.windows.mock.lastCall![0]).toMatchObject({ show: false, webPreferences: { offscreen: true, sandbox: true } });
      expect(f.pick()).toEqual({});
      for (const types of [undefined, ['audio'], ['video'], ['audio', 'video']]) expect(f.grant(types)).toBe(false);
      expect(f.grant([], { isMainFrame: false })).toBe(false);
      expect(f.grant([], { requestingUrl: 'https://otro.invalid/' })).toBe(false);
      expect(f.grant([], {}, {})).toBe(false);
      expect(f.grant([])).toBe(true);
      expect(f.grant([])).toBe(false);
      expect(f.pick({ frame: {} })).toEqual({});
      expect(f.pick({ audioRequested: false })).toEqual({});
      expect(f.pick({ videoRequested: false })).toEqual({});
      expect(f.pick()).toEqual({ video: state.frame, audio: mute ? 'loopbackWithMute' : 'loopback' });
      expect(f.pick()).toEqual({});
    } finally { f.window.close(); }
  });
  it('un permiso vencido corta la fuente e impide elegir tras el primer permiso', () => {
    const f = setup();
    expect(f.grant([])).toBe(true);
    f.revoke();
    expect(f.pick()).toEqual({});
    vi.advanceTimersByTime(250);
    expect(state.destroyed).toBe(true);
  });
});
