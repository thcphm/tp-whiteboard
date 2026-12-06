import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, GripVertical, Highlighter, Trash2 } from 'lucide-react';
import { DOT_COLORS, HIGHLIGHTER_INKS } from '../../shared/defaults';
import type { HighlighterInk, TaskCard as TaskCardType, TaskZone } from '../../shared/types';

interface TaskCardProps {
  task: TaskCardType;
  dimmed?: boolean;
  isDraggingSource?: boolean;
  isSnapTarget?: boolean;
  onToggle: (id: string) => void;
  onUpdateText: (id: string, text: string) => void;
  onCycleHighlight: (id: string) => void;
  onCycleDot: (id: string) => void;
  onQuickMoveZone: (id: string, zone: TaskZone) => void;
  onDelete: (id: string) => void;
  onStartDrag: (task: TaskCardType, e: React.PointerEvent<HTMLDivElement>) => void;
}

const NEXT_ZONE_MAP: Record<TaskZone, { left?: TaskZone; right?: TaskZone }> = {
  daily: { right: 'weekly' },
  weekly: { left: 'daily', right: 'monthly' },
  monthly: { left: 'weekly' },
};

const ZONE_SHORT_LABEL: Record<TaskZone, string> = {
  daily: 'Hôm nay',
  weekly: 'Tuần này',
  monthly: 'Tháng này',
};

export function TaskCard({
  task,
  dimmed = false,
  isDraggingSource = false,
  isSnapTarget = false,
  onToggle,
  onUpdateText,
  onCycleHighlight,
  onCycleDot,
  onQuickMoveZone,
  onDelete,
  onStartDrag,
}: TaskCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.text);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraft(task.text);
  }, [task.text]);

  useEffect(() => {
    if (editing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [editing]);

  const commitEdit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(task.text);
      return;
    }
    if (trimmed !== task.text) {
      onUpdateText(task.id, trimmed);
    }
  };

  const highlightStyle =
    task.highlight !== 'none'
      ? {
          backgroundColor: HIGHLIGHTER_INKS[task.highlight as HighlighterInk].cardBg,
          borderColor: HIGHLIGHTER_INKS[task.highlight as HighlighterInk].cardBorder,
        }
      : undefined;

  const neighbors = NEXT_ZONE_MAP[task.zone];

  return (
    <div
      className={[
        'task-card',
        task.completed ? 'is-completed' : '',
        dimmed ? 'is-dimmed' : '',
        isDraggingSource ? 'is-dragging-source' : '',
        isSnapTarget ? 'is-snap-target' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={highlightStyle}
      data-board-item={`task:${task.id}`}
      data-item-kind="task"
      data-item-id={task.id}
    >
      <div className="task-card-main">
        <div
          className="task-drag-grip"
          onPointerDown={(e) => onStartDrag(task, e)}
          title="Kéo để sắp xếp hoặc chuyển cột"
        >
          <GripVertical size={14} />
        </div>

        <button
          type="button"
          className={`task-check ${task.completed ? 'checked' : ''}`}
          onClick={() => onToggle(task.id)}
          aria-label={task.completed ? 'Đánh dấu chưa xong' : 'Đánh dấu hoàn thành'}
        >
          {task.completed && <Check size={12} strokeWidth={3} />}
        </button>

        <div className="task-body">
          {task.dot !== 'none' && (
            <span
              className="task-dot"
              style={{ backgroundColor: DOT_COLORS[task.dot].hex }}
              title={DOT_COLORS[task.dot].label}
            />
          )}

          {editing ? (
            <textarea
              ref={textareaRef}
              className="task-textarea"
              value={draft}
              rows={1}
              onChange={(e) => {
                setDraft(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitEdit();
                } else if (e.key === 'Escape') {
                  setDraft(task.text);
                  setEditing(false);
                }
              }}
            />
          ) : (
            <div
              className="task-text-display"
              onClick={() => setEditing(true)}
              title="Bấm để sửa nội dung"
            >
              {task.text}
            </div>
          )}
        </div>
      </div>

      <div className="task-actions">
        <div className="task-action-group">
          <button
            type="button"
            className="mini-pill-btn"
            onClick={() => onCycleHighlight(task.id)}
            title="Tô màu highlight cho thẻ"
          >
            <Highlighter size={12} />
            <span>Highlight</span>
          </button>

          <button
            type="button"
            className="mini-pill-btn"
            onClick={() => onCycleDot(task.id)}
            title="Đổi chấm màu đánh dấu"
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: task.dot === 'none' ? '#B9C2CF' : DOT_COLORS[task.dot].hex,
                display: 'inline-block',
              }}
            />
            <span>Nhãn</span>
          </button>
        </div>

        <div className="task-action-group">
          {neighbors.left && (
            <button
              type="button"
              className="mini-pill-btn"
              onClick={() => onQuickMoveZone(task.id, neighbors.left!)}
              title={`Chuyển sang ${ZONE_SHORT_LABEL[neighbors.left]}`}
            >
              <ArrowLeft size={12} />
            </button>
          )}
          {neighbors.right && (
            <button
              type="button"
              className="mini-pill-btn"
              onClick={() => onQuickMoveZone(task.id, neighbors.right!)}
              title={`Chuyển sang ${ZONE_SHORT_LABEL[neighbors.right]}`}
            >
              <ArrowRight size={12} />
            </button>
          )}
          <button
            type="button"
            className="mini-pill-btn danger"
            onClick={() => onDelete(task.id)}
            title="Xóa thẻ việc"
            aria-label="Xóa thẻ việc"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
