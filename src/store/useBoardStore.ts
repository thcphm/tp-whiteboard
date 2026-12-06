import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createInitialBoardState,
  DOT_CYCLE,
  HIGHLIGHT_CYCLE,
  HIGHLIGHTER_INKS,
  MARKER_INKS,
  STICKY_COLORS,
  ZONE_BOUNDS,
} from '../../shared/defaults';
import {
  applyBoardPatch,
  computeOrderBetween,
  mergeBoardState,
  softDeleteItemWithArrows,
} from '../../shared/merge';
import type {
  ActiveTool,
  ArrowAnnotation,
  ArrowEndpoint,
  BoardPatch,
  BoardState,
  DotColor,
  HighlightColor,
  HighlighterInk,
  MarkerColor,
  StickyColor,
  StickyNote,
  StrokeAnnotation,
  StrokePoint,
  TaskCard,
  TaskZone,
} from '../../shared/types';
import { loadLocalBoard, saveLocalBoard } from './idb';
import { SyncClient, type SyncStatus } from '../sync/syncClient';
import { generateId } from '../utils/id';

interface HistoryPair {
  undoPatch: BoardPatch;
  redoPatch: BoardPatch;
}

const MAX_HISTORY = 50;

function clonePatchWithNow<T extends { updatedAt: number }>(items: T[] | undefined, now: number): T[] | undefined {
  if (!items || items.length === 0) return undefined;
  return items.map((item) => ({ ...item, updatedAt: now }));
}

function stampPatchNow(patch: BoardPatch, now: number): BoardPatch {
  return {
    tasks: clonePatchWithNow(patch.tasks, now),
    stickies: clonePatchWithNow(patch.stickies, now),
    strokes: clonePatchWithNow(patch.strokes, now),
    arrows: clonePatchWithNow(patch.arrows, now),
  };
}

function buildInversePatch(prevState: BoardState, forwardPatch: BoardPatch, now: number): BoardPatch {
  const inverse: BoardPatch = {};

  if (forwardPatch.tasks) {
    inverse.tasks = forwardPatch.tasks.map((nextItem) => {
      const prev = prevState.tasks[nextItem.id];
      return prev ? { ...prev, updatedAt: now } : { ...nextItem, updatedAt: now, deletedAt: now };
    });
  }
  if (forwardPatch.stickies) {
    inverse.stickies = forwardPatch.stickies.map((nextItem) => {
      const prev = prevState.stickies[nextItem.id];
      return prev ? { ...prev, updatedAt: now } : { ...nextItem, updatedAt: now, deletedAt: now };
    });
  }
  if (forwardPatch.strokes) {
    inverse.strokes = forwardPatch.strokes.map((nextItem) => {
      const prev = prevState.strokes[nextItem.id];
      return prev ? { ...prev, updatedAt: now } : { ...nextItem, updatedAt: now, deletedAt: now };
    });
  }
  if (forwardPatch.arrows) {
    inverse.arrows = forwardPatch.arrows.map((nextItem) => {
      const prev = prevState.arrows[nextItem.id];
      return prev ? { ...prev, updatedAt: now } : { ...nextItem, updatedAt: now, deletedAt: now };
    });
  }
  return inverse;
}

