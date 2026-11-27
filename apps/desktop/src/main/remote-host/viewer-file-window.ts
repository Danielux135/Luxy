import type { BrowserWindow, IpcMainEvent } from 'electron';
import { z } from 'zod';
import { VIEWER_FILE_CHANNEL } from '../../shared/channels.js';
import { nativeFileEndpoint } from './native-file-endpoint.js';
import type { RemoteFileEndpoint } from './remote-file-endpoint.js';

export function bindViewerFileWindow(win: BrowserWindow, create = nativeFileEndpoint): void {
  const contents = win.webContents;
  let id: string | null = null;
  let endpoint: RemoteFileEndpoint | null = null;
  const stop = () => {
    endpoint?.close();
    endpoint = null;
    id = null;
  };
  contents.ipc.on(
    VIEWER_FILE_CHANNEL.action,
    (event: IpcMainEvent, session: unknown, op: unknown, a: unknown, b: unknown) => {
      if (
        event.sender !== contents ||
        event.senderFrame !== contents.mainFrame ||
        event.senderFrame.url !== 'http://localhost:47831/' ||
        !z.string().uuid().safeParse(session).success
      )
        return;
      if (op === 'start') {
        if (endpoint || typeof a !== 'boolean' || typeof b !== 'boolean' || !(a || b)) return;
        id = session as string;
        endpoint = create(
          (direction) => id === session && (direction === 'send' ? a : b),
          (raw) => contents.send(VIEWER_FILE_CHANNEL.frame, session, raw),
          (progress) => {
            if (!contents.isDestroyed())
              contents.send(VIEWER_FILE_CHANNEL.progress, session, progress);
          },
          win,
        );
        return;
      }
      if (session !== id || !endpoint) return;
      switch (op) {
        case 'frame':
          endpoint.frame(a);
          break;
        case 'send':
          endpoint.offer();
          break;
        case 'request':
          endpoint.request();
          break;
        case 'cancel':
          endpoint.cancel();
          break;
        case 'stop':
          stop();
          break;
      }
    },
  );
  contents.on('did-start-navigation', (details) => {
    if (details.isMainFrame) stop();
  });
  contents.on('render-process-gone', stop);
  contents.once('destroyed', stop);
}
