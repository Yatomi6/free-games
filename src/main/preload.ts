import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type FreeGamesApi, type GamesPayload, type SeenMap } from '../shared/types';

const api: FreeGamesApi = {
  getGames: (force = false) =>
    ipcRenderer.invoke(IPC.getGames, force) as Promise<GamesPayload>,
  getSeen: () => ipcRenderer.invoke(IPC.getSeen) as Promise<SeenMap>,
  setSeen: (id, seen) => ipcRenderer.invoke(IPC.setSeen, id, seen) as Promise<SeenMap>,
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url) as Promise<boolean>,
};

contextBridge.exposeInMainWorld('freeGames', api);
