import { foldState, isValidFold } from './fold';
import { canPunch, punchState } from './punch';
import type { FoldState, GameAction } from './types';

export function createState(w: number, h: number): FoldState {
  const n = w * h;
  const x = new Int16Array(n);
  const y = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i % w;
    y[i] = Math.floor(i / w);
  }
  return {
    w0: w,
    h0: h,
    w,
    h,
    x,
    y,
    back: new Uint8Array(n),
    z: new Int16Array(n),
    holed: new Uint8Array(n),
  };
}

export function isActionValid(state: FoldState, action: GameAction): boolean {
  return action.t === 'fold' ? isValidFold(state, action) : canPunch(state, action.x, action.y);
}

/** Applies a fold or punch; returns null when the action is not legal on this state. */
export function applyAction(state: FoldState, action: GameAction): FoldState | null {
  if (!isActionValid(state, action)) return null;
  return action.t === 'fold'
    ? foldState(state, action)
    : punchState(state, action.x, action.y).state;
}

/** True when the holed set equals the target exactly. */
export function isWon(state: FoldState, target: Uint8Array): boolean {
  for (let i = 0; i < target.length; i++)
    if ((state.holed[i] ? 1 : 0) !== (target[i] ? 1 : 0)) return false;
  return true;
}

/** True when some holed cell is outside the target (an over-punch; only Undo removes it). */
export function hasOverPunch(state: FoldState, target: Uint8Array): boolean {
  for (let i = 0; i < target.length; i++) if (state.holed[i] && !target[i]) return true;
  return false;
}
