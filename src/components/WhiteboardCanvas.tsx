import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BOARD_MIN_HEIGHT, BOARD_WIDTH, HIGHLIGHTER_INKS, ZONE_BOUNDS } from '../../shared/defaults';
import type {
  ActiveTool,
  ArrowAnnotation,
  ArrowEndpoint,
  HighlighterInk,
  MarkerColor,
  StickyColor,
  StickyNote as StickyNoteType,
  StrokeAnnotation,
  StrokePoint,
  TaskCard as TaskCardType,
  TaskZone,
} from '../../shared/types';
import { type Rect } from '../utils/geometry';
import { AnnotationLayer } from './AnnotationLayer';
import { MarkerTray } from './MarkerTray';
import { StickyNote } from './StickyNote';
import { TaskColumn } from './TaskColumn';

interface WhiteboardCanvasProps {
  tasks: TaskCardType[];
  stickies: StickyNoteType[];
  strokes: StrokeAnnotation[];
  arrows: ArrowAnnotation[];
  searchQuery: string;
  showInk: boolean;
  activeTool: ActiveTool;
  onSelectTool: (tool: ActiveTool) => void;
  markerColor: MarkerColor;
  onSelectMarkerColor: (c: MarkerColor) => void;
  highlighterInk: HighlighterInk;
  onSelectHighlighterInk: (ink: HighlighterInk) => void;
  arrowColor: MarkerColor;
  onSelectArrowColor: (c: MarkerColor) => void;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  fitTrigger: number;
  onAddTask: (zone: TaskZone, text: string) => void;
  onToggleTask: (id: string) => void;
  onUpdateTaskText: (id: string, text: string) => void;
  onCycleTaskHighlight: (id: string) => void;
  onCycleTaskDot: (id: string) => void;
  onMoveTask: (taskId: string, targetZone: TaskZone, targetIndex: number) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: (zone: TaskZone) => void;
  onAddSticky: () => void;
  onUpdateStickyText: (id: string, text: string) => void;
  onUpdateStickyPos: (id: string, x: number, y: number) => void;
  onChangeStickyColor: (id: string, color: StickyColor) => void;
  onPromoteStickyToDaily: (id: string) => void;
  onDeleteSticky: (id: string) => void;
  onAddStroke: (kind: 'highlighter' | 'marker', points: StrokePoint[]) => void;
  onEraseStroke: (id: string) => void;
  onAddArrow: (from: ArrowEndpoint, to: ArrowEndpoint) => void;
  onEraseArrow: (id: string) => void;
  onClearAllInk: () => void;
}

interface TaskDragSession {
  task: TaskCardType;
  width: number;
  offsetX: number;
  offsetY: number;
  clientX: number;
  clientY: number;
}

interface StickyDragSession {
  id: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  curX: number;
  curY: number;
}

