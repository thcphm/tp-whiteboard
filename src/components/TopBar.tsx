import { Eye, EyeOff, Maximize2, QrCode, Redo2, Search, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { SyncStatus } from '../sync/syncClient';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  showInk: boolean;
  onToggleInk: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitBoard: () => void;
  syncStatus: SyncStatus;
  pendingCount: number;
  connectedDevices: number;
  isDesktop: boolean;
  isMobileLayout: boolean;
  onOpenConnectModal: () => void;
}

function getSyncLabel(status: SyncStatus, pendingCount: number): string {
  if (status === 'synced') return 'Đã đồng bộ';
  if (status === 'syncing') return 'Đang đồng bộ...';
  if (status === 'auth_error') return 'Cần quét lại mã QR';
  if (pendingCount > 0) return `Ngoại tuyến (${pendingCount} chờ)`;
  return 'Ngoại tuyến';
}

export function TopBar({
  searchQuery,
  onSearchChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  showInk,
  onToggleInk,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitBoard,
  syncStatus,
  pendingCount,
  connectedDevices,
  isDesktop,
  isMobileLayout,
  onOpenConnectModal,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <img src="/icons/icon.svg" alt="" className="brand-icon" />
          <span className="brand-title">TP Whiteboard</span>
        </div>

        <div className="search-wrap">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            className="search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm nhanh việc, ghi chú..."
            aria-label="Tìm nhanh việc hoặc ghi chú"
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Xóa tìm kiếm"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="topbar-right">
        <div className="bar-group">
          <button
            type="button"
            className="icon-btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="Hoàn tác (Ctrl+Z)"
            aria-label="Hoàn tác"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onRedo}
            disabled={!canRedo}
            title="Làm lại (Ctrl+Y)"
            aria-label="Làm lại"
          >
            <Redo2 size={15} />
          </button>
          <button
            type="button"
            className={`icon-btn ${showInk ? 'active' : ''}`}
            onClick={onToggleInk}
            title={showInk ? 'Ẩn lớp nét vẽ' : 'Hiện lớp nét vẽ'}
            aria-label="Ẩn hoặc hiện nét vẽ"
          >
            {showInk ? <Eye size={15} /> : <EyeOff size={15} />}
          </button>
        </div>

        {!isMobileLayout && (
          <div className="bar-group">
            <button type="button" className="icon-btn" onClick={onZoomOut} title="Thu nhỏ" aria-label="Thu nhỏ">
              <ZoomOut size={14} />
            </button>
            <button
              type="button"
              className="zoom-label"
              onClick={onFitBoard}
              title="Thu vừa màn hình"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" className="icon-btn" onClick={onZoomIn} title="Phóng to" aria-label="Phóng to">
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onFitBoard}
              title="Căn vừa toàn bảng"
              aria-label="Căn vừa toàn bảng"
            >
              <Maximize2 size={13} />
            </button>
          </div>
        )}

        <div className="sync-pill" title="Trạng thái đồng bộ">
          <span className={`sync-dot ${syncStatus}`} />
          <span>{getSyncLabel(syncStatus, pendingCount)}</span>
        </div>

        {isDesktop && (
          <button type="button" className="connect-btn" onClick={onOpenConnectModal}>
            <QrCode size={15} />
            <span>Kết nối điện thoại</span>
            {connectedDevices > 0 && <span className="connect-badge">{connectedDevices}</span>}
          </button>
        )}
      </div>
    </header>
  );
}
