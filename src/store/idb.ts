import type { BoardPatch, BoardState } from '../../shared/types';

const DB_NAME = 'bang-trang-db';
const DB_VERSION = 1;
const STORE_BOARD = 'board';
const STORE_META = 'meta';

export interface StoredMeta {
  pairToken?: string;
  serverOrigin?: string;
  pendingPatch?: BoardPatch;
}

const LS_BOARD_KEY = 'bang-trang-board-v1';
const LS_META_KEY = 'bang-trang-meta-v1';

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_BOARD)) {
          db.createObjectStore(STORE_BOARD);
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut<T>(storeName: string, key: string, value: T): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadLocalBoard(): Promise<BoardState | null> {
  const fromIdb = await idbGet<BoardState>(STORE_BOARD, 'main');
  if (fromIdb && fromIdb.version === 1) return fromIdb;
  try {
    const raw = localStorage.getItem(LS_BOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BoardState;
    return parsed?.version === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveLocalBoard(board: BoardState): Promise<void> {
  const saved = await idbPut(STORE_BOARD, 'main', board);
  if (!saved) {
    try {
      localStorage.setItem(LS_BOARD_KEY, JSON.stringify(board));
    } catch {
      // Ignore quota errors in restricted mode
    }
  }
}

export async function loadStoredMeta(): Promise<StoredMeta> {
  const fromIdb = await idbGet<StoredMeta>(STORE_META, 'config');
  if (fromIdb) return fromIdb;
  try {
    const raw = localStorage.getItem(LS_META_KEY);
    return raw ? (JSON.parse(raw) as StoredMeta) : {};
  } catch {
    return {};
  }
}

export async function saveStoredMeta(meta: StoredMeta): Promise<void> {
  const saved = await idbPut(STORE_META, 'config', meta);
  if (!saved) {
    try {
      localStorage.setItem(LS_META_KEY, JSON.stringify(meta));
    } catch {
      // Ignore storage errors
    }
  }
}
