import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { applyBoardPatch, mergeBoardState } from '../shared/merge';
import type { BoardPatch, BoardState, SyncMessage } from '../shared/types';
import type { BoardStorage } from './storage';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

interface ClientMeta {
  isDesktop: boolean;
  isAlive: boolean;
}

export interface SyncServerOptions {
  storage: BoardStorage;
  distDir: string;
  initialToken: string;
  port: number;
  onClientsChanged?: (remoteCount: number) => void;
  onBoardChanged?: (board: BoardState) => void;
}

export class SyncServer {
  private readonly storage: BoardStorage;
  private readonly distDir: string;
  private pairToken: string;
  private port: number;
  private board: BoardState;
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Map<WebSocket, ClientMeta>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly onClientsChanged?: (remoteCount: number) => void;
  private readonly onBoardChanged?: (board: BoardState) => void;

  constructor(options: SyncServerOptions) {
    this.storage = options.storage;
    this.distDir = options.distDir;
    this.pairToken = options.initialToken;
    this.port = options.port;
    this.onClientsChanged = options.onClientsChanged;
    this.onBoardChanged = options.onBoardChanged;
    this.board = this.storage.loadBoard();
  }

  getPort(): number {
    return this.port;
  }

  getBoard(): BoardState {
    return this.board;
  }

  getRemoteClientsCount(): number {
    let count = 0;
    for (const [ws, meta] of this.clients.entries()) {
      if (ws.readyState === WebSocket.OPEN && !meta.isDesktop) {
        count++;
      }
    }
    return count;
  }