export function useBoardStore() {
  const [board, setBoard] = useState<BoardState>(() => createInitialBoardState(0));
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [pendingCount, setPendingCount] = useState(0);
  const [connectedDevices, setConnectedDevices] = useState(0);

  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [markerColor, setMarkerColor] = useState<MarkerColor>('blue');
  const [highlighterInk, setHighlighterInk] = useState<HighlighterInk>('lemon');
  const [arrowColor, setArrowColor] = useState<MarkerColor>('blue');
  const [showInk, setShowInk] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [undoStack, setUndoStack] = useState<HistoryPair[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryPair[]>([]);

  const boardRef = useRef<BoardState>(board);
  boardRef.current = board;

  const clientIdRef = useRef<string>(generateId());
  const syncRef = useRef<SyncClient | null>(null);

  useEffect(() => {
    let active = true;
    const sync = new SyncClient(clientIdRef.current, {
      onStatusChange: (status, pending, devices) => {
        if (!active) return;
        setSyncStatus(status);
        setPendingCount(pending);
        setConnectedDevices(devices);
      },
      onRemoteBoard: (remoteBoard) => {
        if (!active) return;
        setBoard((prev) => {
          const base = prev.lastModified === 0 ? remoteBoard : mergeBoardState(prev, remoteBoard);
          boardRef.current = base;
          void saveLocalBoard(base);
          return base;
        });
      },
      onRemotePatch: (patch) => {
        if (!active) return;
        setBoard((prev) => {
          const { nextState, changed } = applyBoardPatch(prev, patch);
          if (!changed) return prev;
          boardRef.current = nextState;
          void saveLocalBoard(nextState);
          return nextState;
        });
      },
      getBoardSnapshot: () => boardRef.current,
    });
    syncRef.current = sync;

    void loadLocalBoard().then((cached) => {
      if (!active) return;
      if (cached) {
        boardRef.current = cached;
        setBoard(cached);
      }
      setHydrated(true);
      void sync.init();
    });

    const unsubClients = window.bangTrangDesktop?.onClientsChanged((count) => {
      setConnectedDevices(count);
    });

    return () => {
      active = false;
      unsubClients?.();
      sync.dispose();
    };
  }, []);

  const commitPatch = useCallback((patch: BoardPatch, recordHistory = true) => {
    const prev = boardRef.current;
    const now = Math.max(Date.now(), prev.lastModified + 1);
    const stamped = stampPatchNow(patch, now);
    const { nextState, appliedPatch, changed } = applyBoardPatch(prev, stamped);
    if (!changed) return;

    boardRef.current = nextState;
    setBoard(nextState);
    void saveLocalBoard(nextState);
    syncRef.current?.sendPatch(appliedPatch);

    if (recordHistory) {
      const inverse = buildInversePatch(prev, appliedPatch, now);
      setUndoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), { undoPatch: inverse, redoPatch: appliedPatch }]);
      setRedoStack([]);
    }
  }, []);

  const undo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const top = prevUndo[prevUndo.length - 1];
      const now = Math.max(Date.now(), boardRef.current.lastModified + 1);
      const stampedUndo = stampPatchNow(top.undoPatch, now);
      const { nextState, appliedPatch, changed } = applyBoardPatch(boardRef.current, stampedUndo);
      if (changed) {
        boardRef.current = nextState;
        setBoard(nextState);
        void saveLocalBoard(nextState);
        syncRef.current?.sendPatch(appliedPatch);
        setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), top]);
      }
      return prevUndo.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const top = prevRedo[prevRedo.length - 1];
      const now = Math.max(Date.now(), boardRef.current.lastModified + 1);
      const stampedRedo = stampPatchNow(top.redoPatch, now);
      const { nextState, appliedPatch, changed } = applyBoardPatch(boardRef.current, stampedRedo);
      if (changed) {
        boardRef.current = nextState;
        setBoard(nextState);
        void saveLocalBoard(nextState);
        syncRef.current?.sendPatch(appliedPatch);
        setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), top]);
      }
      return prevRedo.slice(0, -1);
    });
  }, []);

  const addTask = useCallback(
    (zone: TaskZone, text: string, options?: { highlight?: HighlightColor; dot?: DotColor }) => {
      const trimmed = text.trim();
      if (!trimmed) return null;
      const existing = Object.values(boardRef.current.tasks).filter(
        (t) => t.deletedAt === null && t.zone === zone
      );
      const maxOrder = existing.reduce((max, t) => Math.max(max, t.order), 0);
      const now = Date.now();
      const task: TaskCard = {
        id: generateId(),
        zone,
        order: existing.length === 0 ? 1000 : maxOrder + 1000,
        text: trimmed,
        completed: false,
        highlight: options?.highlight ?? 'none',
        dot: options?.dot ?? 'none',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      commitPatch({ tasks: [task] });
      return task;
    },
    [commitPatch]
  );

  const updateTask = useCallback(
    (id: string, changes: Partial<Pick<TaskCard, 'text' | 'completed' | 'highlight' | 'dot' | 'zone' | 'order'>>) => {
      const current = boardRef.current.tasks[id];
      if (!current || current.deletedAt !== null) return;
      commitPatch({
        tasks: [
          {
            ...current,
            ...changes,
            updatedAt: Date.now(),
          },
        ],
      });
    },
    [commitPatch]
  );

  const toggleTask = useCallback(
    (id: string) => {
      const current = boardRef.current.tasks[id];
      if (!current || current.deletedAt !== null) return;
      updateTask(id, { completed: !current.completed });
    },
    [updateTask]
  );

  const cycleTaskHighlight = useCallback(
    (id: string) => {
      const current = boardRef.current.tasks[id];
      if (!current || current.deletedAt !== null) return;
      const idx = HIGHLIGHT_CYCLE.indexOf(current.highlight);
      const next = HIGHLIGHT_CYCLE[(idx + 1) % HIGHLIGHT_CYCLE.length];
      updateTask(id, { highlight: next });
    },
    [updateTask]
  );

  const cycleTaskDot = useCallback(
    (id: string) => {
      const current = boardRef.current.tasks[id];
      if (!current || current.deletedAt !== null) return;
      const idx = DOT_CYCLE.indexOf(current.dot);
      const next = DOT_CYCLE[(idx + 1) % DOT_CYCLE.length];
      updateTask(id, { dot: next });
    },
    [updateTask]
  );

  const moveTask = useCallback(
    (taskId: string, targetZone: TaskZone, targetIndex: number) => {
      const current = boardRef.current.tasks[taskId];
      if (!current || current.deletedAt !== null) return;

      const siblings = Object.values(boardRef.current.tasks)
        .filter((t) => t.deletedAt === null && t.zone === targetZone && t.id !== taskId)
        .sort((a, b) => a.order - b.order);

      const clampedIdx = Math.max(0, Math.min(targetIndex, siblings.length));
      const prevOrder = clampedIdx > 0 ? siblings[clampedIdx - 1].order : null;
      const nextOrder = clampedIdx < siblings.length ? siblings[clampedIdx].order : null;
      const newOrder = computeOrderBetween(prevOrder, nextOrder);

      updateTask(taskId, { zone: targetZone, order: newOrder });
    },
    [updateTask]
  );

  const deleteTask = useCallback(
    (id: string) => {
      const patch = softDeleteItemWithArrows(boardRef.current, 'task', id, Date.now());
      commitPatch(patch);
    },
    [commitPatch]
  );

  const clearCompleted = useCallback(
    (zone: TaskZone) => {
      const now = Date.now();
      const completed = Object.values(boardRef.current.tasks).filter(
        (t) => t.deletedAt === null && t.zone === zone && t.completed
      );
      if (completed.length === 0) return;

      let combined: BoardPatch = { tasks: [], arrows: [] };
      for (const task of completed) {
        const sub = softDeleteItemWithArrows(boardRef.current, 'task', task.id, now);
        if (sub.tasks) combined.tasks!.push(...sub.tasks);
        if (sub.arrows) combined.arrows!.push(...sub.arrows);
      }
      if (combined.arrows?.length === 0) delete combined.arrows;
      commitPatch(combined);
    },
    [commitPatch]
  );

  const addSticky = useCallback(
    (opts?: { x?: number; y?: number; color?: StickyColor; text?: string }) => {
      const liveStickies = Object.values(boardRef.current.stickies).filter((s) => s.deletedAt === null);
      const notesZone = ZONE_BOUNDS.notes;
      const offsetIdx = liveStickies.length % 5;
      const x = opts?.x ?? notesZone.x + 24 + (offsetIdx % 2) * 36;
      const y = opts?.y ?? 124 + offsetIdx * 82;
      const color = opts?.color ?? STICKY_COLORS[liveStickies.length % STICKY_COLORS.length];
      const rotations = [-1.2, 0.8, -0.6, 1.1, -0.4];
      const rotation = rotations[liveStickies.length % rotations.length];
      const now = Date.now();

      const sticky: StickyNote = {
        id: generateId(),
        x,
        y,
        width: 244,
        text: opts?.text ?? '',
        color,
        rotation,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      commitPatch({ stickies: [sticky] });
      return sticky;
    },
    [commitPatch]
  );

  const updateSticky = useCallback(
    (id: string, changes: Partial<Pick<StickyNote, 'x' | 'y' | 'width' | 'text' | 'color'>>) => {
      const current = boardRef.current.stickies[id];
      if (!current || current.deletedAt !== null) return;
      commitPatch({
        stickies: [
          {
            ...current,
            ...changes,
            updatedAt: Date.now(),
          },
        ],
      });
    },
    [commitPatch]
  );

  const deleteSticky = useCallback(
    (id: string) => {
      const patch = softDeleteItemWithArrows(boardRef.current, 'sticky', id, Date.now());
      commitPatch(patch);
    },
    [commitPatch]
  );

  const promoteStickyToDaily = useCallback(
    (id: string) => {
      const sticky = boardRef.current.stickies[id];
      if (!sticky || sticky.deletedAt !== null) return;
      const text = sticky.text.trim() || 'Ghi chú chuyển sang việc hôm nay';
      const existingDaily = Object.values(boardRef.current.tasks).filter(
        (t) => t.deletedAt === null && t.zone === 'daily'
      );
      const maxOrder = existingDaily.reduce((max, t) => Math.max(max, t.order), 0);
      const now = Date.now();

      const newTask: TaskCard = {
        id: generateId(),
        zone: 'daily',
        order: existingDaily.length === 0 ? 1000 : maxOrder + 1000,
        text,
        completed: false,
        highlight: 'none',
        dot: 'blue',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const delPatch = softDeleteItemWithArrows(boardRef.current, 'sticky', id, now);
      commitPatch({
        tasks: [newTask],
        stickies: delPatch.stickies,
        arrows: delPatch.arrows,
      });
    },
    [commitPatch]
  );

  const addStroke = useCallback(
    (kind: 'highlighter' | 'marker', points: StrokePoint[]) => {
      if (points.length < 1) return;
      const now = Date.now();
      const stroke: StrokeAnnotation = {
        id: generateId(),
        kind,
        color: kind === 'highlighter' ? HIGHLIGHTER_INKS[highlighterInk].stroke : MARKER_INKS[markerColor].hex,
        width: kind === 'highlighter' ? 22 : 3.5,
        points,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      commitPatch({ strokes: [stroke] });
    },
    [commitPatch, highlighterInk, markerColor]
  );

  const eraseStroke = useCallback(
    (id: string) => {
      const current = boardRef.current.strokes[id];
      if (!current || current.deletedAt !== null) return;
      const now = Date.now();
      commitPatch({ strokes: [{ ...current, updatedAt: now, deletedAt: now }] });
    },
    [commitPatch]
  );

  const addArrow = useCallback(
    (from: ArrowEndpoint, to: ArrowEndpoint) => {
      const now = Date.now();
      const arrow: ArrowAnnotation = {
        id: generateId(),
        from,
        to,
        color: arrowColor,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      commitPatch({ arrows: [arrow] });
    },
    [arrowColor, commitPatch]
  );

  const eraseArrow = useCallback(
    (id: string) => {
      const current = boardRef.current.arrows[id];
      if (!current || current.deletedAt !== null) return;
      const now = Date.now();
      commitPatch({ arrows: [{ ...current, updatedAt: now, deletedAt: now }] });
    },
    [commitPatch]
  );

  const clearAllInk = useCallback(() => {
    const now = Date.now();
    const strokes = Object.values(boardRef.current.strokes)
      .filter((s) => s.deletedAt === null)
      .map((s) => ({ ...s, updatedAt: now, deletedAt: now }));
    const arrows = Object.values(boardRef.current.arrows)
      .filter((a) => a.deletedAt === null)
      .map((a) => ({ ...a, updatedAt: now, deletedAt: now }));

    if (strokes.length === 0 && arrows.length === 0) return;
    commitPatch({
      strokes: strokes.length > 0 ? strokes : undefined,
      arrows: arrows.length > 0 ? arrows : undefined,
    });
  }, [commitPatch]);

  const reconnectWithToken = useCallback(async (newToken: string) => {
    await syncRef.current?.updateTokenAndReconnect(newToken);
  }, []);

  return {
    board,
    hydrated,
    syncStatus,
    pendingCount,
    connectedDevices,
    activeTool,
    setActiveTool,
    markerColor,
    setMarkerColor,
    highlighterInk,
    setHighlighterInk,
    arrowColor,
    setArrowColor,
    showInk,
    setShowInk,
    searchQuery,
    setSearchQuery,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undo,
    redo,
    addTask,
    updateTask,
    toggleTask,
    cycleTaskHighlight,
    cycleTaskDot,
    moveTask,
    deleteTask,
    clearCompleted,
    addSticky,
    updateSticky,
    deleteSticky,
    promoteStickyToDaily,
    addStroke,
    eraseStroke,
    addArrow,
    eraseArrow,
    clearAllInk,
    reconnectWithToken,
  };
}
