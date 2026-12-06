import { countPatchItems, mergePatches } from '../../shared/merge';
import type { BoardPatch, BoardState, SyncMessage } from '../../shared/types';
import { loadStoredMeta, saveStoredMeta } from '../store/idb';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'auth_error';

export interface SyncCallbacks {
  onStatusChange: (status: SyncStatus, pendingCount: number, connectedDevices: number) => void;
  onRemoteBoard: (board: BoardState) => void;
  onRemotePatch: (patch: BoardPatch) => void;
  getBoardSnapshot: () => BoardState;
}

export class SyncClient {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private serverOrigin: string;
  private isDesktop = false;
  private clientId: string;
  private pendingPatch: BoardPatch = {};
  private status: SyncStatus = 'syncing';
  private connectedDevices = 0;
  private retryMs = 1000;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private readonly callbacks: SyncCallbacks;

  constructor(clientId: string, callbacks: SyncCallbacks) {
    this.clientId = clientId;
    this.callbacks = callbacks;
    this.serverOrigin = window.location.origin;
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange(this.status, countPatchItems(this.pendingPatch), this.connectedDevices);
  }

  private buildWsUrl(): string | null {
    if (!this.token) return null;
    const base = new URL(this.serverOrigin);
    const protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = new URL(`${protocol}//${base.host}/ws`);
    url.searchParams.set('token', this.token);
    if (this.isDesktop) url.searchParams.set('desktop', '1');
    return url.toString();
  }

  async init(): Promise<void> {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');
    const urlServer = params.get('server');
    const urlDesktop = params.get('desktop');

    this.isDesktop = urlDesktop === '1' || Boolean(window.bangTrangDesktop);

    const meta = await loadStoredMeta();
    this.token = urlToken ?? meta.pairToken ?? null;
    this.serverOrigin = urlServer ?? meta.serverOrigin ?? window.location.origin;
    this.pendingPatch = meta.pendingPatch ?? {};

    if (urlToken || urlServer) {
      await saveStoredMeta({
        pairToken: this.token ?? undefined,
        serverOrigin: this.serverOrigin,
        pendingPatch: this.pendingPatch,
      });
      // Strip sensitive token from address bar after saving
      params.delete('token');
      params.delete('server');
      const cleanedQuery = params.toString();
      const nextUrl = `${window.location.pathname}${cleanedQuery ? `?${cleanedQuery}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    window.addEventListener('online', this.handleWakeup);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.connect();
  }

  private handleWakeup = (): void => {
    if (this.status === 'offline') {
      this.retryMs = 1000;
      this.connect();
    }
  };

  private handleVisibility = (): void => {
    if (document.visibilityState === 'visible' && this.status === 'offline') {
      this.retryMs = 1000;
      this.connect();
    }
  };

  private scheduleReconnect(): void {
    if (this.disposed || this.status === 'auth_error') return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const delay = this.retryMs;
    this.retryMs = Math.min(15_000, this.retryMs * 2);
    this.retryTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  private persistPending(): void {
    void saveStoredMeta({
      pairToken: this.token ?? undefined,
      serverOrigin: this.serverOrigin,
      pendingPatch: this.pendingPatch,
    });
  }

  connect(): void {
    if (this.disposed) return;
    const wsUrl = this.buildWsUrl();
    if (!wsUrl) {
      this.status = 'auth_error';
      this.emitStatus();
      return;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.status = 'syncing';
    this.emitStatus();

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.retryMs = 1000;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies SyncMessage));
        }
      }, 20_000);

      // Always send local board snapshot on reconnect so offline edits merge cleanly
      const snapshot = this.callbacks.getBoardSnapshot();
      ws.send(JSON.stringify({ type: 'sync_request', board: snapshot } satisfies SyncMessage));
    };

    ws.onmessage = (event) => {
      let msg: SyncMessage;
      try {
        msg = JSON.parse(String(event.data)) as SyncMessage;
      } catch {
        return;
      }

      if (msg.type === 'sync_full') {
        this.pendingPatch = {};
        this.persistPending();
        this.status = 'synced';
        if (typeof msg.connectedDevices === 'number') {
          this.connectedDevices = msg.connectedDevices;
        }
        this.callbacks.onRemoteBoard(msg.board);
        this.emitStatus();
        return;
      }

      if (msg.type === 'patch') {
        if (msg.clientId && msg.clientId === this.clientId) return;
        this.callbacks.onRemotePatch(msg.patch);
        return;
      }

      if (msg.type === 'presence') {
        this.connectedDevices = msg.connectedDevices;
        this.emitStatus();
        return;
      }

      if (msg.type === 'error' && (msg.code === 'UNAUTHORIZED' || msg.code === 'AUTH_REVOKED')) {
        this.status = 'auth_error';
        this.emitStatus();
      }
    };

    ws.onclose = (event) => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.ws = null;
      if (event.code === 4001) {
        this.status = 'auth_error';
        this.emitStatus();
        return;
      }
      if (this.status !== 'auth_error') {
        this.status = 'offline';
        this.emitStatus();
        this.scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // onclose handles fallback and backoff cleanly
    };
  }

  sendPatch(patch: BoardPatch): void {
    if (countPatchItems(patch) === 0) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.status === 'synced') {
      this.ws.send(
        JSON.stringify({
          type: 'patch',
          patch,
          clientId: this.clientId,
        } satisfies SyncMessage)
      );
      return;
    }

    this.pendingPatch = mergePatches(this.pendingPatch, patch);
    this.persistPending();
    this.emitStatus();
  }

  async updateTokenAndReconnect(newToken: string): Promise<void> {
    this.token = newToken;
    await saveStoredMeta({
      pairToken: newToken,
      serverOrigin: this.serverOrigin,
      pendingPatch: this.pendingPatch,
    });
    this.ws?.close();
    this.ws = null;
    this.status = 'syncing';
    this.connect();
  }

  dispose(): void {
    this.disposed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    window.removeEventListener('online', this.handleWakeup);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.ws?.close();
  }
}
