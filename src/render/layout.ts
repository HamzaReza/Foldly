/**
 * Play screen layout (spec §9), pure and worklet-safe. Portrait only: the HUD sits on top, the
 * minimap under it, the paper in the middle and the Fold | Punch toolbar plus the action bar at
 * the bottom, all inside the safe-area insets. The paper cell size is fixed per level (it fits
 * the unfolded sheet), so a folded stack keeps its cell size and simply shrinks.
 */
import type { Axis, Side } from '@shared/fold';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Point {
  x: number;
  y: number;
}

export const HUD_HEIGHT = 56;
export const MINIMAP_LABEL_HEIGHT = 18;
export const MINIMAP_PADDING = 10;
export const MINIMAP_GAP = 16;
/** Minimap cell size cap; an 8-cell side makes a 96 dp sheet. */
export const MINIMAP_MAX_CELL = 12;
export const MINIMAP_MAX_SHEET = 96;
export const TOOLBAR_HEIGHT = 52;
export const ACTION_BAR_HEIGHT = 68;
/** Horizontal margin around the paper, reduced first when a large grid does not fit. */
export const SIDE_MARGIN = 12;
export const MIN_SIDE_MARGIN = 4;
/** Room above and below the paper for the fold arrow buttons. */
export const ARROW_ROOM = 60;
export const MIN_ARROW_ROOM = 8;
/**
 * Cell cap for large grids. Small grids may grow past it until the paper spans
 * MAX_BOARD_SHARE of the board width, so a 3×3 sheet doesn't float in empty space.
 */
export const MAX_CELL = 72;
export const MAX_BOARD_SHARE = 0.82;
/** Hard ceiling for grown cells, so tablets don't get giant paper. */
export const MAX_GROWN_CELL = 128;
/** Smallest comfortable paper cell (spec §9: ≥ 36 dp up to 8×8 on a 360 dp wide screen). */
export const MIN_CELL = 36;
/** Fold arrow buttons (spec §10: ≥ 48 dp). */
export const ARROW_SIZE = 52;
/** Punch hit area = the cell rect plus this slop (spec §10). */
export const PUNCH_SLOP = 6;
const ARROW_GAP = 6;

export interface PlayLayout {
  width: number;
  height: number;
  w0: number;
  h0: number;
  hud: Rect;
  minimapTarget: Rect;
  minimapNow: Rect;
  miniCell: number;
  /** Counters column to the right of the minimap sheets. */
  counters: Rect;
  /** Area the paper is centred in. */
  board: Rect;
  /** Paper cell size in dp. */
  cell: number;
  /** Margins actually used (reduced when the grid would not fit otherwise). */
  sideMargin: number;
  arrowRoom: number;
  toolbar: Rect;
  actions: Rect;
}

const fitCell = (board: Rect, w0: number, h0: number, side: number, arrow: number): number => {
  'worklet';
  const cap = Math.min(MAX_GROWN_CELL, Math.max(MAX_CELL, (MAX_BOARD_SHARE * board.width) / w0));
  return Math.min(cap, (board.width - 2 * side) / w0, (board.height - 2 * arrow) / h0);
};

