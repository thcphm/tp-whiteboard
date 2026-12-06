import { useEffect, useRef, useState } from 'react';
import { ArrowUpLeft, Trash2 } from 'lucide-react';
import { STICKY_COLORS, STICKY_STYLES } from '../../shared/defaults';
import type { StickyColor, StickyNote as StickyNoteType } from '../../shared/types';

interface StickyNoteProps {
  sticky: StickyNoteType;
  dimmed?: boolean;
  isDragging?: boolean;
  isSnapTarget?: boolean;
  onStartDrag: (sticky: StickyNoteType, e: React.PointerEvent<HTMLDivElement>) => void;
  onUpdateText: (id: string, text: string) => void;
  onChangeColor: (id: string, color: StickyColor) => void;
  onPromoteToDaily: (id: string) => void;
  onDelete: (id: string) => void;
}

export function StickyNote({
  sticky,
  dimmed = false,
  isDragging = false,
  isSnapTarget = false,
  onStartDrag,
  onUpdateText,
  onChangeColor,
  onPromoteToDaily,
  onDelete,
}: StickyNoteProps) {
  const [draft, setDraft] = useState(sticky.text);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const palette = STICKY_STYLES[sticky.color];

  useEffect(() => {
    setDraft(sticky.text);
  }, [sticky.text]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.max(76, textareaRef.current.scrollHeight)}px`;
    }
  }, [draft]);

  const commitText = () => {
    if (draft !== sticky.text) {
      onUpdateText(sticky.id, draft);
    }
  };

  return (
    <article
      className={[
        'sticky-note',
        dimmed ? 'is-dimmed' : '',
        isDragging ? 'is-dragging' : '',
        isSnapTarget ? 'is-snap-target' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        left: sticky.x,
        top: sticky.y,
        width: sticky.width,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        transform: `rotate(${sticky.rotation}deg)`,
      }}
      data-board-item={`sticky:${sticky.id}`}
      data-item-kind="sticky"
      data-item-id={sticky.id}
    >
      <div
        className="sticky-tape"
        style={{ backgroundColor: palette.tape }}
        onPointerDown={(e) => onStartDrag(sticky, e)}
        title="Kéo để di chuyển giấy nhớ"
      >
        <div className="sticky-colors" onPointerDown={(e) => e.stopPropagation()}>
          {STICKY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`swatch-dot ${sticky.color === c ? 'active' : ''}`}
              style={{ backgroundColor: STICKY_STYLES[c].bg }}
              onClick={() => onChangeColor(sticky.id, c)}
              aria-label={`Đổi màu ${STICKY_STYLES[c].label}`}
            />
          ))}
        </div>

        <button
          type="button"
          className="sticky-delete-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDelete(sticky.id)}
          title="Xóa giấy nhớ"
          aria-label="Xóa giấy nhớ"
        >
          <Trash2 size={12} />
        </button>
      </div>

      <div className="sticky-body">
        <textarea
          ref={textareaRef}
          className="sticky-textarea"
          value={draft}
          placeholder="Viết ghi chú nhanh..."
          onChange={(e) => {
            setDraft(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.max(76, e.target.scrollHeight)}px`;
          }}
          onBlur={commitText}
        />

        <div className="sticky-footer">
          <button
            type="button"
            className="sticky-promote-btn"
            onClick={() => onPromoteToDaily(sticky.id)}
            title="Chuyển thành thẻ việc trong Hôm nay"
          >
            <ArrowUpLeft size={12} />
            <span>Đưa sang Hôm nay</span>
          </button>
        </div>
      </div>
    </article>
  );
}
