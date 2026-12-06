import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BoardStorage } from '../electron/storage';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bang-trang-storage-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('BoardStorage', () => {
  it('initializes starter board on first run and saves atomically with backups', () => {
    const dir = createTempDir();
    const storage = new BoardStorage(dir);
    const board = storage.loadBoard();

    expect(board.version).toBe(1);
    expect(Object.keys(board.tasks).length).toBeGreaterThan(0);

    board.tasks['custom-1'] = {
      id: 'custom-1',
      zone: 'daily',
      order: 5000,
      text: 'Kiểm tra lưu an toàn',
      completed: false,
      highlight: 'lemon',
      dot: 'blue',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    };
    storage.saveBoard(board, true);

    const reloaded = storage.loadBoard();
    expect(reloaded.tasks['custom-1']?.text).toBe('Kiểm tra lưu an toàn');
    const backups = fs.readdirSync(path.join(dir, 'backups'));
    expect(backups.length).toBeGreaterThanOrEqual(1);
  });

  it('recovers automatically from latest valid backup if primary board-data.json is corrupted', () => {
    const dir = createTempDir();
    const storage = new BoardStorage(dir);
    const board = storage.loadBoard();
    board.tasks['saved-task'] = {
      id: 'saved-task',
      zone: 'weekly',
      order: 1500,
      text: 'Bản sao lưu tốt',
      completed: false,
      highlight: 'none',
      dot: 'none',
      createdAt: 1000,
      updatedAt: 5000,
      deletedAt: null,
    };
    storage.saveBoard(board, true);

    // Corrupt primary JSON
    fs.writeFileSync(path.join(dir, 'board-data.json'), '{ corrupted json !!!', 'utf8');

    const recovered = storage.loadBoard();
    expect(recovered.tasks['saved-task']?.text).toBe('Bản sao lưu tốt');
  });

  it('generates and rotates pairToken in config', () => {
    const dir = createTempDir();
    const storage = new BoardStorage(dir);
    const c1 = storage.loadConfig();
    expect(c1.pairToken.length).toBeGreaterThanOrEqual(12);
    expect(c1.closeToTray).toBe(true);

    const c2 = storage.regenerateToken();
    expect(c2.pairToken).not.toBe(c1.pairToken);
    expect(storage.loadConfig().pairToken).toBe(c2.pairToken);
  });
});
