import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, nativeImage, Tray } from 'electron';
import type { ConnectionInfo } from '../shared/types';
import { generateQrDataUrl, getLanAddresses } from './network';
import { BoardStorage } from './storage';
import { SyncServer } from './syncServer';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let storage: BoardStorage | null = null;
let syncServer: SyncServer | null = null;
let isQuitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function getIconsDir(): string {
  return path.join(app.getAppPath(), 'public', 'icons');
}

function buildActiveConnectionUrl(port: number, pairToken: string, customHttpsUrl: string): string {
  const trimmedCustom = customHttpsUrl.trim().replace(/\/+$/, '');
  if (trimmedCustom) {
    try {
      const parsed = new URL(trimmedCustom);
      parsed.searchParams.set('token', pairToken);
      return parsed.toString();
    } catch {
      // Fall back to LAN IP if custom URL is invalid
    }
  }
  const addrs = getLanAddresses();
  const primary = addrs[0]?.address ?? '127.0.0.1';
  return `http://${primary}:${port}/?token=${pairToken}`;
}

async function buildConnectionInfo(): Promise<ConnectionInfo> {
  if (!storage || !syncServer) {
    throw new Error('App chưa khởi tạo xong');
  }
  const config = storage.loadConfig();
  const port = syncServer.getPort();
  const lanAddresses = getLanAddresses();
  const activeUrl = buildActiveConnectionUrl(port, config.pairToken, config.customHttpsUrl);
  const qrDataUrl = await generateQrDataUrl(activeUrl);

  return {
    port,
    lanAddresses,
    pairToken: config.pairToken,
    customHttpsUrl: config.customHttpsUrl,
    closeToTray: config.closeToTray,
    connectedDevices: syncServer.getRemoteClientsCount(),
    activeUrl,
    qrDataUrl,
  };
}

function showMainWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function createTray(): void {
  const trayIconPath = path.join(getIconsDir(), 'tray.png');
  const icon = nativeImage.createFromPath(trayIconPath);
  tray = new Tray(icon);
  tray.setToolTip('TP Whiteboard - Đang chạy đồng bộ Wi-Fi');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Mở TP Whiteboard',
      click: () => showMainWindow(),
    },
    {
      label: 'Kết nối điện thoại (QR)',
      click: () => {
        showMainWindow();
        mainWindow?.webContents.send('app:openConnectModal');
      },
    },
    { type: 'separator' },
    {
      label: 'Thoát hẳn',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      showMainWindow();
    }
  });
}

async function createMainWindow(port: number, pairToken: string): Promise<void> {
  const windowIconPath = path.join(getIconsDir(), 'icon-512.png');

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    title: 'TP Whiteboard',
    backgroundColor: '#F7F8FA',
    icon: windowIconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    const config = storage?.loadConfig();
    if (config?.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const serverOrigin = encodeURIComponent(`http://127.0.0.1:${port}`);
    await mainWindow.loadURL(`${devUrl}?token=${pairToken}&server=${serverOrigin}&desktop=1`);
  } else {
    await mainWindow.loadURL(`http://127.0.0.1:${port}/?token=${pairToken}&desktop=1`);
  }
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  const distDir = path.join(app.getAppPath(), 'dist');

  storage = new BoardStorage(userDataDir);
  const config = storage.loadConfig();

  syncServer = new SyncServer({
    storage,
    distDir,
    initialToken: config.pairToken,
    port: config.port,
    onClientsChanged: (remoteCount) => {
      mainWindow?.webContents.send('app:clientsChanged', remoteCount);
    },
  });

  const boundPort = await syncServer.start();
  if (boundPort !== config.port) {
    storage.saveConfig({ ...config, port: boundPort });
  }

  ipcMain.handle('app:getConnectionInfo', () => buildConnectionInfo());
  ipcMain.handle('app:getQrForUrl', (_event, url: string) => generateQrDataUrl(url));
  ipcMain.handle('app:regenerateToken', async () => {
    if (!storage || !syncServer) throw new Error('Chưa sẵn sàng');
    const updated = storage.regenerateToken();
    syncServer.updateToken(updated.pairToken);
    return buildConnectionInfo();
  });
  ipcMain.handle(
    'app:updateSettings',
    async (_event, settings: { closeToTray?: boolean; customHttpsUrl?: string }) => {
      if (!storage) throw new Error('Chưa sẵn sàng');
      const current = storage.loadConfig();
      const next = {
        ...current,
        closeToTray: typeof settings.closeToTray === 'boolean' ? settings.closeToTray : current.closeToTray,
        customHttpsUrl:
          typeof settings.customHttpsUrl === 'string' ? settings.customHttpsUrl : current.customHttpsUrl,
      };
      storage.saveConfig(next);
      return buildConnectionInfo();
    }
  );

  createTray();
  await createMainWindow(boundPort, config.pairToken);
});

app.on('before-quit', () => {
  isQuitting = true;
  if (syncServer) {
    void syncServer.stop();
  }
});

app.on('window-all-closed', () => {
  const config = storage?.loadConfig();
  if (isQuitting || !config?.closeToTray) {
    app.quit();
  }
});
