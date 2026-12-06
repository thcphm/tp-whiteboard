import { describe, expect, it } from 'vitest';
import {
  buildArrowGeometry,
  buildSmoothSvgPath,
  clientToBoardPoint,
  isPointNearArrow,
  isPointNearStroke,
  resolveArrowEndpoints,
  simplifyPoints,
  type Rect,
} from '../src/utils/geometry';
import { generateId } from '../src/utils/id';
import type { ArrowAnnotation, StrokeAnnotation } from '../shared/types';

describe('geometry and id utilities', () => {
  it('generates non-empty unique IDs safely', () => {
    const a = generateId();
    const b = generateId();
    expect(a.length).toBeGreaterThan(8);
    expect(a).not.toBe(b);
  });

  it('converts client pointer coordinates to logical board coordinates', () => {
    const pt = clientToBoardPoint(250, 170, { left: 100, top: 50 }, 0.5);
    expect(pt.x).toBe(300);
    expect(pt.y).toBe(240);
  });

  it('simplifies dense points while preserving endpoints and builds smooth SVG path', () => {
    const raw = [
      { x: 0, y: 0 },
      { x: 1, y: 0.5 },
      { x: 2, y: 1 },
      { x: 20, y: 10 },
      { x: 45, y: 30 },
    ];
    const simple = simplifyPoints(raw, 5);
    expect(simple.length).toBe(3);
    expect(simple[0]).toEqual({ x: 0, y: 0 });
    expect(simple[2]).toEqual({ x: 45, y: 30 });

    const path = buildSmoothSvgPath(simple);
    expect(path.startsWith('M 0.0 0.0')).toBe(true);
    expect(path).toContain('Q 20.0 10.0');
  });

  it('resolves smart arrow endpoints to card borders and falls back cleanly', () => {
    const arrow: ArrowAnnotation = {
      id: 'a1',
      from: { type: 'item', itemKind: 'sticky', itemId: 's1', fallbackX: 500, fallbackY: 100 },
      to: { type: 'item', itemKind: 'task', itemId: 't1', fallbackX: 100, fallbackY: 100 },
      color: 'blue',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    const rects = new Map<string, Rect>([
      ['sticky:s1', { x: 400, y: 80, w: 200, h: 120 }],
      ['task:t1', { x: 40, y: 100, w: 200, h: 80 }],
    ]);

    const resolved = resolveArrowEndpoints(arrow, rects);
    // Sticky left border is at x=400, with 6px gap -> ~394
    expect(resolved.x1).toBeLessThan(400);
    // Task right border is at x=240, with 8px gap -> ~248
    expect(resolved.x2).toBeGreaterThan(240);

    const fallbackResolved = resolveArrowEndpoints(arrow, new Map());
    expect(fallbackResolved).toEqual({ x1: 500, y1: 100, x2: 100, y2: 100 });
  });

  it('detects eraser hits near strokes and curved arrows', () => {
    const stroke: StrokeAnnotation = {
      id: 'st1',
      kind: 'marker',
      color: '#24292F',
      width: 4,
      points: [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    expect(isPointNearStroke({ x: 150, y: 105 }, stroke)).toBe(true);
    expect(isPointNearStroke({ x: 150, y: 180 }, stroke)).toBe(false);

    const geom = buildArrowGeometry(100, 100, 300, 100);
    expect(geom.headPath).toContain('L 300.0 100.0');
    expect(isPointNearArrow(geom.controlPoint, 100, 100, 300, 100)).toBe(true);
    expect(isPointNearArrow({ x: 200, y: 260 }, 100, 100, 300, 100)).toBe(false);
  });
});
