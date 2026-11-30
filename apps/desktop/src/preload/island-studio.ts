import { ipcRenderer } from 'electron';
import { ISLAND_CHANNELS } from '../shared/island-channels.js';
import type { IslandActivity, IslandSettings, IslandStudioBridge } from '../shared/island.js';

export const islandStudio: IslandStudioBridge = {
  getIslandSettings: () => ipcRenderer.invoke(ISLAND_CHANNELS.settings),
  onIslandSettingsChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: IslandSettings): void => callback(settings);
    ipcRenderer.on(ISLAND_CHANNELS.settingsChanged, listener);
    return () => { ipcRenderer.off(ISLAND_CHANNELS.settingsChanged, listener); };
  },
  setIslandEnabled: (enabled) => ipcRenderer.invoke(ISLAND_CHANNELS.enable, enabled),
  configureIsland: (change) => ipcRenderer.invoke(ISLAND_CHANNELS.configure, change),
  onIslandSettingsOpen: (callback) => {
    const listener = (): void => callback();
    ipcRenderer.on(ISLAND_CHANNELS.showSettings, listener);
    return () => { ipcRenderer.off(ISLAND_CHANNELS.showSettings, listener); };
  },
  openIsland: () => ipcRenderer.invoke(ISLAND_CHANNELS.open),
  setIslandActivity: (activity) => ipcRenderer.invoke(ISLAND_CHANNELS.activity, activity),
  onIslandActivityOpen: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, activity: IslandActivity, jobId?: string): void => callback(activity, jobId);
    ipcRenderer.on(ISLAND_CHANNELS.destination, listener);
    return () => { ipcRenderer.off(ISLAND_CHANNELS.destination, listener); };
  },
};
