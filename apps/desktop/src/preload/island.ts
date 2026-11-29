import { contextBridge, ipcRenderer } from 'electron';
import { ISLAND_CHANNELS } from '../shared/island-channels.js';
import type { IslandBridge, IslandState } from '../shared/island.js';

const bridge: IslandBridge = {
  getState: () => ipcRenderer.invoke(ISLAND_CHANNELS.state),
  action: (action) => ipcRenderer.invoke(ISLAND_CHANNELS.action, action),
  onState: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: IslandState): void => callback(state);
    ipcRenderer.on(ISLAND_CHANNELS.changed, listener);
    return () => { ipcRenderer.off(ISLAND_CHANNELS.changed, listener); };
  },
};
contextBridge.exposeInMainWorld('luxyIsland', bridge);
