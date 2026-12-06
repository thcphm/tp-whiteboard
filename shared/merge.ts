import type {
  ArrowAnnotation,
  BoardPatch,
  BoardState,
  StickyNote,
  StrokeAnnotation,
  TaskCard,
} from './types';

export interface SyncEntity {
  id: string;
  updatedAt: number;
  deletedAt: number | null;
}

const DEFAULT_TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function shouldTakeIncoming<T extends SyncEntity>(current: T | undefined, incoming: T): boolean {
  if (!current) return true;
  if (incoming.updatedAt > current.updatedAt) return true;
  if (incoming.updatedAt < current.updatedAt) return false;
  // Tie-breaker at identical millisecond: tombstone wins so deletions are never resurrected
  if (incoming.deletedAt !== null && current.deletedAt === null) return true;
  return false;
}

export function mergeEntityMap<T extends SyncEntity>(
  local: Record<string, T>,
  incoming: Record<string, T>
): Record<string, T> {
  const merged: Record<string, T> = { ...local };
  for (const [id, incItem] of Object.entries(incoming)) {
    const curItem = merged[id];
    if (shouldTakeIncoming(curItem, incItem)) {
      merged[id] = incItem;
    }
  }
  return merged;
}

export function mergeBoardState(local: BoardState, incoming: BoardState): BoardState {
  const tasks = mergeEntityMap(local.tasks, incoming.tasks);
  const stickies = mergeEntityMap(local.stickies, incoming.stickies);
  const strokes = mergeEntityMap(local.strokes, incoming.strokes);
  const arrows = mergeEntityMap(local.arrows, incoming.arrows);

  return {
    version: 1,
    tasks,
    stickies,
    strokes,
    arrows,
    lastModified: Math.max(local.lastModified, incoming.lastModified),
  };
}

function applyCollectionPatch<T extends SyncEntity>(
  currentMap: Record<string, T>,
  items: T[] | undefined
): { nextMap: Record<string, T>; applied: T[] } {
  if (!items || items.length === 0) {
    return { nextMap: currentMap, applied: [] };
  }
  let nextMap: Record<string, T> | null = null;
  const applied: T[] = [];

  for (const item of items) {
    const target = nextMap ?? currentMap;
    if (shouldTakeIncoming(target[item.id], item)) {
      if (!nextMap) nextMap = { ...currentMap };
      nextMap[item.id] = item;
      applied.push(item);
    }
  }

  return {
    nextMap: nextMap ?? currentMap,
    applied,
  };
}

export function applyBoardPatch(
  state: BoardState,
  patch: BoardPatch
): { nextState: BoardState; appliedPatch: BoardPatch; changed: boolean } {
  const tasksRes = applyCollectionPatch<TaskCard>(state.tasks, patch.tasks);
  const stickiesRes = applyCollectionPatch<StickyNote>(state.stickies, patch.stickies);
  const strokesRes = applyCollectionPatch<StrokeAnnotation>(state.strokes, patch.strokes);
  const arrowsRes = applyCollectionPatch<ArrowAnnotation>(state.arrows, patch.arrows);

  const appliedPatch: BoardPatch = {};
  let maxUpdatedAt = state.lastModified;
  let changed = false;

  if (tasksRes.applied.length > 0) {
    appliedPatch.tasks = tasksRes.applied;
    changed = true;
    for (const t of tasksRes.applied) maxUpdatedAt = Math.max(maxUpdatedAt, t.updatedAt);
  }
  if (stickiesRes.applied.length > 0) {
    appliedPatch.stickies = stickiesRes.applied;
    changed = true;
    for (const s of stickiesRes.applied) maxUpdatedAt = Math.max(maxUpdatedAt, s.updatedAt);
  }
  if (strokesRes.applied.length > 0) {
    appliedPatch.strokes = strokesRes.applied;
    changed = true;
    for (const st of strokesRes.applied) maxUpdatedAt = Math.max(maxUpdatedAt, st.updatedAt);
  }
  if (arrowsRes.applied.length > 0) {
    appliedPatch.arrows = arrowsRes.applied;
    changed = true;
    for (const ar of arrowsRes.applied) maxUpdatedAt = Math.max(maxUpdatedAt, ar.updatedAt);
  }

  if (!changed) {
    return { nextState: state, appliedPatch: {}, changed: false };
  }

  return {
    nextState: {
      version: 1,
      tasks: tasksRes.nextMap,
      stickies: stickiesRes.nextMap,
      strokes: strokesRes.nextMap,
      arrows: arrowsRes.nextMap,
      lastModified: maxUpdatedAt,
    },
    appliedPatch,
    changed: true,
  };
}

