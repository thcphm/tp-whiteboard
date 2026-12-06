import { describe, expect, it } from 'vitest';
import {
  applyBoardPatch,
  computeOrderBetween,
  mergeBoardState,
  mergePatches,
  pruneOldTombstones,
  softDeleteItemWithArrows,
} from '../shared/merge';
import type { BoardState, StickyNote, TaskCard } from '../shared/types';

function emptyBoard(lastModified = 100): BoardState {
  return {
    version: 1,
    tasks: {},
    stickies: {},
    strokes: {},
    arrows: {},
    lastModified,
  };
}

function makeTask(id: string, overrides: Partial<TaskCard> = {}): TaskCard {
  return {
    id,
    zone: 'daily',
    order: 1000,
    text: 'Việc mẫu',
    completed: false,
    highlight: 'none',
    dot: 'none',
    createdAt: 100,
    updatedAt: 100,
    deletedAt: null,
    ...overrides,
  };
}

function makeSticky(id: string, overrides: Partial<StickyNote> = {}): StickyNote {
  return {
    id,
    x: 1200,
    y: 120,
    width: 240,
    text: 'Ghi chú',
    color: 'butter',
    rotation: 0,
    createdAt: 100,
    updatedAt: 100,
    deletedAt: null,
    ...overrides,
  };
}

describe('merge engine', () => {
  it('merges offline edits across different items without losing either side', () => {
    const desktop = emptyBoard(200);
    desktop.tasks['t1'] = makeTask('t1', { text: 'Sửa trên PC', updatedAt: 200 });

    const phone = emptyBoard(250);
    phone.tasks['t2'] = makeTask('t2', { zone: 'weekly', text: 'Thêm trên điện thoại', updatedAt: 250 });
    phone.stickies['s1'] = makeSticky('s1', { updatedAt: 250 });

    const merged = mergeBoardState(desktop, phone);
    expect(merged.tasks['t1']?.text).toBe('Sửa trên PC');
    expect(merged.tasks['t2']?.text).toBe('Thêm trên điện thoại');
    expect(merged.stickies['s1']?.text).toBe('Ghi chú');
    expect(merged.lastModified).toBe(250);
  });

  it('prevents tombstone resurrection when offline delete is newer or equal', () => {
    const desktop = emptyBoard(300);
    desktop.tasks['t1'] = makeTask('t1', { text: 'Bản cũ', updatedAt: 200, deletedAt: null });

    const phone = emptyBoard(300);
    phone.tasks['t1'] = makeTask('t1', { text: 'Bản cũ', updatedAt: 300, deletedAt: 300 });

    const merged1 = mergeBoardState(desktop, phone);
    const merged2 = mergeBoardState(phone, desktop);
    expect(merged1.tasks['t1']?.deletedAt).toBe(300);
    expect(merged2.tasks['t1']?.deletedAt).toBe(300);

    // Equal timestamp tie-breaker: tombstone wins
    const sameTsEdit = emptyBoard(300);
    sameTsEdit.tasks['t1'] = makeTask('t1', { updatedAt: 300, deletedAt: null });
    const mergedTie = mergeBoardState(sameTsEdit, phone);
    expect(mergedTie.tasks['t1']?.deletedAt).toBe(300);
  });

  it('resolves concurrent edits to the same task by newer updatedAt', () => {
    const local = emptyBoard(200);
    local.tasks['t1'] = makeTask('t1', { text: 'Cũ hơn', updatedAt: 200 });

    const res = applyBoardPatch(local, {
      tasks: [
        makeTask('t1', { text: 'Mới hơn', updatedAt: 350 }),
        makeTask('t2', { text: 'Cũ bị bỏ qua', updatedAt: 50 }),
      ],
    });
    expect(res.changed).toBe(true);
    expect(res.nextState.tasks['t1']?.text).toBe('Mới hơn');

    const olderIgnored = applyBoardPatch(res.nextState, {
      tasks: [makeTask('t1', { text: 'Ghi đè cũ', updatedAt: 310 })],
    });
    expect(olderIgnored.changed).toBe(false);
    expect(olderIgnored.nextState.tasks['t1']?.text).toBe('Mới hơn');
  });

  it('soft-deletes anchored arrows when deleting a task or sticky', () => {
    const board = emptyBoard(100);
    board.tasks['t1'] = makeTask('t1');
    board.stickies['s1'] = makeSticky('s1');
    board.arrows['a1'] = {
      id: 'a1',
      from: { type: 'item', itemKind: 'sticky', itemId: 's1', fallbackX: 1200, fallbackY: 120 },
      to: { type: 'item', itemKind: 'task', itemId: 't1', fallbackX: 200, fallbackY: 200 },
      color: 'blue',
      createdAt: 100,
      updatedAt: 100,
      deletedAt: null,
    };
    board.arrows['a2'] = {
      id: 'a2',
      from: { type: 'point', x: 50, y: 50 },
      to: { type: 'point', x: 150, y: 150 },
      color: 'red',
      createdAt: 100,
      updatedAt: 100,
      deletedAt: null,
    };

    const patch = softDeleteItemWithArrows(board, 'task', 't1', 500);
    const { nextState } = applyBoardPatch(board, patch);
    expect(nextState.tasks['t1']?.deletedAt).toBe(500);
    expect(nextState.arrows['a1']?.deletedAt).toBe(500);
    expect(nextState.arrows['a2']?.deletedAt).toBeNull();
  });

  it('prunes expired tombstones while keeping recent tombstones and live items', () => {
    const now = 100_000_000;
    const board = emptyBoard(now);
    board.tasks['live'] = makeTask('live', { updatedAt: 1000, deletedAt: null });
    board.tasks['recent-del'] = makeTask('recent-del', { updatedAt: now - 1000, deletedAt: now - 1000 });
    board.tasks['old-del'] = makeTask('old-del', { updatedAt: 1000, deletedAt: 1000 });

    const pruned = pruneOldTombstones(board, 60_000, now);
    expect(pruned.tasks['live']).toBeDefined();
    expect(pruned.tasks['recent-del']).toBeDefined();
    expect(pruned.tasks['old-del']).toBeUndefined();
  });

  it('merges queued patches and computes fractional order cleanly', () => {
    const p1 = { tasks: [makeTask('t1', { text: 'V1', updatedAt: 100 })] };
    const p2 = { tasks: [makeTask('t1', { text: 'V2', updatedAt: 200 })] };
    const merged = mergePatches(p1, p2);
    expect(merged.tasks).toHaveLength(1);
    expect(merged.tasks?.[0].text).toBe('V2');

    expect(computeOrderBetween(null, null)).toBe(1000);
    expect(computeOrderBetween(null, 1000)).toBe(0);
    expect(computeOrderBetween(1000, null)).toBe(2000);
    expect(computeOrderBetween(1000, 2000)).toBe(1500);
  });
});