export function WhiteboardCanvas(props: WhiteboardCanvasProps) {
  const {
    tasks,
    stickies,
    strokes,
    arrows,
    searchQuery,
    showInk,
    activeTool,
    onSelectTool,
    markerColor,
    onSelectMarkerColor,
    highlighterInk,
    onSelectHighlighterInk,
    arrowColor,
    onSelectArrowColor,
    zoom,
    onZoomChange,
    fitTrigger,
    onAddTask,
    onToggleTask,
    onUpdateTaskText,
    onCycleTaskHighlight,
    onCycleTaskDot,
    onMoveTask,
    onDeleteTask,
    onClearCompleted,
    onAddSticky,
    onUpdateStickyText,
    onUpdateStickyPos,
    onChangeStickyColor,
    onPromoteStickyToDaily,
    onDeleteSticky,
    onAddStroke,
    onEraseStroke,
    onAddArrow,
    onEraseArrow,
    onClearAllInk,
  } = props;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 16, y: 12 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [boardHeight, setBoardHeight] = useState(BOARD_MIN_HEIGHT);
  const [itemRects, setItemRects] = useState<Map<string, Rect>>(() => new Map());
  const [snapTargetKey, setSnapTargetKey] = useState<string | null>(null);

  const [taskDrag, setTaskDrag] = useState<TaskDragSession | null>(null);
  const [dropTarget, setDropTarget] = useState<{ zone: TaskZone; index: number } | null>(null);
  const [stickyDrag, setStickyDrag] = useState<StickyDragSession | null>(null);

  const panStartRef = useRef<{ clientX: number; clientY: number; origX: number; origY: number } | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null>(
    null
  );

  // Group tasks by zone cleanly
  const tasksByZone = useMemo(() => {
    const map: Record<TaskZone, TaskCardType[]> = { daily: [], weekly: [], monthly: [] };
    for (const t of tasks) {
      map[t.zone].push(t);
    }
    map.daily.sort((a, b) => a.order - b.order);
    map.weekly.sort((a, b) => a.order - b.order);
    map.monthly.sort((a, b) => a.order - b.order);
    return map;
  }, [tasks]);

  // Fit full 1600px board width into desktop viewport when requested or initially
  const fitBoard = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    if (rect.width <= 0) return;
    const targetZoom = Math.min(1.05, Math.max(0.42, (rect.width - 28) / BOARD_WIDTH));
    const centeredX = Math.max(10, (rect.width - BOARD_WIDTH * targetZoom) / 2);
    onZoomChange(Number(targetZoom.toFixed(3)));
    setPan({ x: centeredX, y: 12 });
  }, [onZoomChange]);

  useEffect(() => {
    fitBoard();
  }, [fitTrigger, fitBoard]);

  // Space-to-pan keyboard listener (ignored inside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Measure all task & sticky items in logical board coordinates + auto-expand board height
  const measureBoardItems = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const safeZoom = zoom > 0 ? zoom : 1;

    const vpHeight = viewportRef.current?.getBoundingClientRect().height ?? 0;
    const minStageHeight = Math.max(BOARD_MIN_HEIGHT, Math.ceil((vpHeight - 24) / safeZoom));

    const nextMap = new Map<string, Rect>();
    let maxBottom = minStageHeight;

    const items = stage.querySelectorAll<HTMLElement>('[data-board-item]');
    for (const el of items) {
      const key = el.dataset.boardItem;
      if (!key) continue;
      const r = el.getBoundingClientRect();
      const x = (r.left - stageRect.left) / safeZoom;
      const y = (r.top - stageRect.top) / safeZoom;
      const w = r.width / safeZoom;
      const h = r.height / safeZoom;
      nextMap.set(key, { x, y, w, h });
      maxBottom = Math.max(maxBottom, y + h + 180);
    }

    const cols = stage.querySelectorAll<HTMLElement>('.board-column');
    for (const col of cols) {
      const r = col.getBoundingClientRect();
      const bottom = (r.bottom - stageRect.top) / safeZoom;
      maxBottom = Math.max(maxBottom, bottom + 140);
    }

    for (const s of strokes) {
      for (const p of s.points) {
        maxBottom = Math.max(maxBottom, p.y + 160);
      }
    }

    setBoardHeight(Math.ceil(maxBottom));
    setItemRects(nextMap);
  }, [strokes, zoom]);

  useLayoutEffect(() => {
    measureBoardItems();
  }, [measureBoardItems, tasks, stickies, stickyDrag, arrows]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureBoardItems();
    });
    ro.observe(stage);
    const items = stage.querySelectorAll<HTMLElement>('.board-column, .sticky-note');
    items.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [measureBoardItems, tasks.length, stickies.length]);

  // Task Drag-and-Drop Pointer Lifecycle
  const computeDropTarget = useCallback(
    (clientX: number, clientY: number, draggedId: string): { zone: TaskZone; index: number } | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const stageRect = stage.getBoundingClientRect();
      const boardX = (clientX - stageRect.left) / zoom;

      const zones: TaskZone[] = ['daily', 'weekly', 'monthly'];
      let targetZone: TaskZone | null = null;
      for (const z of zones) {
        const b = ZONE_BOUNDS[z];
        if (boardX >= b.x - 24 && boardX <= b.x + b.w + 24) {
          targetZone = z;
          break;
        }
      }
      if (!targetZone) return null;

      const colList = stage.querySelector<HTMLElement>(`[data-task-list="${targetZone}"]`);
      if (!colList) return { zone: targetZone, index: 0 };

      const siblings = tasksByZone[targetZone].filter((t) => t.id !== draggedId);
      let insertIndex = siblings.length;

      for (let i = 0; i < siblings.length; i++) {
        const cardEl = stage.querySelector<HTMLElement>(`[data-board-item="task:${siblings[i].id}"]`);
        if (!cardEl) continue;
        const r = cardEl.getBoundingClientRect();
        const midY = r.top + r.height / 2;
        if (clientY < midY) {
          insertIndex = i;
          break;
        }
      }

      return { zone: targetZone, index: insertIndex };
    },
    [tasksByZone, zoom]
  );

  const handleStartTaskDrag = (task: TaskCardType, e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool !== 'select' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const cardEl = (e.currentTarget.closest('.task-card') as HTMLElement | null);
    const rect = cardEl?.getBoundingClientRect();

    setTaskDrag({
      task,
      width: rect ? rect.width : 340,
      offsetX: rect ? e.clientX - rect.left : 20,
      offsetY: rect ? e.clientY - rect.top : 16,
      clientX: e.clientX,
      clientY: e.clientY,
    });
    setDropTarget(computeDropTarget(e.clientX, e.clientY, task.id));
  };

  useEffect(() => {
    if (!taskDrag) return;

    const onMove = (e: PointerEvent) => {
      setTaskDrag((prev) => (prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null));
      setDropTarget(computeDropTarget(e.clientX, e.clientY, taskDrag.task.id));
    };

    const onUp = (e: PointerEvent) => {
      const target = computeDropTarget(e.clientX, e.clientY, taskDrag.task.id);
      if (target) {
        onMoveTask(taskDrag.task.id, target.zone, target.index);
      }
      setTaskDrag(null);
      setDropTarget(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [taskDrag, computeDropTarget, onMoveTask]);

  // Sticky Drag Lifecycle
  const handleStartStickyDrag = (sticky: StickyNoteType, e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool !== 'select' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setStickyDrag({
      id: sticky.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: sticky.x,
      origY: sticky.y,
      curX: sticky.x,
      curY: sticky.y,
    });
  };

  useEffect(() => {
    if (!stickyDrag) return;
    const onMove = (e: PointerEvent) => {
      const dx = (e.clientX - stickyDrag.startClientX) / zoom;
      const dy = (e.clientY - stickyDrag.startClientY) / zoom;
      const nextX = Math.max(16, Math.min(BOARD_WIDTH - 260, Math.round(stickyDrag.origX + dx)));
      const nextY = Math.max(60, Math.round(stickyDrag.origY + dy));
      setStickyDrag((prev) => (prev ? { ...prev, curX: nextX, curY: nextY } : null));
    };
    const onUp = (e: PointerEvent) => {
      const dx = (e.clientX - stickyDrag.startClientX) / zoom;
      const dy = (e.clientY - stickyDrag.startClientY) / zoom;
      const finalX = Math.max(16, Math.min(BOARD_WIDTH - 260, Math.round(stickyDrag.origX + dx)));
      const finalY = Math.max(60, Math.round(stickyDrag.origY + dy));
      if (finalX !== stickyDrag.origX || finalY !== stickyDrag.origY) {
        onUpdateStickyPos(stickyDrag.id, finalX, finalY);
      }
      setStickyDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [stickyDrag, zoom, onUpdateStickyPos]);

  // Viewport Pan & Pinch-Zoom
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchRef.current = {
          dist,
          zoom,
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
          panX: pan.x,
          panY: pan.y,
        };
        panStartRef.current = null;
        return;
      }
    }

    const isMiddle = e.button === 1;
    const isPanBackground =
      e.button === 0 &&
      activeTool === 'select' &&
      (spacePressed ||
        e.target === viewportRef.current ||
        e.target === stageRef.current ||
        (e.target as HTMLElement).classList.contains('column-divider'));

    if (!isMiddle && !isPanBackground) return;
    e.preventDefault();
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && pinchRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const scale = newDist / Math.max(10, pinchRef.current.dist);
        const nextZoom = Math.min(1.8, Math.max(0.35, pinchRef.current.zoom * scale));
        const ratio = nextZoom / pinchRef.current.zoom;
        const vpRect = viewportRef.current?.getBoundingClientRect();
        const originX = vpRect ? pinchRef.current.midX - vpRect.left : 0;
        const originY = vpRect ? pinchRef.current.midY - vpRect.top : 0;
        setPan({
          x: originX - (originX - pinchRef.current.panX) * ratio + (midX - pinchRef.current.midX),
          y: originY - (originY - pinchRef.current.panY) * ratio + (midY - pinchRef.current.midY),
        });
        onZoomChange(Number(nextZoom.toFixed(3)));
        return;
      }
    }

    if (!panStartRef.current) return;
    setPan({
      x: panStartRef.current.origX + (e.clientX - panStartRef.current.clientX),
      y: panStartRef.current.origY + (e.clientY - panStartRef.current.clientY),
    });
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchRef.current = null;
      }
    }
    if (panStartRef.current) {
      panStartRef.current = null;
      setIsPanning(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.min(1.8, Math.max(0.38, zoom * factor));
      const ratio = nextZoom / zoom;
      setPan((p) => ({
        x: mouseX - (mouseX - p.x) * ratio,
        y: mouseY - (mouseY - p.y) * ratio,
      }));
      onZoomChange(Number(nextZoom.toFixed(3)));
      return;
    }

    // Natural vertical / horizontal scroll pan on the porcelain board
    setPan((p) => ({
      x: p.x - e.deltaX,
      y: Math.min(40, p.y - e.deltaY),
    }));
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const viewportCursorClass = isPanning
    ? 'cursor-panning'
    : spacePressed
    ? 'cursor-pan'
    : activeTool === 'eraser'
    ? 'cursor-eraser'
    : activeTool !== 'select'
    ? 'cursor-draw'
    : '';

  return (
    <div
      ref={viewportRef}
      className={`board-viewport ${viewportCursorClass}`}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerUp}
      onPointerCancel={handleViewportPointerUp}
      onWheel={handleWheel}
    >
      <div
        ref={stageRef}
        className="board-stage"
        style={{
          width: BOARD_WIDTH,
          height: boardHeight,
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
        }}
      >
        {/* Subtle vertical dry-erase dashed dividers */}
        <div className="column-divider" style={{ left: 400 }} />
        <div className="column-divider" style={{ left: 784 }} />
        <div className="column-divider" style={{ left: 1172 }} />

        {/* 3 Task Columns */}
        {(['daily', 'weekly', 'monthly'] as TaskZone[]).map((zone) => (
          <TaskColumn
            key={zone}
            zone={zone}
            tasks={tasksByZone[zone]}
            searchQuery={searchQuery}
            draggingTaskId={taskDrag?.task.id ?? null}
            dropTarget={dropTarget}
            snapTargetKey={snapTargetKey}
            onAddTask={onAddTask}
            onToggleTask={onToggleTask}
            onUpdateTaskText={onUpdateTaskText}
            onCycleHighlight={onCycleTaskHighlight}
            onCycleDot={onCycleTaskDot}
            onQuickMoveZone={(id, targetZone) =>
              onMoveTask(id, targetZone, tasksByZone[targetZone].length)
            }
            onDeleteTask={onDeleteTask}
            onClearCompleted={onClearCompleted}
            onStartDrag={handleStartTaskDrag}
          />
        ))}

        {/* Free Notes Zone Header */}
        <div className="notes-zone-header" style={{ left: ZONE_BOUNDS.notes.x, width: ZONE_BOUNDS.notes.w }}>
          <div className="column-title-row">
            <h2 className="column-title">{ZONE_BOUNDS.notes.title}</h2>
            <span className="column-count">{stickies.length}</span>
          </div>
          <svg className="column-underline" viewBox="0 0 110 8" fill="none" aria-hidden="true">
            <path
              d="M2 5.2C28 2.4 74 2.4 108 4.8"
              stroke={ZONE_BOUNDS.notes.accent}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>
          <p className="column-subtitle">{ZONE_BOUNDS.notes.subtitle}</p>
        </div>

        {/* Sticky Notes */}
        {stickies.map((sticky) => {
          const effectiveSticky =
            stickyDrag && stickyDrag.id === sticky.id
              ? { ...sticky, x: stickyDrag.curX, y: stickyDrag.curY }
              : sticky;
          const isMatch =
            !normalizedQuery || effectiveSticky.text.toLowerCase().includes(normalizedQuery);
          return (
            <StickyNote
              key={sticky.id}
              sticky={effectiveSticky}
              dimmed={!isMatch}
              isDragging={stickyDrag?.id === sticky.id}
              isSnapTarget={snapTargetKey === `sticky:${sticky.id}`}
              onStartDrag={handleStartStickyDrag}
              onUpdateText={onUpdateStickyText}
              onChangeColor={onChangeStickyColor}
              onPromoteToDaily={onPromoteStickyToDaily}
              onDelete={onDeleteSticky}
            />
          );
        })}

        {/* Whiteboard Ink & Smart Arrows Overlay */}
        <AnnotationLayer
          boardWidth={BOARD_WIDTH}
          boardHeight={boardHeight}
          zoom={zoom}
          stageRef={stageRef}
          itemRects={itemRects}
          strokes={strokes}
          arrows={arrows}
          showInk={showInk}
          activeTool={activeTool}
          markerColor={markerColor}
          highlighterInk={highlighterInk}
          arrowColor={arrowColor}
          onSnapTargetChange={setSnapTargetKey}
          onAddStroke={onAddStroke}
          onEraseStroke={onEraseStroke}
          onAddArrow={onAddArrow}
          onEraseArrow={onEraseArrow}
        />
      </div>

      {/* Floating Task Drag Ghost */}
      {taskDrag && (
        <div
          className="task-card task-drag-ghost"
          style={{
            width: taskDrag.width * zoom,
            left: taskDrag.clientX - taskDrag.offsetX,
            top: taskDrag.clientY - taskDrag.offsetY,
            backgroundColor:
              taskDrag.task.highlight !== 'none'
                ? HIGHLIGHTER_INKS[taskDrag.task.highlight as HighlighterInk].cardBg
                : '#FFFFFF',
          }}
        >
          <div className="task-text-display">{taskDrag.task.text}</div>
        </div>
      )}

      {/* Floating Brushed Aluminum Marker Tray */}
      <MarkerTray
        activeTool={activeTool}
        onSelectTool={onSelectTool}
        markerColor={markerColor}
        onSelectMarkerColor={onSelectMarkerColor}
        highlighterInk={highlighterInk}
        onSelectHighlighterInk={onSelectHighlighterInk}
        arrowColor={arrowColor}
        onSelectArrowColor={onSelectArrowColor}
        onAddSticky={onAddSticky}
        hasAnyInk={strokes.length > 0 || arrows.length > 0}
        onClearAllInk={onClearAllInk}
      />
    </div>
  );
}
