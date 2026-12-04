import type { FoldState } from './types';

export const isInStack = (state: FoldState, x: number, y: number): boolean =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < state.w && y < state.h;

/** Original cell ids currently stacked at (x, y). */
export function cellsAt(state: FoldState, x: number, y: number): number[] {
  const out: number[] = [];
  const n = state.w0 * state.h0;
  for (let i = 0; i < n; i++) if (state.x[i] === x && state.y[i] === y) out.push(i);
  return out;
}

/** A position can be punched when it is on the stack and at least one layer there is not holed yet. */
export function canPunch(state: FoldState, x: number, y: number): boolean {
  if (!isInStack(state, x, y)) return false;
  return cellsAt(state, x, y).some((i) => !state.holed[i]);
}

export interface PunchResult {
  state: FoldState;
  /** Every cell at the punched position (for animation and the minimap). */
  affected: number[];
  /** Cells that were not holed before this punch. */
  newlyHoled: number[];
}

/** Pure punch through every layer at (x, y). The caller checks `canPunch` first. */
export function punchState(state: FoldState, x: number, y: number): PunchResult {
  const affected = cellsAt(state, x, y);
  const holed = new Uint8Array(state.holed);
  const newlyHoled: number[] = [];
  for (const i of affected) {
    if (!holed[i]) newlyHoled.push(i);
    holed[i] = 1;
  }
  return {
    state: {
      ...state,
      x: new Int16Array(state.x),
      y: new Int16Array(state.y),
      back: new Uint8Array(state.back),
      z: new Int16Array(state.z),
      holed,
    },
    affected,
    newlyHoled,
  };
}
