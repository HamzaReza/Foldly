import type { FoldAction, FoldState, Side } from './types';

export const foldedSize = (size: number, k: number): number => Math.max(k, size - k);

export const isMovingCoord = (v: number, k: number, side: Side): boolean =>
  side === 'L' ? v < k : v >= k;

/** Shift that brings the minimum coordinate back to 0 after reflecting the moving side. */
const foldShift = (size: number, k: number, side: Side): number =>
  side === 'L' ? -k : Math.max(0, size - 2 * k);

/** New coordinate on the folded axis: reflect the moving side across the crease, then shift. */
export function foldCoord(v: number, size: number, k: number, side: Side): number {
  const reflected = isMovingCoord(v, k, side) ? 2 * k - 1 - v : v;
  return reflected + foldShift(size, k, side);
}

export function isValidFold(state: FoldState, action: FoldAction): boolean {
  const size = action.axis === 'v' ? state.w : state.h;
  return (
    Number.isInteger(action.k) &&
    action.k >= 1 &&
    action.k <= size - 1 &&
    (action.side === 'L' || action.side === 'R')
  );
}

/** Pure fold. The caller checks `isValidFold` first. */
export function foldState(state: FoldState, action: FoldAction): FoldState {
  const n = state.w0 * state.h0;
  const vertical = action.axis === 'v';
  const size = vertical ? state.w : state.h;
  const coords = vertical ? state.x : state.y;
  const next = new Int16Array(coords.length);
  const back = new Uint8Array(state.back);
  const z = new Int16Array(state.z);

  let zMax = -1;
  let zMovedMax = -1;
  for (let i = 0; i < n; i++) {
    const zi = state.z[i]!;
    if (zi > zMax) zMax = zi;
    if (isMovingCoord(coords[i]!, action.k, action.side) && zi > zMovedMax) zMovedMax = zi;
  }
  for (let i = 0; i < n; i++) {
    const v = coords[i]!;
    next[i] = foldCoord(v, size, action.k, action.side);
    if (isMovingCoord(v, action.k, action.side)) {
      back[i] = back[i] ? 0 : 1;
      // The flap's layer order inverts as it flips over onto the top of the stack.
      z[i] = zMax + 1 + (zMovedMax - state.z[i]!);
    }
  }
  const newSize = foldedSize(size, action.k);
  return {
    ...state,
    w: vertical ? newSize : state.w,
    h: vertical ? state.h : newSize,
    x: vertical ? next : new Int16Array(state.x),
    y: vertical ? new Int16Array(state.y) : next,
    back,
    z,
    holed: new Uint8Array(state.holed),
  };
}
