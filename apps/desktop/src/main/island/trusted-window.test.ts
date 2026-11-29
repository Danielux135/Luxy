import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { describe, expect, it } from 'vitest';
import { islandDevRequestAllowed, isWindowSender } from './trusted-window.js';

const page = 'file:///app/out/renderer/island.html';
function fixture(url: string) {
  const frame = { url };
  const sender = { mainFrame: frame };
  return { frame, sender, window: { webContents: sender, isDestroyed: () => false } as unknown as BrowserWindow,
    event: { sender, senderFrame: frame } as unknown as IpcMainInvokeEvent };
}

describe('identidad de los puentes de la isla', () => {
  it('admite sólo su ventana, documento y marco superior', () => {
    const own = fixture(page + '#vista');
    const other = fixture(page);
    expect(isWindowSender(own.event, own.window, page)).toBe(true);
    expect(isWindowSender(own.event, other.window, page)).toBe(false);
    expect(isWindowSender(own.event, null, page)).toBe(false);
    expect(isWindowSender({ ...own.event, senderFrame: other.event.senderFrame }, own.window, page)).toBe(false);
    own.frame.url = 'file:///app/out/renderer/index.html';
    expect(isWindowSender(own.event, own.window, page)).toBe(false);
    own.frame.url = page + '?direct';
    expect(isWindowSender(own.event, own.window, page)).toBe(false);
  });

  it('en producción ninguna conexión sale de la partición; en desarrollo sólo llega al servidor de módulos', () => {
    const base = 'http://localhost:5173/';
    expect(islandDevRequestAllowed(undefined, base)).toBe(false);
    expect(islandDevRequestAllowed(base, base + '@vite/client')).toBe(true);
    expect(islandDevRequestAllowed(base, 'ws://localhost:5173/')).toBe(true);
    for (const url of ['https://example.org/', 'http://localhost:5174/', 'https://localhost:5173/', 'sin url']) {
      expect(islandDevRequestAllowed(base, url)).toBe(false);
    }
  });
});
