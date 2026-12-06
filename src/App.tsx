import { useEffect, useMemo, useState } from 'react';
import { LayoutGrid, ListTodo } from 'lucide-react';
import { ConnectPhoneModal } from './components/ConnectPhoneModal';
import { MobileListView } from './components/MobileListView';
import { TopBar } from './components/TopBar';
import { WhiteboardCanvas } from './components/WhiteboardCanvas';
import { useBoardStore } from './store/useBoardStore';

export function App() {
  const store = useBoardStore();
  const [zoom, setZoom] = useState(0.86);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [connectOpen, setConnectOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [mobileMode, setMobileMode] = useState<'list' | 'board'>('list');

  const isDesktopApp = Boolean(window.bangTrangDesktop);

  useEffect(() => {
    const onResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const unsub = window.bangTrangDesktop?.onOpenConnectModal(() => {
      setConnectOpen(true);
    });
    return () => unsub?.();
  }, []);

  // Global keyboard shortcuts for whiteboard tools & Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isEditingText) {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isEditingText) {
        e.preventDefault();
        store.redo();
        return;
      }

      if (isEditingText || e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key.toLowerCase()) {
        case 'v':
          store.setActiveTool('select');
          break;
        case 'h':
          store.setActiveTool('highlighter');
          break;
        case 'p':
          store.setActiveTool('marker');
          break;
        case 'a':
          store.setActiveTool('arrow');
          break;
        case 'e':
          store.setActiveTool('eraser');
          break;
        case 'escape':
          store.setActiveTool('select');
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  const liveTasks = useMemo(
    () => Object.values(store.board.tasks).filter((t) => t.deletedAt === null),
    [store.board.tasks]
  );
  const liveStickies = useMemo(
    () => Object.values(store.board.stickies).filter((s) => s.deletedAt === null),
    [store.board.stickies]
  );
  const liveStrokes = useMemo(
    () => Object.values(store.board.strokes).filter((s) => s.deletedAt === null),
    [store.board.strokes]
  );
  const liveArrows = useMemo(
    () => Object.values(store.board.arrows).filter((a) => a.deletedAt === null),
    [store.board.arrows]
  );

  const showMobileList = isMobileViewport && mobileMode === 'list';

  return (
    <div className="app-shell">
      <TopBar
        searchQuery={store.searchQuery}
        onSearchChange={store.setSearchQuery}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onUndo={store.undo}
        onRedo={store.redo}
        showInk={store.showInk}
        onToggleInk={() => store.setShowInk((v) => !v)}
        zoom={zoom}
        onZoomIn={() => setZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(2))))}
        onZoomOut={() => setZoom((z) => Math.max(0.38, Number((z - 0.1).toFixed(2))))}
        onFitBoard={() => setFitTrigger((n) => n + 1)}
        syncStatus={store.syncStatus}
        pendingCount={store.pendingCount}
        connectedDevices={store.connectedDevices}
        isDesktop={isDesktopApp}
        isMobileLayout={isMobileViewport}
        onOpenConnectModal={() => setConnectOpen(true)}
      />

      {showMobileList ? (
        <MobileListView
          tasks={liveTasks}
          stickies={liveStickies}
          syncStatus={store.syncStatus}
          onAddTask={(zone, text) => store.addTask(zone, text)}
          onToggleTask={store.toggleTask}
          onUpdateTaskText={(id, text) => store.updateTask(id, { text })}
          onCycleHighlight={store.cycleTaskHighlight}
          onMoveTaskZone={(id, zone) => {
            const countInZone = liveTasks.filter((t) => t.zone === zone).length;
            store.moveTask(id, zone, countInZone);
          }}
          onDeleteTask={store.deleteTask}
          onClearCompleted={store.clearCompleted}
          onAddSticky={(text) => store.addSticky({ text })}
          onUpdateStickyText={(id, text) => store.updateSticky(id, { text })}
          onChangeStickyColor={(id, color) => store.updateSticky(id, { color })}
          onPromoteStickyToDaily={store.promoteStickyToDaily}
          onDeleteSticky={store.deleteSticky}
        />
      ) : (
        <WhiteboardCanvas
          tasks={liveTasks}
          stickies={liveStickies}
          strokes={liveStrokes}
          arrows={liveArrows}
          searchQuery={store.searchQuery}
          showInk={store.showInk}
          activeTool={store.activeTool}
          onSelectTool={store.setActiveTool}
          markerColor={store.markerColor}
          onSelectMarkerColor={store.setMarkerColor}
          highlighterInk={store.highlighterInk}
          onSelectHighlighterInk={store.setHighlighterInk}
          arrowColor={store.arrowColor}
          onSelectArrowColor={store.setArrowColor}
          zoom={zoom}
          onZoomChange={setZoom}
          fitTrigger={fitTrigger}
          onAddTask={(zone, text) => store.addTask(zone, text)}
          onToggleTask={store.toggleTask}
          onUpdateTaskText={(id, text) => store.updateTask(id, { text })}
          onCycleTaskHighlight={store.cycleTaskHighlight}
          onCycleTaskDot={store.cycleTaskDot}
          onMoveTask={store.moveTask}
          onDeleteTask={store.deleteTask}
          onClearCompleted={store.clearCompleted}
          onAddSticky={() => store.addSticky()}
          onUpdateStickyText={(id, text) => store.updateSticky(id, { text })}
          onUpdateStickyPos={(id, x, y) => store.updateSticky(id, { x, y })}
          onChangeStickyColor={(id, color) => store.updateSticky(id, { color })}
          onPromoteStickyToDaily={store.promoteStickyToDaily}
          onDeleteSticky={store.deleteSticky}
          onAddStroke={store.addStroke}
          onEraseStroke={store.eraseStroke}
          onAddArrow={store.addArrow}
          onEraseArrow={store.eraseArrow}
          onClearAllInk={store.clearAllInk}
        />
      )}

      {isMobileViewport && (
        <div className="mobile-mode-switcher" role="navigation" aria-label="Chuyển chế độ xem">
          <button
            type="button"
            className={`mode-pill-btn ${mobileMode === 'list' ? 'active' : ''}`}
            onClick={() => setMobileMode('list')}
          >
            <ListTodo size={15} />
            <span>Danh sách</span>
          </button>
          <button
            type="button"
            className={`mode-pill-btn ${mobileMode === 'board' ? 'active' : ''}`}
            onClick={() => {
              setMobileMode('board');
              setFitTrigger((n) => n + 1);
            }}
          >
            <LayoutGrid size={15} />
            <span>Mặt bảng</span>
          </button>
        </div>
      )}

      <ConnectPhoneModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        onTokenRotated={(newToken) => void store.reconnectWithToken(newToken)}
      />
    </div>
  );
}
