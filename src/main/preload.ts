import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type CatalogPayload, type FreeGamesApi, type SeenMap } from '../shared/types';

const api: FreeGamesApi = {
  getCatalog: (force = false) =>
    ipcRenderer.invoke(IPC.getCatalog, force) as Promise<CatalogPayload>,
  getSeen: () => ipcRenderer.invoke(IPC.getSeen) as Promise<SeenMap>,
  setSeen: (id, seen) => ipcRenderer.invoke(IPC.setSeen, id, seen) as Promise<SeenMap>,
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url) as Promise<boolean>,
};

contextBridge.exposeInMainWorld('freeGames', api);