  private notifyPresence(): void {
    const remoteCount = this.getRemoteClientsCount();
    this.onClientsChanged?.(remoteCount);
    const msg = JSON.stringify({ type: 'presence', connectedDevices: remoteCount } satisfies SyncMessage);
    for (const ws of this.clients.keys()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(msg);
      }
    }
  }

  updateToken(newToken: string): void {
    this.pairToken = newToken;
    for (const [ws, meta] of this.clients.entries()) {
      if (!meta.isDesktop && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'error',
            code: 'AUTH_REVOKED',
            message: 'Mã kết nối đã được đổi trên máy tính.',
          } satisfies SyncMessage)
        );
        ws.close(4001, 'Token rotated');
      }
    }
  }

  private extractToken(req: http.IncomingMessage, url: URL): string | null {
    const qToken = url.searchParams.get('token');
    if (qToken) return qToken;
    const header = req.headers['x-board-token'];
    if (typeof header === 'string' && header.length > 0) return header;
    return null;
  }

  private isAuthorized(req: http.IncomingMessage, url: URL): boolean {
    const provided = this.extractToken(req, url);
    return provided === this.pairToken;
  }

  private sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  }

  private readJsonBody(req: http.IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;
      req.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > 10 * 1024 * 1024) {
          reject(new Error('Payload too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve(text ? JSON.parse(text) : {});
        } catch (err) {
          reject(err);
        }
      });
      req.on('error', reject);
    });
  }

  private serveStatic(res: http.ServerResponse, urlPath: string): void {
    if (!fs.existsSync(this.distDir)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not built yet');
      return;
    }

    const decoded = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
    const safeRel = path.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^[/\\]+/, '');
    let targetPath = path.join(this.distDir, safeRel);

    if (!targetPath.startsWith(path.resolve(this.distDir))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
      targetPath = path.join(this.distDir, 'index.html');
    }

    if (!fs.existsSync(targetPath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const isHtmlOrSw = ext === '.html' || targetPath.endsWith('sw.js');

    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': isHtmlOrSw ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(targetPath).pipe(res);
  }

  private handleHttpRequest = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');

    // CORS headers for Vite dev mode where desktop renderer runs on localhost:5173
    const origin = req.headers.origin;
    if (origin && (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-board-token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (reqUrl.pathname === '/api/health' && req.method === 'GET') {
      this.sendJson(res, 200, { ok: true, name: 'TP Whiteboard', connectedDevices: this.getRemoteClientsCount() });
      return;
    }

    if (reqUrl.pathname === '/api/board' && req.method === 'GET') {
      if (!this.isAuthorized(req, reqUrl)) {
        this.sendJson(res, 401, { error: 'Mã kết nối không hợp lệ hoặc đã thay đổi.' });
        return;
      }
      this.sendJson(res, 200, this.board);
      return;
    }

    if (reqUrl.pathname === '/api/sync' && req.method === 'POST') {
      if (!this.isAuthorized(req, reqUrl)) {
        this.sendJson(res, 401, { error: 'Mã kết nối không hợp lệ hoặc đã thay đổi.' });
        return;
      }
      try {
        const body = (await this.readJsonBody(req)) as Partial<BoardState & BoardPatch>;
        let changed = false;
        let broadcastPatch: BoardPatch | null = null;

        if (body && body.version === 1 && body.tasks && body.stickies) {
          const merged = mergeBoardState(this.board, body as BoardState);
          if (merged.lastModified > this.board.lastModified || JSON.stringify(merged) !== JSON.stringify(this.board)) {
            this.board = merged;
            changed = true;
          }
        } else if (body) {
          const resPatch = applyBoardPatch(this.board, body as BoardPatch);
          if (resPatch.changed) {
            this.board = resPatch.nextState;
            broadcastPatch = resPatch.appliedPatch;
            changed = true;
          }
        }

        if (changed) {
          this.storage.saveBoard(this.board);
          this.onBoardChanged?.(this.board);
          if (broadcastPatch) {
            this.broadcast({ type: 'patch', patch: broadcastPatch });
          } else {
            this.broadcast({ type: 'sync_full', board: this.board, connectedDevices: this.getRemoteClientsCount() });
          }
        }
        this.sendJson(res, 200, this.board);
      } catch {
        this.sendJson(res, 400, { error: 'Dữ liệu đồng bộ không hợp lệ.' });
      }
      return;
    }

    if (req.method === 'GET') {
      this.serveStatic(res, reqUrl.pathname);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  };

  private broadcast(msg: SyncMessage, excludeWs?: WebSocket): void {
    const raw = JSON.stringify(msg);
    for (const ws of this.clients.keys()) {
      if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
        ws.send(raw);
      }
    }
  }

  private handleWsMessage(ws: WebSocket, rawData: string): void {
    let parsed: SyncMessage;
    try {
      parsed = JSON.parse(rawData) as SyncMessage;
    } catch {
      return;
    }

    if (parsed.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: parsed.ts } satisfies SyncMessage));
      return;
    }

    if (parsed.type === 'patch') {
      const { nextState, appliedPatch, changed } = applyBoardPatch(this.board, parsed.patch);
      if (changed) {
        this.board = nextState;
        this.storage.saveBoard(this.board);
        this.onBoardChanged?.(this.board);
        this.broadcast({ type: 'patch', patch: appliedPatch, clientId: parsed.clientId }, ws);
      }
      return;
    }

    if (parsed.type === 'sync_request') {
      const merged = mergeBoardState(this.board, parsed.board);
      const changed = merged !== this.board && (merged.lastModified !== this.board.lastModified || JSON.stringify(merged) !== JSON.stringify(this.board));
      if (changed) {
        this.board = merged;
        this.storage.saveBoard(this.board);
        this.onBoardChanged?.(this.board);
        this.broadcast(
          { type: 'sync_full', board: this.board, connectedDevices: this.getRemoteClientsCount() },
          ws
        );
      }
      ws.send(
        JSON.stringify({
          type: 'sync_full',
          board: this.board,
          connectedDevices: this.getRemoteClientsCount(),
        } satisfies SyncMessage)
      );
    }
  }

  async start(): Promise<number> {
    let attemptPort = this.port;
    const maxPort = this.port === 0 ? 0 : this.port + 12;

    while (true) {
      const server = http.createServer((req, res) => {
        void this.handleHttpRequest(req, res);
      });

      const boundPort = await new Promise<number | null>((resolve, reject) => {
        const onError = (err: NodeJS.ErrnoException) => {
          server.removeListener('listening', onListen);
          if (err.code === 'EADDRINUSE' && attemptPort !== 0 && attemptPort < maxPort) {
            resolve(null);
          } else {
            reject(err);
          }
        };
        const onListen = () => {
          server.removeListener('error', onError);
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : attemptPort);
        };
        server.once('error', onError);
        server.once('listening', onListen);
        server.listen(attemptPort, '0.0.0.0');
      });

      if (boundPort !== null) {
        this.server = server;
        this.port = boundPort;
        break;
      }
      attemptPort++;
    }

    this.wss = new WebSocketServer({ server: this.server, path: '/ws' });
    this.wss.on('connection', (ws, req) => {
      const reqUrl = new URL(req.url ?? '/ws', 'http://127.0.0.1');
      if (!this.isAuthorized(req, reqUrl)) {
        ws.send(
          JSON.stringify({
            type: 'error',
            code: 'UNAUTHORIZED',
            message: 'Mã kết nối không hợp lệ.',
          } satisfies SyncMessage)
        );
        ws.close(4001, 'Unauthorized');
        return;
      }

      const isDesktop = reqUrl.searchParams.get('desktop') === '1';
      this.clients.set(ws, { isDesktop, isAlive: true });
      this.notifyPresence();

      ws.send(
        JSON.stringify({
          type: 'sync_full',
          board: this.board,
          connectedDevices: this.getRemoteClientsCount(),
        } satisfies SyncMessage)
      );

      ws.on('pong', () => {
        const meta = this.clients.get(ws);
        if (meta) meta.isAlive = true;
      });

      ws.on('message', (data) => {
        this.handleWsMessage(ws, data.toString('utf8'));
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        this.notifyPresence();
      });
    });

    this.heartbeatTimer = setInterval(() => {
      for (const [ws, meta] of this.clients.entries()) {
        if (!meta.isAlive) {
          ws.terminate();
          this.clients.delete(ws);
          this.notifyPresence();
          continue;
        }
        meta.isAlive = false;
        ws.ping();
      }
    }, 25_000);

    return this.port;
  }

  async stop(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const ws of this.clients.keys()) {
      ws.close(1000, 'Server shutting down');
    }
    this.clients.clear();

    await new Promise<void>((resolve) => {
      if (this.wss) {
        this.wss.close(() => resolve());
      } else {
        resolve();
      }
    });
    this.wss = null;

    await new Promise<void>((resolve) => {
      if (this.server) {
        this.server.close(() => resolve());
      } else {
        resolve();
      }
    });
    this.server = null;
  }
}