export function extractPatchSince(state: BoardState, sinceMs: number): BoardPatch {
  const patch: BoardPatch = {};
  const tasks = Object.values(state.tasks).filter((x) => x.updatedAt > sinceMs);
  const stickies = Object.values(state.stickies).filter((x) => x.updatedAt > sinceMs);
  const strokes = Object.values(state.strokes).filter((x) => x.updatedAt > sinceMs);
  const arrows = Object.values(state.arrows).filter((x) => x.updatedAt > sinceMs);

  if (tasks.length > 0) patch.tasks = tasks;
  if (stickies.length > 0) patch.stickies = stickies;
  if (strokes.length > 0) patch.strokes = strokes;
  if (arrows.length > 0) patch.arrows = arrows;
  return patch;
}

export function mergePatches(a: BoardPatch, b: BoardPatch): BoardPatch {
  const mergeList = <T extends SyncEntity>(listA?: T[], listB?: T[]): T[] | undefined => {
    if (!listA?.length && !listB?.length) return undefined;
    const map: Record<string, T> = {};
    for (const item of listA ?? []) {
      if (shouldTakeIncoming(map[item.id], item)) map[item.id] = item;
    }
    for (const item of listB ?? []) {
      if (shouldTakeIncoming(map[item.id], item)) map[item.id] = item;
    }
    return Object.values(map);
  };

  const out: BoardPatch = {};
  const tasks = mergeList(a.tasks, b.tasks);
  const stickies = mergeList(a.stickies, b.stickies);
  const strokes = mergeList(a.strokes, b.strokes);
  const arrows = mergeList(a.arrows, b.arrows);

  if (tasks) out.tasks = tasks;
  if (stickies) out.stickies = stickies;
  if (strokes) out.strokes = strokes;
  if (arrows) out.arrows = arrows;
  return out;
}

export function countPatchItems(patch: BoardPatch): number {
  return (
    (patch.tasks?.length ?? 0) +
    (patch.stickies?.length ?? 0) +
    (patch.strokes?.length ?? 0) +
    (patch.arrows?.length ?? 0)
  );
}

function pruneMap<T extends SyncEntity>(
  map: Record<string, T>,
  cutoff: number
): Record<string, T> {
  const next: Record<string, T> = {};
  for (const [id, item] of Object.entries(map)) {
    if (item.deletedAt === null || item.deletedAt > cutoff) {
      next[id] = item;
    }
  }
  return next;
}

export function pruneOldTombstones(
  state: BoardState,
  maxAgeMs = DEFAULT_TOMBSTONE_TTL_MS,
  now = Date.now()
): BoardState {
  const cutoff = now - maxAgeMs;
  return {
    ...state,
    tasks: pruneMap(state.tasks, cutoff),
    stickies: pruneMap(state.stickies, cutoff),
    strokes: pruneMap(state.strokes, cutoff),
    arrows: pruneMap(state.arrows, cutoff),
  };
}

export function softDeleteItemWithArrows(
  state: BoardState,
  kind: 'task' | 'sticky',
  id: string,
  now = Date.now()
): BoardPatch {
  const patch: BoardPatch = {};

  if (kind === 'task' && state.tasks[id] && state.tasks[id].deletedAt === null) {
    patch.tasks = [
      {
        ...state.tasks[id],
        updatedAt: now,
        deletedAt: now,
      },
    ];
  } else if (kind === 'sticky' && state.stickies[id] && state.stickies[id].deletedAt === null) {
    patch.stickies = [
      {
        ...state.stickies[id],
        updatedAt: now,
        deletedAt: now,
      },
    ];
  }

  const affectedArrows: ArrowAnnotation[] = [];
  for (const arrow of Object.values(state.arrows)) {
    if (arrow.deletedAt !== null) continue;
    const matchesFrom = arrow.from.type === 'item' && arrow.from.itemKind === kind && arrow.from.itemId === id;
    const matchesTo = arrow.to.type === 'item' && arrow.to.itemKind === kind && arrow.to.itemId === id;
    if (matchesFrom || matchesTo) {
      affectedArrows.push({
        ...arrow,
        updatedAt: now,
        deletedAt: now,
      });
    }
  }
  if (affectedArrows.length > 0) {
    patch.arrows = affectedArrows;
  }

  return patch;
}

export function computeOrderBetween(prevOrder: number | null, nextOrder: number | null): number {
  if (prevOrder === null && nextOrder === null) return 1000;
  if (prevOrder === null && nextOrder !== null) return nextOrder - 1000;
  if (prevOrder !== null && nextOrder === null) return prevOrder + 1000;
  return (prevOrder! + nextOrder!) / 2;
}
