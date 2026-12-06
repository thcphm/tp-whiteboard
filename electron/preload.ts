import { contextBridge, ipcRenderer } from 'electron';
import type { ConnectionInfo } from '../shared/types';

export interface DesktopBridge {
  getConnectionInfo: () => Promise<ConnectionInfo>;
  getQrForUrl: (url: string) => Promise<string>;
  regenerateToken: () => Promise<ConnectionInfo>;
  updateSettings: (settings: { closeToTray?: boolean; customHttpsUrl?: string }) => Promise<ConnectionInfo>;
  onOpenConnectModal: (cb: () => void) => () => void;
  onClientsChanged: (cb: (count: number) => void) => () => void;
}

const bridge: DesktopBridge = {
  getConnectionInfo: () => ipcRenderer.invoke('app:getConnectionInfo'),
  getQrForUrl: (url: string) => ipcRenderer.invoke('app:getQrForUrl', url),
  regenerateToken: () => ipcRenderer.invoke('app:regenerateToken'),
  updateSettings: (settings) => ipcRenderer.invoke('app:updateSettings', settings),
  onOpenConnectModal: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('app:openConnectModal', handler);
    return () => ipcRenderer.removeListener('app:openConnectModal', handler);
  },
  onClientsChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, count: number) => cb(count);
    ipcRenderer.on('app:clientsChanged', handler);
    return () => ipcRenderer.removeListener('app:clientsChanged', handler);
  },
};

contextBridge.exposeInMainWorld('bangTrangDesktop', bridge);
