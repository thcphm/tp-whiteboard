import { useRef, useState } from 'react';
import { HIGHLIGHTER_INKS, MARKER_INKS } from '../../shared/defaults';
import type {
  ActiveTool,
  ArrowAnnotation,
  ArrowEndpoint,
  HighlighterInk,
  MarkerColor,
  StrokeAnnotation,
  StrokePoint,
} from '../../shared/types';
import {
  buildArrowGeometry,
  buildSmoothSvgPath,
  clientToBoardPoint,
  isPointNearArrow,
  isPointNearStroke,
  resolveArrowEndpoints,
  simplifyPoints,
  type Rect,
} from '../utils/geometry';

interface AnnotationLayerProps {
  boardWidth: number;
  boardHeight: number;
  zoom: number;
  stageRef: React.RefObject<HTMLDivElement | null>;
  itemRects: Map<string, Rect>;
  strokes: StrokeAnnotation[];
  arrows: ArrowAnnotation[];
  showInk: boolean;
  activeTool: ActiveTool;
  markerColor: MarkerColor;
  highlighterInk: HighlighterInk;
  arrowColor: MarkerColor;
  onSnapTargetChange: (key: string | null) => void;
  onAddStroke: (kind: 'highlighter' | 'marker', points: StrokePoint[]) => void;
  onEraseStroke: (id: string) => void;
  onAddArrow: (from: ArrowEndpoint, to: ArrowEndpoint) => void;
  onEraseArrow: (id: string) => void;
}

function hitTestItem(pt: StrokePoint, itemRects: Map<string, Rect>): { kind: 'task' | 'sticky'; id: string; key: string } | null {
  // Check stickies first (they sit above columns), then tasks
  for (const [key, rect] of itemRects.entries()) {
    if (!key.startsWith('sticky:')) continue;
    if (pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h) {
      return { kind: 'sticky', id: key.slice('sticky:'.length), key };
    }
  }
  for (const [key, rect] of itemRects.entries()) {
    if (!key.startsWith('task:')) continue;
    if (pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h) {
      return { kind: 'task', id: key.slice('task:'.length), key };
    }
  }
  return null;
}

