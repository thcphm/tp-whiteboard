import { useState } from 'react';
import {
  ArrowUpRight,
  Eraser,
  Highlighter,
  MousePointer2,
  PenTool,
  StickyNote as StickyIcon,
  Trash,
} from 'lucide-react';
import { HIGHLIGHTER_INKS, MARKER_INKS } from '../../shared/defaults';
import type { ActiveTool, HighlighterInk, MarkerColor } from '../../shared/types';

interface MarkerTrayProps {
  activeTool: ActiveTool;
  onSelectTool: (tool: ActiveTool) => void;
  markerColor: MarkerColor;
  onSelectMarkerColor: (color: MarkerColor) => void;
  highlighterInk: HighlighterInk;
  onSelectHighlighterInk: (ink: HighlighterInk) => void;
  arrowColor: MarkerColor;
  onSelectArrowColor: (color: MarkerColor) => void;
  onAddSticky: () => void;
  hasAnyInk: boolean;
  onClearAllInk: () => void;
}

export function MarkerTray({
  activeTool,
  onSelectTool,
  markerColor,
  onSelectMarkerColor,
  highlighterInk,
  onSelectHighlighterInk,
  arrowColor,
  onSelectArrowColor,
  onAddSticky,
  hasAnyInk,
  onClearAllInk,
}: MarkerTrayProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="marker-tray-wrap">
      {activeTool === 'highlighter' && (
        <div className="color-popover" role="group" aria-label="Chọn màu highlight">
          {(Object.keys(HIGHLIGHTER_INKS) as HighlighterInk[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`color-chip ${highlighterInk === key ? 'selected' : ''}`}
              style={{ backgroundColor: HIGHLIGHTER_INKS[key].cardBg }}
              onClick={() => onSelectHighlighterInk(key)}
              title={HIGHLIGHTER_INKS[key].label}
              aria-label={HIGHLIGHTER_INKS[key].label}
            />
          ))}
        </div>
      )}

      {(activeTool === 'marker' || activeTool === 'arrow') && (
        <div className="color-popover" role="group" aria-label="Chọn màu mực bút">
          {(Object.keys(MARKER_INKS) as MarkerColor[]).map((key) => {
            const current = activeTool === 'marker' ? markerColor : arrowColor;
            return (
              <button
                key={key}
                type="button"
                className={`color-chip ${current === key ? 'selected' : ''}`}
                style={{ backgroundColor: MARKER_INKS[key].hex }}
                onClick={() =>
                  activeTool === 'marker' ? onSelectMarkerColor(key) : onSelectArrowColor(key)
                }
                title={MARKER_INKS[key].label}
                aria-label={MARKER_INKS[key].label}
              />
            );
          })}
        </div>
      )}

      <div className="marker-tray" role="toolbar" aria-label="Khay bút bảng trắng">
        <button
          type="button"
          className={`tray-btn ${activeTool === 'select' ? 'active' : ''}`}
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('select');
          }}
          title="Con trỏ & kéo thả (V)"
        >
          <MousePointer2 size={16} />
          <span className="tray-label">Con trỏ</span>
        </button>

        <button
          type="button"
          className={`tray-btn ${activeTool === 'highlighter' ? 'active' : ''}`}
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('highlighter');
          }}
          title="Bút highlight dạ quang (H)"
        >
          <Highlighter size={16} />
          <span className="tray-label">Highlight</span>
          <span
            className="tray-color-pip"
            style={{ backgroundColor: HIGHLIGHTER_INKS[highlighterInk].cardBg }}
          />
        </button>

        <button
          type="button"
          className={`tray-btn ${activeTool === 'marker' ? 'active' : ''}`}
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('marker');
          }}
          title="Bút khoanh tròn & viết tay (P)"
        >
          <PenTool size={16} />
          <span className="tray-label">Bút khoanh</span>
          <span
            className="tray-color-pip"
            style={{ backgroundColor: MARKER_INKS[markerColor].hex }}
          />
        </button>

        <button
          type="button"
          className={`tray-btn ${activeTool === 'arrow' ? 'active' : ''}`}
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('arrow');
          }}
          title="Kẻ mũi tên nối (A)"
        >
          <ArrowUpRight size={16} />
          <span className="tray-label">Mũi tên</span>
          <span
            className="tray-color-pip"
            style={{ backgroundColor: MARKER_INKS[arrowColor].hex }}
          />
        </button>

        <button
          type="button"
          className={`tray-btn ${activeTool === 'eraser' ? 'active' : ''}`}
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('eraser');
          }}
          title="Cục tẩy nét vẽ (E)"
        >
          <Eraser size={16} />
          <span className="tray-label">Tẩy</span>
        </button>

        <div className="tray-divider" />

        <button
          type="button"
          className="tray-sticky-btn"
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('select');
            onAddSticky();
          }}
          title="Dán thêm giấy nhớ tự do"
        >
          <StickyIcon size={15} />
          <span>+ Giấy nhớ</span>
        </button>

        {hasAnyInk && (
          <>
            <div className="tray-divider" />
            {confirmClear ? (
              <button
                type="button"
                className="tray-btn"
                style={{ color: '#D13838', fontWeight: 600 }}
                onClick={() => {
                  onClearAllInk();
                  setConfirmClear(false);
                }}
                onMouseLeave={() => setConfirmClear(false)}
              >
                <Trash size={14} />
                <span>Xóa hết nét?</span>
              </button>
            ) : (
              <button
                type="button"
                className="tray-btn"
                onClick={() => setConfirmClear(true)}
                title="Lau sạch toàn bộ nét bút"
              >
                <Trash size={14} />
                <span className="tray-label">Lau nét</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
