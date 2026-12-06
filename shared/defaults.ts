import type {
  BoardState,
  DotColor,
  HighlightColor,
  HighlighterInk,
  MarkerColor,
  StickyColor,
  TaskZone,
} from './types';

export const BOARD_WIDTH = 1600;
export const BOARD_MIN_HEIGHT = 960;

export const ZONE_BOUNDS: Record<TaskZone | 'notes', { x: number; w: number; title: string; subtitle: string; accent: string }> = {
  daily: {
    x: 28,
    w: 360,
    title: 'Hôm nay',
    subtitle: 'Ưu tiên giải quyết trong ngày',
    accent: '#1D5FD6',
  },
  weekly: {
    x: 412,
    w: 360,
    title: 'Tuần này',
    subtitle: 'Đầu việc cần xong trong tuần',
    accent: '#1E7E55',
  },
  monthly: {
    x: 796,
    w: 360,
    title: 'Tháng này',
    subtitle: 'Mục tiêu lớn và kế hoạch dài',
    accent: '#C94A38',
  },
  notes: {
    x: 1188,
    w: 384,
    title: 'Ghi chú tự do',
    subtitle: 'Dán giấy nhớ hoặc nháp nhanh quanh bảng',
    accent: '#5A6577',
  },
};

export const MARKER_INKS: Record<MarkerColor, { hex: string; label: string }> = {
  black: { hex: '#24292F', label: 'Đen than' },
  blue: { hex: '#1D5FD6', label: 'Xanh dương' },
  red: { hex: '#D13838', label: 'Đỏ gạch' },
  green: { hex: '#1E7E55', label: 'Xanh rêu' },
};

export const HIGHLIGHTER_INKS: Record<HighlighterInk, { stroke: string; cardBg: string; cardBorder: string; label: string }> = {
  lemon: { stroke: 'rgba(250, 224, 92, 0.56)', cardBg: '#FEF7CD', cardBorder: '#EDE096', label: 'Vàng chanh' },
  sakura: { stroke: 'rgba(255, 179, 193, 0.52)', cardBg: '#FFE9EE', cardBorder: '#F4C6D1', label: 'Hồng phấn' },
  mint: { stroke: 'rgba(153, 226, 180, 0.52)', cardBg: '#E6F9EE', cardBorder: '#BAE8CD', label: 'Xanh non' },
  sky: { stroke: 'rgba(158, 212, 252, 0.52)', cardBg: '#E6F3FE', cardBorder: '#BEDEF8', label: 'Xanh trời' },
};

export const HIGHLIGHT_CYCLE: HighlightColor[] = ['none', 'lemon', 'sakura', 'mint', 'sky'];

export const DOT_COLORS: Record<DotColor, { hex: string; label: string }> = {
  none: { hex: 'transparent', label: 'Không nhãn' },
  blue: { hex: '#1D5FD6', label: 'Xanh dương' },
  red: { hex: '#D13838', label: 'Đỏ ưu tiên' },
  green: { hex: '#1E7E55', label: 'Xanh lá' },
  amber: { hex: '#C77D12', label: 'Vàng cam' },
};

export const DOT_CYCLE: DotColor[] = ['none', 'red', 'blue', 'green', 'amber'];

export const STICKY_STYLES: Record<StickyColor, { bg: string; tape: string; border: string; label: string }> = {
  butter: { bg: '#FFF5B8', tape: '#F5E58E', border: '#EBD97A', label: 'Vàng bơ' },
  mint: { bg: '#DCF7E6', tape: '#BDEAC9', border: '#AEDFC0', label: 'Bạc hà' },
  peach: { bg: '#FFE6D6', tape: '#F9CFB3', border: '#F0BEA0', label: 'Hồng đào' },
  sky: { bg: '#DFF0FF', tape: '#BFE0FA', border: '#AFD3F2', label: 'Xanh trời' },
  lilac: { bg: '#EFE7FF', tape: '#DACBF9', border: '#CCB9F0', label: 'Tím nhạt' },
};

export const STICKY_COLORS: StickyColor[] = ['butter', 'mint', 'peach', 'sky', 'lilac'];

export function createInitialBoardState(now = Date.now()): BoardState {
  const t1 = 'starter-task-1';
  const t2 = 'starter-task-2';
  const t3 = 'starter-task-3';
  const t4 = 'starter-task-4';
  const s1 = 'starter-sticky-1';
  const s2 = 'starter-sticky-2';
  const a1 = 'starter-arrow-1';

  return {
    version: 1,
    tasks: {
      [t1]: {
        id: t1,
        zone: 'daily',
        order: 1000,
        text: 'Rà lại danh sách việc cần làm hôm nay',
        completed: false,
        highlight: 'lemon',
        dot: 'red',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      [t2]: {
        id: t2,
        zone: 'daily',
        order: 2000,
        text: 'Quét mã QR để kết nối với điện thoại',
        completed: false,
        highlight: 'none',
        dot: 'blue',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      [t3]: {
        id: t3,
        zone: 'weekly',
        order: 1000,
        text: 'Tổng kết tiến độ công việc cuối tuần',
        completed: false,
        highlight: 'none',
        dot: 'green',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      [t4]: {
        id: t4,
        zone: 'monthly',
        order: 1000,
        text: 'Mục tiêu lớn trong tháng này',
        completed: false,
        highlight: 'none',
        dot: 'amber',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    },
    stickies: {
      [s1]: {
        id: s1,
        x: 1212,
        y: 124,
        width: 248,
        text: 'Mẹo nhỏ: bạn có thể kéo thẻ từ Tháng này sang Tuần này hoặc Hôm nay, hay vẽ mũi tên nối trực tiếp vào thẻ.',
        color: 'butter',
        rotation: -1.1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      [s2]: {
        id: s2,
        x: 1248,
        y: 356,
        width: 236,
        text: 'Ý tưởng hoặc nhắc nhở nhanh cứ dán tự do ở đây.',
        color: 'mint',
        rotation: 0.9,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    },
    strokes: {},
    arrows: {
      [a1]: {
        id: a1,
        from: {
          type: 'item',
          itemKind: 'sticky',
          itemId: s1,
          fallbackX: 1212,
          fallbackY: 196,
        },
        to: {
          type: 'item',
          itemKind: 'task',
          itemId: t2,
          fallbackX: 388,
          fallbackY: 224,
        },
        color: 'blue',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    },
    lastModified: now,
  };
}