export function AnnotationLayer({
  boardWidth,
  boardHeight,
  zoom,
  stageRef,
  itemRects,
  strokes,
  arrows,
  showInk,
  activeTool,
  markerColor,
  highlighterInk,
  arrowColor,
  onSnapTargetChange,
  onAddStroke,
  onEraseStroke,
  onAddArrow,
  onEraseArrow,
}: AnnotationLayerProps) {
  const [draftPoints, setDraftPoints] = useState<StrokePoint[] | null>(null);
  const [draftArrow, setDraftArrow] = useState<{
    from: ArrowEndpoint;
    toPoint: StrokePoint;
  } | null>(null);

  const drawingPointerIdRef = useRef<number | null>(null);
  const erasingRef = useRef(false);
  const erasedIdsRef = useRef<Set<string>>(new Set());

  const getBoardPoint = (e: React.PointerEvent<SVGSVGElement>): StrokePoint => {
    const rect = stageRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return clientToBoardPoint(e.clientX, e.clientY, rect, zoom);
  };

  const runEraserAt = (pt: StrokePoint) => {
    for (const s of strokes) {
      if (erasedIdsRef.current.has(s.id)) continue;
      if (isPointNearStroke(pt, s)) {
        erasedIdsRef.current.add(s.id);
        onEraseStroke(s.id);
      }
    }
    for (const a of arrows) {
      if (erasedIdsRef.current.has(a.id)) continue;
      const { x1, y1, x2, y2 } = resolveArrowEndpoints(a, itemRects);
      if (isPointNearArrow(pt, x1, y1, x2, y2)) {
        erasedIdsRef.current.add(a.id);
        onEraseArrow(a.id);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'select' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingPointerIdRef.current = e.pointerId;

    const pt = getBoardPoint(e);

    if (activeTool === 'highlighter' || activeTool === 'marker') {
      setDraftPoints([pt]);
      return;
    }

    if (activeTool === 'arrow') {
      const hit = hitTestItem(pt, itemRects);
      const from: ArrowEndpoint = hit
        ? { type: 'item', itemKind: hit.kind, itemId: hit.id, fallbackX: pt.x, fallbackY: pt.y }
        : { type: 'point', x: pt.x, y: pt.y };
      onSnapTargetChange(hit?.key ?? null);
      setDraftArrow({ from, toPoint: pt });
      return;
    }

    if (activeTool === 'eraser') {
      erasingRef.current = true;
      erasedIdsRef.current.clear();
      runEraserAt(pt);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = getBoardPoint(e);

    if (activeTool === 'arrow' && drawingPointerIdRef.current === null) {
      const hit = hitTestItem(pt, itemRects);
      onSnapTargetChange(hit?.key ?? null);
      return;
    }

    if (drawingPointerIdRef.current !== e.pointerId) return;

    if (activeTool === 'highlighter' || activeTool === 'marker') {
      setDraftPoints((prev) => (prev ? [...prev, pt] : [pt]));
      return;
    }

    if (activeTool === 'arrow') {
      const hit = hitTestItem(pt, itemRects);
      onSnapTargetChange(hit?.key ?? null);
      setDraftArrow((prev) => (prev ? { ...prev, toPoint: pt } : null));
      return;
    }

    if (activeTool === 'eraser' && erasingRef.current) {
      runEraserAt(pt);
    }
  };

  const finishInteraction = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawingPointerIdRef.current !== e.pointerId) return;
    drawingPointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const pt = getBoardPoint(e);

    if ((activeTool === 'highlighter' || activeTool === 'marker') && draftPoints) {
      const simplified = simplifyPoints([...draftPoints, pt], 3);
      if (simplified.length >= 2) {
        onAddStroke(activeTool, simplified);
      }
      setDraftPoints(null);
      return;
    }

    if (activeTool === 'arrow' && draftArrow) {
      const hitEnd = hitTestItem(pt, itemRects);
      const startRef = draftArrow.from;
      const startPt =
        startRef.type === 'point'
          ? { x: startRef.x, y: startRef.y }
          : { x: startRef.fallbackX, y: startRef.fallbackY };
      const dist = Math.hypot(pt.x - startPt.x, pt.y - startPt.y);

      const sameItem =
        startRef.type === 'item' &&
        hitEnd &&
        startRef.itemKind === hitEnd.kind &&
        startRef.itemId === hitEnd.id;

      if (dist > 18 && !sameItem) {
        const to: ArrowEndpoint = hitEnd
          ? { type: 'item', itemKind: hitEnd.kind, itemId: hitEnd.id, fallbackX: pt.x, fallbackY: pt.y }
          : { type: 'point', x: pt.x, y: pt.y };
        onAddArrow(startRef, to);
      }
      setDraftArrow(null);
      onSnapTargetChange(null);
      return;
    }

    if (activeTool === 'eraser') {
      erasingRef.current = false;
      erasedIdsRef.current.clear();
    }
  };

  const isInteractive = activeTool !== 'select';

  return (
    <svg
      className={`annotation-svg ${isInteractive ? 'interactive' : 'passthrough'}`}
      viewBox={`0 0 ${boardWidth} ${boardHeight}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishInteraction}
      onPointerCancel={finishInteraction}
      onPointerLeave={() => {
        if (drawingPointerIdRef.current === null) onSnapTargetChange(null);
      }}
    >
      {showInk && (
        <g>
          {/* Highlighter layer underneath marker ink */}
          {strokes
            .filter((s) => s.kind === 'highlighter')
            .map((stroke) => (
              <path
                key={stroke.id}
                d={buildSmoothSvgPath(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ mixBlendMode: 'multiply' }}
              />
            ))}

          {/* Dry-erase marker layer */}
          {strokes
            .filter((s) => s.kind === 'marker')
            .map((stroke) => (
              <path
                key={stroke.id}
                d={buildSmoothSvgPath(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

          {/* Smart arrows */}
          {arrows.map((arrow) => {
            const { x1, y1, x2, y2 } = resolveArrowEndpoints(arrow, itemRects);
            const { shaftPath, headPath } = buildArrowGeometry(x1, y1, x2, y2);
            const inkHex = MARKER_INKS[arrow.color]?.hex ?? MARKER_INKS.blue.hex;
            return (
              <g key={arrow.id}>
                <path
                  d={shaftPath}
                  fill="none"
                  stroke={inkHex}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
                <path
                  d={headPath}
                  fill="none"
                  stroke={inkHex}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}
        </g>
      )}

      {/* Live stroke preview */}
      {draftPoints && (activeTool === 'highlighter' || activeTool === 'marker') && (
        <path
          d={buildSmoothSvgPath(draftPoints)}
          fill="none"
          stroke={
            activeTool === 'highlighter'
              ? HIGHLIGHTER_INKS[highlighterInk].stroke
              : MARKER_INKS[markerColor].hex
          }
          strokeWidth={activeTool === 'highlighter' ? 22 : 3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={activeTool === 'highlighter' ? { mixBlendMode: 'multiply' } : undefined}
        />
      )}

      {/* Live arrow preview */}
      {draftArrow && (() => {
        const fakeArrow: ArrowAnnotation = {
          id: 'draft',
          from: draftArrow.from,
          to: { type: 'point', x: draftArrow.toPoint.x, y: draftArrow.toPoint.y },
          color: arrowColor,
          createdAt: 0,
          updatedAt: 0,
          deletedAt: null,
        };
        const { x1, y1, x2, y2 } = resolveArrowEndpoints(fakeArrow, itemRects);
        const { shaftPath, headPath } = buildArrowGeometry(x1, y1, x2, y2);
        const inkHex = MARKER_INKS[arrowColor].hex;
        return (
          <g opacity={0.82}>
            <path d={shaftPath} fill="none" stroke={inkHex} strokeWidth={3} strokeLinecap="round" />
            <path
              d={headPath}
              fill="none"
              stroke={inkHex}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      })()}
    </svg>
  );
}
