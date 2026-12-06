import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createInitialBoardState } from '../shared/defaults';
import { pruneOldTombstones } from '../shared/merge';
import type { BoardState } from '../shared/types';

export interface AppConfig {
  pairToken: string;
  port: number;
  closeToTray: boolean;
  customHttpsUrl: string;
}

const DEFAULT_PORT = 4173;
const BACKUP_INTERVAL_MS = 5 * 60 * 1000;
const MAX_BACKUPS = 10;

function isValidBoardState(data: unknown): data is BoardState {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<BoardState>;
  return (
    obj.version === 1 &&
    typeof obj.tasks === 'object' &&
    obj.tasks !== null &&
    typeof obj.stickies === 'object' &&
    obj.stickies !== null &&
    typeof obj.strokes === 'object' &&
    obj.strokes !== null &&
    typeof obj.arrows === 'object' &&
    obj.arrows !== null
  );
}

function generatePairToken(): string {
  return crypto.randomBytes(12).toString('hex');
}

export class BoardStorage {
  private readonly dataDir: string;
  private readonly boardPath: string;
  private readonly configPath: string;
  private readonly backupDir: string;
  private lastBackupAt = 0;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.boardPath = path.join(dataDir, 'board-data.json');
    this.configPath = path.join(dataDir, 'app-config.json');
    this.backupDir = path.join(dataDir, 'backups');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });
  }

  private writeAtomic(filePath: string, content: string): void {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  private tryReadBoardFile(filePath: string): BoardState | null {
    try {
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (isValidBoardState(parsed)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private loadFromLatestBackup(): BoardState | null {
    try {
      const files = fs
        .readdirSync(this.backupDir)
        .filter((f) => f.startsWith('board-') && f.endsWith('.json'))
        .sort()
        .reverse();

      for (const file of files) {
        const recovered = this.tryReadBoardFile(path.join(this.backupDir, file));
        if (recovered) return recovered;
      }
      return null;
    } catch {
      return null;
    }
  }

  private maybeWriteBackup(json: string, now = Date.now()): void {
    if (this.lastBackupAt !== 0 && now - this.lastBackupAt < BACKUP_INTERVAL_MS) {
      return;
    }
    this.lastBackupAt = now;
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(this.backupDir, `board-${stamp}.json`);
    try {
      this.writeAtomic(backupFile, json);
      const files = fs
        .readdirSync(this.backupDir)
        .filter((f) => f.startsWith('board-') && f.endsWith('.json'))
        .sort();
      while (files.length > MAX_BACKUPS) {
        const oldest = files.shift();
        if (oldest) {
          fs.rmSync(path.join(this.backupDir, oldest), { force: true });
        }
      }
    } catch {
      // Non-fatal backup error should not block primary save
    }
  }

  loadBoard(): BoardState {
    const direct = this.tryReadBoardFile(this.boardPath);
    if (direct) {
      return pruneOldTombstones(direct);
    }

    const fromBackup = this.loadFromLatestBackup();
    if (fromBackup) {
      const cleaned = pruneOldTombstones(fromBackup);
      this.saveBoard(cleaned);
      return cleaned;
    }

    const initial = createInitialBoardState();
    this.saveBoard(initial);
    return initial;
  }

  saveBoard(state: BoardState, forceBackup = false): void {
    const json = JSON.stringify(state, null, 2);
    this.writeAtomic(this.boardPath, json);
    if (forceBackup) {
      this.lastBackupAt = 0;
    }
    this.maybeWriteBackup(json);
  }

  loadConfig(): AppConfig {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<AppConfig>;
        if (parsed && typeof parsed.pairToken === 'string' && parsed.pairToken.length >= 12) {
          const config: AppConfig = {
            pairToken: parsed.pairToken,
            port: typeof parsed.port === 'number' && parsed.port > 1024 ? parsed.port : DEFAULT_PORT,
            closeToTray: typeof parsed.closeToTray === 'boolean' ? parsed.closeToTray : true,
            customHttpsUrl: typeof parsed.customHttpsUrl === 'string' ? parsed.customHttpsUrl : '',
          };
          return config;
        }
      }
    } catch {
      // Fall through to creating fresh config
    }

    const fresh: AppConfig = {
      pairToken: generatePairToken(),
      port: DEFAULT_PORT,
      closeToTray: true,
      customHttpsUrl: '',
    };
    this.saveConfig(fresh);
    return fresh;
  }

  saveConfig(config: AppConfig): void {
    this.writeAtomic(this.configPath, JSON.stringify(config, null, 2));
  }

  regenerateToken(): AppConfig {
    const current = this.loadConfig();
    const updated: AppConfig = {
      ...current,
      pairToken: generatePairToken(),
    };
    this.saveConfig(updated);
    return updated;
  }
}
