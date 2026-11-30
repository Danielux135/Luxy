import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';

export function sameIslandDocument(url: string, page: string): boolean {
  try {
    const actual = new URL(url);
    const expected = new URL(page);
    actual.hash = '';
    expected.hash = '';
    return actual.href === expected.href;
  } catch { return false; }
}

/** los puentes sólo atienden al documento superior que pertenece a su propia ventana. */
export function isWindowSender(event: IpcMainInvokeEvent, window: BrowserWindow | null, page: string): boolean {
  try {
    if (!window || window.isDestroyed() || event.sender !== window.webContents || !event.senderFrame ||
        event.senderFrame !== window.webContents.mainFrame) return false;
    return sameIslandDocument(event.senderFrame.url, page);
  } catch { return false; }
}

/** en desarrollo los módulos y el canal de recarga proceden del mismo servidor local. */
export function islandDevRequestAllowed(rendererUrl: string | undefined, requestUrl: string): boolean {
  if (!rendererUrl) return false;
  try {
    const expected = new URL(rendererUrl);
    const actual = new URL(requestUrl);
    if (actual.protocol === 'ws:') actual.protocol = 'http:';
    if (actual.protocol === 'wss:') actual.protocol = 'https:';
    return /^https?:$/.test(expected.protocol) && actual.origin === expected.origin;
  } catch { return false; }
}