export function computePlayLayout(
  width: number,
  height: number,
  insets: Insets,
  w0: number,
  h0: number,
): PlayLayout {
  'worklet';
  const left = insets.left;
  const right = width - insets.right;
  const innerWidth = right - left;
  const hud = { x: left, y: insets.top, width: innerWidth, height: HUD_HEIGHT };

  const miniCell = Math.max(
    4,
    Math.min(MINIMAP_MAX_CELL, Math.floor(MINIMAP_MAX_SHEET / Math.max(w0, h0))),
  );
  const sheetW = miniCell * w0;
  const sheetH = miniCell * h0;
  const sheetsTop = hud.y + hud.height + MINIMAP_LABEL_HEIGHT;
  const minimapTarget = { x: left + MINIMAP_GAP, y: sheetsTop, width: sheetW, height: sheetH };
  const minimapNow = {
    x: minimapTarget.x + sheetW + MINIMAP_GAP,
    y: sheetsTop,
    width: sheetW,
    height: sheetH,
  };
  const countersX = minimapNow.x + sheetW + MINIMAP_GAP;
  const counters = {
    x: countersX,
    y: hud.y + hud.height,
    width: Math.max(0, right - MINIMAP_GAP - countersX),
    height: MINIMAP_LABEL_HEIGHT + sheetH,
  };
  const minimapBottom = sheetsTop + sheetH + MINIMAP_PADDING;

  const actions = {
    x: left,
    y: height - insets.bottom - ACTION_BAR_HEIGHT,
    width: innerWidth,
    height: ACTION_BAR_HEIGHT,
  };
  const toolbar = {
    x: left,
    y: actions.y - TOOLBAR_HEIGHT,
    width: innerWidth,
    height: TOOLBAR_HEIGHT,
  };
  const board = {
    x: left,
    y: minimapBottom,
    width: innerWidth,
    height: Math.max(0, toolbar.y - minimapBottom),
  };

  let sideMargin = SIDE_MARGIN;
  let arrowRoom = ARROW_ROOM;
  let cell = fitCell(board, w0, h0, sideMargin, arrowRoom);
  if (cell < MIN_CELL) {
    // Spec §9: reduce margins first. The arrows then overlap the paper edge a little.
    sideMargin = MIN_SIDE_MARGIN;
    arrowRoom = MIN_ARROW_ROOM;
    cell = fitCell(board, w0, h0, sideMargin, arrowRoom);
  }
  cell = Math.max(1, Math.floor(cell));

  return {
    width,
    height,
    w0,
    h0,
    hud,
    minimapTarget,
    minimapNow,
    miniCell,
    counters,
    board,
    cell,
    sideMargin,
    arrowRoom,
    toolbar,
    actions,
  };
}

/** Top-left corner of a `w`×`h` stack centred in the board (whole dp, so edges stay crisp). */
export function stackOrigin(layout: PlayLayout, w: number, h: number): Point {
  'worklet';
  const { board, cell } = layout;
  return {
    x: Math.round(board.x + (board.width - w * cell) / 2),
    y: Math.round(board.y + (board.height - h * cell) / 2),
  };
}

/** Canvas rect of stack position (x, y). */
export function cellRect(layout: PlayLayout, w: number, h: number, x: number, y: number): Rect {
  'worklet';
  const o = stackOrigin(layout, w, h);
  const c = layout.cell;
  return { x: o.x + x * c, y: o.y + y * c, width: c, height: c };
}

export interface Crease {
  axis: Axis;
  /** Between column (or row) k−1 and k. */
  k: number;
}

/** Crease as one number for shared values: −1 = none, k = vertical, 16 + k = horizontal. */
export const NO_CREASE = -1;

export const encodeCrease = (crease: Crease | null): number => {
  'worklet';
  if (crease === null) return NO_CREASE;
  return crease.axis === 'v' ? crease.k : 16 + crease.k;
};

export const decodeCrease = (code: number): Crease | null => {
  'worklet';
  if (code < 0) return null;
  return code >= 16 ? { axis: 'h', k: code - 16 } : { axis: 'v', k: code };
};

/** Distance from a point to the segment [a, b] on one axis, with the other coordinate fixed. */
const segmentDistance = (
  along: number,
  across: number,
  start: number,
  end: number,
  line: number,
): number => {
  'worklet';
  const outside = along < start ? start - along : along > end ? along - end : 0;
  const off = across - line;
  return Math.sqrt(outside * outside + off * off);
};

/**
 * Fold mode: the crease nearest to the touch point (each crease is a line segment across the whole
 * stack), if it is within half a cell. Works on dense grids because it never needs a tiny hit box.
 * Ties go to the vertical crease, then the smaller k.
 */
export function creaseHit(
  layout: PlayLayout,
  w: number,
  h: number,
  px: number,
  py: number,
): Crease | null {
  'worklet';
  const o = stackOrigin(layout, w, h);
  const c = layout.cell;
  let best: Crease | null = null;
  let bestDistance = c / 2;
  for (let k = 1; k < w; k++) {
    const d = segmentDistance(py, px, o.y, o.y + h * c, o.x + k * c);
    if (d < bestDistance || (best === null && d <= bestDistance)) {
      best = { axis: 'v', k };
      bestDistance = d;
    }
  }
  for (let k = 1; k < h; k++) {
    const d = segmentDistance(px, py, o.x, o.x + w * c, o.y + k * c);
    if (d < bestDistance || (best === null && d <= bestDistance)) {
      best = { axis: 'h', k };
      bestDistance = d;
    }
  }
  return best;
}

