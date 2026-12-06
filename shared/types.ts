export type TaskZone = 'daily' | 'weekly' | 'monthly';

export type HighlightColor = 'none' | 'lemon' | 'sakura' | 'mint' | 'sky';

export type DotColor = 'none' | 'blue' | 'red' | 'green' | 'amber';

export type StickyColor = 'butter' | 'mint' | 'peach' | 'sky' | 'lilac';

export type MarkerColor = 'black' | 'blue' | 'red' | 'green';

export type HighlighterInk = 'lemon' | 'sakura' | 'mint' | 'sky';

export type ActiveTool = 'select' | 'highlighter' | 'marker' | 'arrow' | 'eraser';

export interface TaskCard {
  id: string;
  zone: TaskZone;
  order: number;
  text: string;
  completed: boolean;
  highlight: HighlightColor;
  dot: DotColor;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface StickyNote {
  id: string;
  x: number;
  y: number;
  width: number;
  text: string;
  color: StickyColor;
  rotation: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export interface StrokeAnnotation {
  id: string;
  kind: 'highlighter' | 'marker';
  color: string;
  width: number;
  points: StrokePoint[];
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type ArrowEndpoint =
  | { type: 'point'; x: number; y: number }
  | {
      type: 'item';
      itemKind: 'task' | 'sticky';
      itemId: string;
      fallbackX: number;
      fallbackY: number;
    };

export interface ArrowAnnotation {
  id: string;
  from: ArrowEndpoint;
  to: ArrowEndpoint;
  color: MarkerColor;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface BoardState {
  version: 1;
  tasks: Record<string, TaskCard>;
  stickies: Record<string, StickyNote>;
  strokes: Record<string, StrokeAnnotation>;
  arrows: Record<string, ArrowAnnotation>;
  lastModified: number;
}

export type EntityCollection = 'tasks' | 'stickies' | 'strokes' | 'arrows';

export interface BoardPatch {
  tasks?: TaskCard[];
  stickies?: StickyNote[];
  strokes?: StrokeAnnotation[];
  arrows?: ArrowAnnotation[];
}

export type SyncMessage =
  | { type: 'sync_full'; board: BoardState; connectedDevices?: number }
  | { type: 'sync_request'; board: BoardState }
  | { type: 'patch'; patch: BoardPatch; clientId?: string }
  | { type: 'presence'; connectedDevices: number }
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number }
  | { type: 'error'; code: string; message: string };

export interface LanInterface {
  name: string;
  address: string;
  kind: 'wifi' | 'ethernet' | 'tailscale' | 'virtual' | 'other';
  label: string;
}

export interface ConnectionInfo {
  port: number;
  lanAddresses: LanInterface[];
  pairToken: string;
  customHttpsUrl: string;
  closeToTray: boolean;
  connectedDevices: number;
  activeUrl: string;
  qrDataUrl: string;
}
