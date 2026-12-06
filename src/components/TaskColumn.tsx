import { useState } from 'react';
import { Plus } from 'lucide-react';
import { ZONE_BOUNDS } from '../../shared/defaults';
import type { TaskCard as TaskCardType, TaskZone } from '../../shared/types';
import { TaskCard } from './TaskCard';

interface TaskColumnProps {
  zone: TaskZone;
  tasks: TaskCardType[];
  searchQuery: string;
  draggingTaskId: string | null;
  dropTarget: { zone: TaskZone; index: number } | null;
  snapTargetKey: string | null;
  onAddTask: (zone: TaskZone, text: string) => void;
  onToggleTask: (id: string) => void;
  onUpdateTaskText: (id: string, text: string) => void;
  onCycleHighlight: (id: string) => void;
  onCycleDot: (id: string) => void;
  onQuickMoveZone: (id: string, zone: TaskZone) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: (zone: TaskZone) => void;
  onStartDrag: (task: TaskCardType, e: React.PointerEvent<HTMLDivElement>) => void;
}

export function TaskColumn({
  zone,
  tasks,
  searchQuery,
  draggingTaskId,
  dropTarget,
  snapTargetKey,
  onAddTask,
  onToggleTask,
  onUpdateTaskText,
  onCycleHighlight,
  onCycleDot,
  onQuickMoveZone,
  onDeleteTask,
  onClearCompleted,
  onStartDrag,
}: TaskColumnProps) {
  const [composing, setComposing] = useState(false);
  const [newText, setNewText] = useState('');

  const meta = ZONE_BOUNDS[zone];
  const activeCount = tasks.filter((t) => !t.completed).length;
  const completedCount = tasks.length - activeCount;
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const submitNew = () => {
    const trimmed = newText.trim();
    if (!trimmed) {
      setComposing(false);
      return;
    }
    onAddTask(zone, trimmed);
    setNewText('');
  };

  return (
    <section
      className="board-column"
      style={{ left: meta.x, width: meta.w }}
      data-column-zone={zone}
    >
      <div className="column-header">
        <div className="column-title-block">
          <div className="column-title-row">
            <h2 className="column-title">{meta.title}</h2>
            <span className="column-count">{activeCount}</span>
          </div>
          <svg className="column-underline" viewBox="0 0 110 8" fill="none" aria-hidden="true">
            <path
              d="M2 5.2C26 2.1 76 2.2 108 4.8"
              stroke={meta.accent}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>
          <p className="column-subtitle">{meta.subtitle}</p>
        </div>

        {completedCount > 0 && (
          <button
            type="button"
            className="clear-done-btn"
            onClick={() => onClearCompleted(zone)}
            title={`Xóa ${completedCount} việc đã hoàn thành`}
          >
            Dọn việc đã xong ({completedCount})
          </button>
        )}
      </div>

      <div className="task-list" data-task-list={zone}>
        {tasks.map((task, idx) => {
          const isMatch =
            !normalizedQuery || task.text.toLowerCase().includes(normalizedQuery);
          const showLineBefore =
            dropTarget?.zone === zone && dropTarget.index === idx;

          return (
            <div key={task.id} data-task-slot-index={idx}>
              {showLineBefore && <div className="task-drop-line" />}
              <TaskCard
                task={task}
                dimmed={!isMatch}
                isDraggingSource={draggingTaskId === task.id}
                isSnapTarget={snapTargetKey === `task:${task.id}`}
                onToggle={onToggleTask}
                onUpdateText={onUpdateTaskText}
                onCycleHighlight={onCycleHighlight}
                onCycleDot={onCycleDot}
                onQuickMoveZone={onQuickMoveZone}
                onDelete={onDeleteTask}
                onStartDrag={onStartDrag}
              />
            </div>
          );
        })}

        {dropTarget?.zone === zone && dropTarget.index >= tasks.length && (
          <div className="task-drop-line" />
        )}
      </div>

      <div className="add-task-box">
        {composing ? (
          <div className="add-task-composer">
            <textarea
              className="add-task-input"
              autoFocus
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder={`Nhập việc cho ${meta.title.toLowerCase()}...`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitNew();
                } else if (e.key === 'Escape') {
                  setNewText('');
                  setComposing(false);
                }
              }}
            />
            <div className="composer-footer">
              <span className="composer-hint">Enter để thêm</span>
              <div className="composer-btns">
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() => {
                    setNewText('');
                    setComposing(false);
                  }}
                >
                  Đóng
                </button>
                <button type="button" className="btn-primary-sm" onClick={submitNew}>
                  Thêm việc
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="add-task-trigger"
            onClick={() => setComposing(true)}
          >
            <Plus size={15} />
            <span>Thêm việc</span>
          </button>
        )}
      </div>
    </section>
  );
}
