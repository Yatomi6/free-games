import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron';
import path from 'node:path';
import { IPC, type SeenMap } from '../shared/types';
import { GamesService } from './games';
import { readJson, writeJson } from './store';

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

app.setName('free-games');
app.setPath('userData', path.join(app.getPath('appData'), 'free-games'));

const gamesService = new GamesService();
let mainWindow: BrowserWindow | null = null;
let seenQueue: Promise<unknown> = Promise.resolve();

function seenFile(): string {
  return path.join(app.getPath('userData'), 'seen.json');
}

async function readSeen(): Promise<SeenMap> {
  const data = await readJson<unknown>(seenFile(), {});
  const result: SeenMap = {};
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (/^\d+$/.test(key) && typeof value === 'string') result[key] = value;
    }
  }
  return result;
}

/** Serialises writes so two quick clicks never overwrite each other. */
function updateSeen(id: number, seen: boolean): Promise<SeenMap> {
  const task = seenQueue.then(async () => {
    const map = await readSeen();
    const key = String(id);
    if (seen) map[key] = new Date().toISOString();
    else delete map[key];
    await writeJson(seenFile(), map);
    return map;
  });
  seenQueue = task.catch(() => undefined);
  return task;
}

async function openExternalSafe(rawUrl: unknown): Promise<boolean> {
  if (typeof rawUrl !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  await shell.openExternal(parsed.toString());
  return true;
}

function registerIpc(): void {
  ipcMain.handle(IPC.getCatalog, (_event, force: unknown) => gamesService.getCatalog(force === true));

  ipcMain.handle(IPC.getSeen, () => seenQueue.then(readSeen));

  ipcMain.handle(IPC.setSeen, async (_event, id: unknown, seen: unknown) => {
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || id > 1_000_000_000) {
      throw new Error('Identifiant invalide.');
    }
    if (typeof seen !== 'boolean') throw new Error('Valeur invalide.');
    return updateSeen(id, seen);
  });

  ipcMain.handle(IPC.openExternal, (_event, url: unknown) => openExternalSafe(url));
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 520,
    minHeight: 600,
    show: false,
    title: 'Jeux Gratuits',
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalSafe(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const allowed = DEV_SERVER_URL ? url.startsWith(DEV_SERVER_URL) : url.startsWith('file://');
    if (!allowed) {
      event.preventDefault();
      void openExternalSafe(url);
    }
  });

  if (DEV_SERVER_URL) void win.loadURL(DEV_SERVER_URL);
  else void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
