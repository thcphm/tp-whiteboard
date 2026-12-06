import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { BoardStorage } from '../electron/storage';
import { SyncServer } from '../electron/syncServer';
import type { BoardState, SyncMessage, TaskCard } from '../shared/types';

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

async function setupServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bang-trang-sync-'));
  const distDir = path.join(dir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><body>Bang Trang</body></html>', 'utf8');

  const storage = new BoardStorage(dir);
  const config = storage.loadConfig();
  const server = new SyncServer({
    storage,
    distDir,
    initialToken: config.pairToken,
    port: 0,
  });
  const port = await server.start();

  cleanups.push(async () => {
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  return { server, port, token: config.pairToken };
}

function connectWs(url: string): Promise<{ ws: WebSocket; messages: SyncMessage[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: SyncMessage[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString('utf8')) as SyncMessage);
    });
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function waitForMessage(
  messages: SyncMessage[],
  predicate: (m: SyncMessage) => boolean,
  timeoutMs = 2000
): Promise<SyncMessage> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const found = messages.find(predicate);
      if (found) {
        resolve(found);
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Timed out waiting for WS message'));
        return;
      }
      setTimeout(check, 20);
    };
    check();
  });
}

describe('SyncServer LAN security & realtime merge', () => {
  it('rejects unauthorized HTTP and WebSocket connections', async () => {
    const { port, token } = await setupServer();

    const unauthRes = await fetch(`http://127.0.0.1:${port}/api/board`);
    expect(unauthRes.status).toBe(401);

    const authRes = await fetch(`http://127.0.0.1:${port}/api/board?token=${token}`);
    expect(authRes.status).toBe(200);

    const wsCloseCode = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=wrong-token`);
      ws.on('close', (code) => resolve(code));
    });
    expect(wsCloseCode).toBe(4001);
  });

  it('propagates live patches between desktop and phone and merges offline edits on reconnect', async () => {
    const { server, port, token } = await setupServer();

    const desktop = await connectWs(`ws://127.0.0.1:${port}/ws?token=${token}&desktop=1`);
    const phone = await connectWs(`ws://127.0.0.1:${port}/ws?token=${token}`);

    const phoneInit = await waitForMessage(phone.messages, (m) => m.type === 'sync_full');
    expect(phoneInit.type).toBe('sync_full');
    expect(server.getRemoteClientsCount()).toBe(1);

    // Desktop sends a new task patch
    const liveTask: TaskCard = {
      id: 'live-1',
      zone: 'daily',
      order: 9000,
      text: 'Gửi từ máy tính',
      completed: false,
      highlight: 'sakura',
      dot: 'red',
      createdAt: 1000,
      updatedAt: Date.now() + 100,
      deletedAt: null,
    };
    desktop.ws.send(JSON.stringify({ type: 'patch', patch: { tasks: [liveTask] } } satisfies SyncMessage));

    const receivedPatch = await waitForMessage(
      phone.messages,
      (m) => m.type === 'patch' && m.patch.tasks?.some((t) => t.id === 'live-1') === true
    );
    expect(receivedPatch.type).toBe('patch');

    // Simulate phone going offline, making an edit, and reconnecting with sync_request
    phone.ws.close();
    const offlineState: BoardState = JSON.parse(JSON.stringify(server.getBoard())) as BoardState;
    const offlineTs = Date.now() + 5000;
    offlineState.tasks['phone-offline'] = {
      id: 'phone-offline',
      zone: 'weekly',
      order: 3000,
      text: 'Ghi lúc mất Wi-Fi',
      completed: false,
      highlight: 'none',
      dot: 'blue',
      createdAt: offlineTs,
      updatedAt: offlineTs,
      deletedAt: null,
    };
    offlineState.lastModified = offlineTs;

    const phoneBack = await connectWs(`ws://127.0.0.1:${port}/ws?token=${token}`);
    phoneBack.ws.send(JSON.stringify({ type: 'sync_request', board: offlineState } satisfies SyncMessage));

    const desktopMerged = await waitForMessage(
      desktop.messages,
      (m) => m.type === 'sync_full' && Boolean(m.board.tasks['phone-offline'])
    );
    expect(desktopMerged.type).toBe('sync_full');
    expect(server.getBoard().tasks['phone-offline']?.text).toBe('Ghi lúc mất Wi-Fi');
    expect(server.getBoard().tasks['live-1']?.text).toBe('Gửi từ máy tính');

    desktop.ws.close();
    phoneBack.ws.close();
  });
});
