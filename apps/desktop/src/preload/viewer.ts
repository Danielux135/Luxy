import { contextBridge, ipcRenderer } from 'electron';
import { VIEWER_FILE_CHANNEL } from '../shared/channels.js';
import type { ViewerFileBridge } from '../shared/remote-file-wire.js';

const bridge: ViewerFileBridge = {
  start: (session, send, receive) =>
    ipcRenderer.send(VIEWER_FILE_CHANNEL.action, session, 'start', send, receive),
  frame: (session, raw) => ipcRenderer.send(VIEWER_FILE_CHANNEL.action, session, 'frame', raw),
  action: (session, action) => ipcRenderer.send(VIEWER_FILE_CHANNEL.action, session, action),
  onFrame: (cb) => {
    const listener = (_: unknown, ...args: Parameters<typeof cb>) => cb(...args);
    ipcRenderer.on(VIEWER_FILE_CHANNEL.frame, listener);
    return () => {
      ipcRenderer.removeListener(VIEWER_FILE_CHANNEL.frame, listener);
    };
  },
  onProgress: (cb) => {
    const listener = (_: unknown, ...args: Parameters<typeof cb>) => cb(...args);
    ipcRenderer.on(VIEWER_FILE_CHANNEL.progress, listener);
    return () => {
      ipcRenderer.removeListener(VIEWER_FILE_CHANNEL.progress, listener);
    };
  },
};
contextBridge.exposeInMainWorld('luxyFiles', bridge);
