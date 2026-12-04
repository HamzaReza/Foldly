import { foldCoord } from './fold';
import { cellsToBits } from './grid';
import type { FoldState, Side } from './types';

/**
 * A vertical fold only moves x and moves every cell of a column together (and likewise for rows),
 * so a fold configuration is fully described by where each original column and row sits. Each axis
 * packs into one integer: 3 bits per column/row (≤ 8), value = current coordinate.
 */
export const BITS_PER_COORD = 3;

export const axisValue = (code: number, i: number): number => (code >>> (BITS_PER_COORD * i)) & 7;

export function encodeAxis(values: ArrayLike<number>): number {
  let code = 0;
  for (let i = 0; i < values.length; i++) code |= (values[i]! & 7) << (BITS_PER_COORD * i);
  return code >>> 0;
}

export function foldAxisCode(code: number, n: number, size: number, k: number, side: Side): number {
  let out = 0;
  for (let i = 0; i < n; i++) {
    out |= foldCoord(axisValue(code, i), size, k, side) << (BITS_PER_COORD * i);
  }
  return out >>> 0;
}

export function mirrorAxisCode(code: number, n: number, size: number): number {
  let out = 0;
  for (let i = 0; i < n; i++) out |= (size - 1 - axisValue(code, i)) << (BITS_PER_COORD * i);
  return out >>> 0;
}

/**
 * A configuration and its mirror image have the same layer groups at mirrored positions, and their
 * futures mirror each other, so they are logically equivalent. The canonical code is the smaller one.
 */
export function canonicalAxisCode(code: number, n: number, size: number): number {
  const m = mirrorAxisCode(code, n, size);
  return m < code ? m : code;
}

export interface AxisConfig {
  xc: number;
  yc: number;
  cw: number;
  ch: number;
}

export function configFromState(state: FoldState): AxisConfig {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let c = 0; c < state.w0; c++) xs.push(state.x[c]!);
  for (let r = 0; r < state.h0; r++) ys.push(state.y[r * state.w0]!);
  return { xc: encodeAxis(xs), yc: encodeAxis(ys), cw: state.w, ch: state.h };
}

export function signatureKey(
  xc: number,
  yc: number,
  w0: number,
  h0: number,
  cw: number,
  ch: number,
  lo: number,
  hi: number,
): string {
  return `${canonicalAxisCode(xc, w0, cw)},${canonicalAxisCode(yc, h0, ch)},${lo},${hi}`;
}

/** Canonical signature of a game state: positions (up to mirror) + holed set. back/z excluded. */
export function stateSignature(state: FoldState): string {
  const { xc, yc, cw, ch } = configFromState(state);
  const [lo, hi] = cellsToBits(state.holed);
  return signatureKey(xc, yc, state.w0, state.h0, cw, ch, lo, hi);
}
