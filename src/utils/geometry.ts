import type { ArrowAnnotation, ArrowEndpoint, StrokeAnnotation, StrokePoint } from '../../shared/types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function clientToBoardPoint(
  clientX: number,
  clientY: number,
  boardRect: { left: number; top: number },
  zoom: number
): StrokePoint {
  const safeZoom = zoom > 0 ? zoom : 1;
  return {
    x: (clientX - boardRect.left) / safeZoom,
    y: (clientY - boardRect.top) / safeZoom,
  };
}

export function simplifyPoints(points: StrokePoint[], minDist = 3): StrokePoint[] {
  if (points.length <= 2) return points;
  const out: StrokePoint[] = [points[0]];
  const minDistSq = minDist * minDist;

  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const dx = points[i].x - prev.x;
    const dy = points[i].y - prev.y;
    if (dx * dx + dy * dy >= minDistSq) {
      out.push(points[i]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function buildSmoothSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${(p.y + 0.1).toFixed(1)}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function getEndpointCenter(endpoint: ArrowEndpoint, itemRects: Map<string, Rect>): StrokePoint {
  if (endpoint.type === 'point') {
    return { x: endpoint.x, y: endpoint.y };
  }
  const rect = itemRects.get(`${endpoint.itemKind}:${endpoint.itemId}`);
  if (!rect) {
    return { x: endpoint.fallbackX, y: endpoint.fallbackY };
  }
  return {
    x: rect.x + rect.w / 2,
    y: rect.y + rect.h / 2,
  };
}

function projectToRectBorder(rect: Rect, target: StrokePoint, gap = 6): StrokePoint {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;

  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: cx, y: cy };
  }

  const halfW = rect.w / 2 + gap;
  const halfH = rect.h / 2 + gap;
  const scaleX = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const scaleY = Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(scaleX, scaleY);

  return {
    x: cx + dx * t,
    y: cy + dy * t,
  };
}

export function resolveArrowEndpoints(
  arrow: ArrowAnnotation,
  itemRects: Map<string, Rect>
): { x1: number; y1: number; x2: number; y2: number } {
  const fromCenter = getEndpointCenter(arrow.from, itemRects);
  const toCenter = getEndpointCenter(arrow.to, itemRects);

  let start = fromCenter;
  let end = toCenter;

  if (arrow.from.type === 'item') {
    const rect = itemRects.get(`${arrow.from.itemKind}:${arrow.from.itemId}`);
    if (rect) start = projectToRectBorder(rect, toCenter, 6);
  }
  if (arrow.to.type === 'item') {
    const rect = itemRects.get(`${arrow.to.itemKind}:${arrow.to.itemId}`);
    if (rect) end = projectToRectBorder(rect, fromCenter, 8);
  }

  return {
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
  };
}

export function buildArrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { shaftPath: string; headPath: string; controlPoint: StrokePoint } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);

  // Gentle hand-drawn arc proportional to length, capped to keep paths clean
  const bend = dist > 60 ? Math.min(26, dist * 0.08) : 0;
  const nx = dist > 0.001 ? -dy / dist : 0;
  const ny = dist > 0.001 ? dx / dist : 0;
  const cx = (x1 + x2) / 2 + nx * bend;
  const cy = (y1 + y2) / 2 + ny * bend;

  const shaftPath =
    bend > 0
      ? `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`
      : `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;

  const angle = Math.atan2(y2 - cy, x2 - cx);
  const headLen = Math.min(16, Math.max(10, dist * 0.16));
  const spread = 0.52; // ~30 degrees
  const leftX = x2 - headLen * Math.cos(angle - spread);
  const leftY = y2 - headLen * Math.sin(angle - spread);
  const rightX = x2 - headLen * Math.cos(angle + spread);
  const rightY = y2 - headLen * Math.sin(angle + spread);

  const headPath = `M ${leftX.toFixed(1)} ${leftY.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${rightX.toFixed(1)} ${rightY.toFixed(1)}`;

  return { shaftPath, headPath, controlPoint: { x: cx, y: cy } };
}

export function distancePointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  return Math.hypot(px - projX, py - projY);
}

export function isPointNearStroke(
  pt: StrokePoint,
  stroke: StrokeAnnotation,
  threshold = 14
): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const hitRadius = threshold + stroke.width * 0.45;
  if (pts.length === 1) {
    return Math.hypot(pt.x - pts[0].x, pt.y - pts[0].y) <= hitRadius;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (distancePointToSegment(pt.x, pt.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= hitRadius) {
      return true;
    }
  }
  return false;
}

export function isPointNearArrow(
  pt: StrokePoint,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  threshold = 16
): boolean {
  const { controlPoint } = buildArrowGeometry(x1, y1, x2, y2);
  // Sample along the quadratic curve to hit-test curved arrows accurately
  let prevX = x1;
  let prevY = y1;
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const curX = inv * inv * x1 + 2 * inv * t * controlPoint.x + t * t * x2;
    const curY = inv * inv * y1 + 2 * inv * t * controlPoint.y + t * t * y2;
    if (distancePointToSegment(pt.x, pt.y, prevX, prevY, curX, curY) <= threshold) {
      return true;
    }
    prevX = curX;
    prevY = curY;
  }
  return false;
}
