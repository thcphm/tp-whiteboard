import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpLeft, Check, Highlighter, Plus, Trash2 } from 'lucide-react';
import { HIGHLIGHTER_INKS, STICKY_COLORS, STICKY_STYLES, ZONE_BOUNDS } from '../../shared/defaults';
import type {
  HighlighterInk,
  StickyColor,
  StickyNote as StickyNoteType,
  TaskCard as TaskCardType,
  TaskZone,
} from '../../shared/types';
import type { SyncStatus } from '../sync/syncClient';

interface MobileListViewProps {
  tasks: TaskCardType[];
  stickies: StickyNoteType[];
  syncStatus: SyncStatus;
  onAddTask: (zone: TaskZone, text: string) => void;
  onToggleTask: (id: string) => void;
  onUpdateTaskText: (id: string, text: string) => void;
  onCycleHighlight: (id: string) => void;
  onMoveTaskZone: (id: string, zone: TaskZone) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: (zone: TaskZone) => void;
  onAddSticky: (text: string) => void;
  onUpdateStickyText: (id: string, text: string) => void;
  onChangeStickyColor: (id: string, color: StickyColor) => void;
  onPromoteStickyToDaily: (id: string) => void;
  onDeleteSticky: (id: string) => void;
}

type MobileTab = TaskZone | 'notes';

const TAB_LABELS: Record<MobileTab, string> = {
  daily: 'Hôm nay',
  weekly: 'Tuần này',
  monthly: 'Tháng này',
  notes: 'Ghi chú',
};