/** Punch mode: the stack position under the touch, with `PUNCH_SLOP` dp around the stack. */
export function cellHit(
  layout: PlayLayout,
  w: number,
  h: number,
  px: number,
  py: number,
): Point | null {
  'worklet';
  const o = stackOrigin(layout, w, h);
  const c = layout.cell;
  const rx = px - o.x;
  const ry = py - o.y;
  if (rx < -PUNCH_SLOP || ry < -PUNCH_SLOP || rx > w * c + PUNCH_SLOP || ry > h * c + PUNCH_SLOP)
    return null;
  return {
    x: Math.min(w - 1, Math.max(0, Math.floor(rx / c))),
    y: Math.min(h - 1, Math.max(0, Math.floor(ry / c))),
  };
}

export interface CreaseLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The crease's line across the whole stack, in canvas coordinates. */
export function creaseLine(layout: PlayLayout, w: number, h: number, crease: Crease): CreaseLine {
  'worklet';
  const o = stackOrigin(layout, w, h);
  const c = layout.cell;
  if (crease.axis === 'v') {
    const x = o.x + crease.k * c;
    return { x1: x, y1: o.y, x2: x, y2: o.y + h * c };
  }
  const y = o.y + crease.k * c;
  return { x1: o.x, y1: y, x2: o.x + w * c, y2: y };
}

export type ArrowDirection = 'right' | 'left' | 'down' | 'up';

export interface ArrowButton {
  side: Side;
  direction: ArrowDirection;
  /** Top-left of the ARROW_SIZE square. */
  x: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number): number => {
  'worklet';
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
};

/**
 * The two fold buttons of a crease, one per side, each on the side that moves and pointing where
 * it goes. Vertical crease: both sit above the stack (→ left of the line, ← right of it).
 * Horizontal crease: both sit left of the stack (↓ above the line, ↑ below it). They stay inside
 * the board; on a full 8×8 sheet they may overlap the paper edge.
 */
export function arrowButtons(
  layout: PlayLayout,
  w: number,
  h: number,
  crease: Crease,
): [ArrowButton, ArrowButton] {
  'worklet';
  const o = stackOrigin(layout, w, h);
  const c = layout.cell;
  const { board } = layout;
  const minX = board.x + 2;
  const maxX = board.x + board.width - ARROW_SIZE - 2;
  const minY = board.y + 2;
  const maxY = board.y + board.height - ARROW_SIZE - 2;
  if (crease.axis === 'v') {
    const lineX = o.x + crease.k * c;
    const above = o.y - board.y;
    const below = board.y + board.height - (o.y + h * c);
    const y =
      above >= ARROW_SIZE + ARROW_GAP || above >= below
        ? clamp(o.y - ARROW_SIZE - ARROW_GAP, minY, maxY)
        : clamp(o.y + h * c + ARROW_GAP, minY, maxY);
    return [
      {
        side: 'L',
        direction: 'right',
        x: clamp(lineX - ARROW_SIZE - ARROW_GAP / 2, minX, maxX),
        y,
      },
      { side: 'R', direction: 'left', x: clamp(lineX + ARROW_GAP / 2, minX, maxX), y },
    ];
  }
  const lineY = o.y + crease.k * c;
  const leftRoom = o.x - board.x;
  const rightRoom = board.x + board.width - (o.x + w * c);
  const x =
    leftRoom >= ARROW_SIZE + ARROW_GAP || leftRoom >= rightRoom
      ? clamp(o.x - ARROW_SIZE - ARROW_GAP, minX, maxX)
      : clamp(o.x + w * c + ARROW_GAP, minX, maxX);
  return [
    { side: 'L', direction: 'down', x, y: clamp(lineY - ARROW_SIZE - ARROW_GAP / 2, minY, maxY) },
    { side: 'R', direction: 'up', x, y: clamp(lineY + ARROW_GAP / 2, minY, maxY) },
  ];
}