export function MobileListView({
  tasks,
  stickies,
  syncStatus,
  onAddTask,
  onToggleTask,
  onUpdateTaskText,
  onCycleHighlight,
  onMoveTaskZone,
  onDeleteTask,
  onClearCompleted,
  onAddSticky,
  onUpdateStickyText,
  onChangeStickyColor,
  onPromoteStickyToDaily,
  onDeleteSticky,
}: MobileListViewProps) {
  const [activeTab, setActiveTab] = useState<MobileTab>('daily');
  const [draftInput, setDraftInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const grouped = useMemo(() => {
    const out: Record<TaskZone, TaskCardType[]> = { daily: [], weekly: [], monthly: [] };
    for (const t of tasks) out[t.zone].push(t);
    out.daily.sort((a, b) => a.order - b.order);
    out.weekly.sort((a, b) => a.order - b.order);
    out.monthly.sort((a, b) => a.order - b.order);
    return out;
  }, [tasks]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftInput.trim();
    if (!trimmed) return;
    if (activeTab === 'notes') {
      onAddSticky(trimmed);
    } else {
      onAddTask(activeTab, trimmed);
    }
    setDraftInput('');
  };

  const currentTasks = activeTab === 'notes' ? [] : grouped[activeTab];
  const completedCount = currentTasks.filter((t) => t.completed).length;

  return (
    <div className="mobile-list-shell">
      {syncStatus === 'auth_error' && (
        <div className="auth-banner">
          Mã kết nối đã thay đổi hoặc hết hạn. Hãy mở app <strong>TP Whiteboard</strong> trên máy tính, bấm{' '}
          <strong>Kết nối điện thoại</strong> và quét lại mã QR mới để tiếp tục đồng bộ.
        </div>
      )}

      <div className="mobile-tabs" role="tablist">
        {(['daily', 'weekly', 'monthly', 'notes'] as MobileTab[]).map((tab) => {
          const count =
            tab === 'notes'
              ? stickies.length
              : grouped[tab].filter((t) => !t.completed).length;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={`mobile-tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              <span>{TAB_LABELS[tab]}</span>
              <span className="column-count">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="mobile-scroll-body">
        <form className="mobile-add-row" onSubmit={handleAdd}>
          <input
            type="text"
            className="mobile-add-input"
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            placeholder={
              activeTab === 'notes'
                ? 'Viết giấy nhớ nhanh...'
                : `Thêm việc vào ${ZONE_BOUNDS[activeTab].title.toLowerCase()}...`
            }
          />
          <button type="submit" className="mobile-add-btn">
            <Plus size={18} />
          </button>
        </form>

        {activeTab !== 'notes' && completedCount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="clear-done-btn"
              onClick={() => onClearCompleted(activeTab)}
            >
              Dọn việc đã xong ({completedCount})
            </button>
          </div>
        )}

        {activeTab !== 'notes' ? (
          currentTasks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 12px', color: '#7D8794', fontSize: 14 }}>
              Chưa có việc nào trong mục này.
            </div>
          ) : (
            currentTasks.map((task) => {
              const hl =
                task.highlight !== 'none'
                  ? HIGHLIGHTER_INKS[task.highlight as HighlighterInk]
                  : null;
              const isEditing = editingId === task.id;

              return (
                <div
                  key={task.id}
                  className={`task-card ${task.completed ? 'is-completed' : ''}`}
                  style={
                    hl ? { backgroundColor: hl.cardBg, borderColor: hl.cardBorder } : undefined
                  }
                >
                  <div className="task-card-main">
                    <button
                      type="button"
                      className={`task-check ${task.completed ? 'checked' : ''}`}
                      style={{ width: 22, height: 22 }}
                      onClick={() => onToggleTask(task.id)}
                      aria-label="Đánh dấu hoàn thành"
                    >
                      {task.completed && <Check size={14} strokeWidth={3} />}
                    </button>

                    <div className="task-body">
                      {isEditing ? (
                        <textarea
                          className="task-textarea"
                          autoFocus
                          rows={2}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onBlur={() => {
                            const trimmed = editingText.trim();
                            if (trimmed && trimmed !== task.text) {
                              onUpdateTaskText(task.id, trimmed);
                            }
                            setEditingId(null);
                          }}
                        />
                      ) : (
                        <div
                          className="task-text-display"
                          style={{ fontSize: 15 }}
                          onClick={() => {
                            setEditingId(task.id);
                            setEditingText(task.text);
                          }}
                        >
                          {task.text}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="task-actions" style={{ opacity: 1, paddingTop: 4 }}>
                    <div className="task-action-group">
                      <button
                        type="button"
                        className="mini-pill-btn"
                        style={{ height: 28, padding: '0 8px' }}
                        onClick={() => onCycleHighlight(task.id)}
                      >
                        <Highlighter size={13} />
                        <span>Tô màu</span>
                      </button>

                      {task.zone !== 'daily' && (
                        <button
                          type="button"
                          className="mini-pill-btn"
                          style={{ height: 28, padding: '0 8px' }}
                          onClick={() =>
                            onMoveTaskZone(task.id, task.zone === 'monthly' ? 'weekly' : 'daily')
                          }
                        >
                          <ArrowLeft size={13} />
                          <span>{task.zone === 'monthly' ? 'Tuần này' : 'Hôm nay'}</span>
                        </button>
                      )}
                      {task.zone !== 'monthly' && (
                        <button
                          type="button"
                          className="mini-pill-btn"
                          style={{ height: 28, padding: '0 8px' }}
                          onClick={() =>
                            onMoveTaskZone(task.id, task.zone === 'daily' ? 'weekly' : 'monthly')
                          }
                        >
                          <span>{task.zone === 'daily' ? 'Tuần này' : 'Tháng này'}</span>
                          <ArrowRight size={13} />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="mini-pill-btn danger"
                      style={{ height: 28 }}
                      onClick={() => onDeleteTask(task.id)}
                      aria-label="Xóa việc"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )
        ) : stickies.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 12px', color: '#7D8794', fontSize: 14 }}>
            Chưa có giấy nhớ nào. Hãy gõ ở trên để dán ghi chú nhanh.
          </div>
        ) : (
          stickies.map((sticky) => {
            const st = STICKY_STYLES[sticky.color];
            return (
              <div
                key={sticky.id}
                style={{
                  backgroundColor: st.bg,
                  border: `1px solid ${st.border}`,
                  borderRadius: 4,
                  padding: 12,
                  boxShadow: '0 2px 6px rgba(24,34,48,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <textarea
                  className="sticky-textarea"
                  style={{ minHeight: 56 }}
                  defaultValue={sticky.text}
                  onBlur={(e) => {
                    if (e.target.value !== sticky.text) {
                      onUpdateStickyText(sticky.id, e.target.value);
                    }
                  }}
                />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {STICKY_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`swatch-dot ${sticky.color === c ? 'active' : ''}`}
                        style={{ backgroundColor: STICKY_STYLES[c].bg, width: 16, height: 16 }}
                        onClick={() => onChangeStickyColor(sticky.id, c)}
                        aria-label={`Đổi màu ${STICKY_STYLES[c].label}`}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="sticky-promote-btn"
                      style={{ height: 28, padding: '0 8px' }}
                      onClick={() => onPromoteStickyToDaily(sticky.id)}
                    >
                      <ArrowUpLeft size={13} />
                      <span>Sang Hôm nay</span>
                    </button>
                    <button
                      type="button"
                      className="sticky-delete-btn"
                      onClick={() => onDeleteSticky(sticky.id)}
                      aria-label="Xóa ghi chú"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
