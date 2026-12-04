export const MIN_GRID = 3;
export const MAX_GRID = 8;
/** Every fold shrinks one side by at least 1, so a path can never hold more folds than this. */
export const MAX_FOLDS_NATURAL = (MAX_GRID - 1) * 2;

export const cellId = (x: number, y: number, w: number): number => y * w + x;

export function popcount32(v: number): number {
  let n = v >>> 0;
  n = n - ((n >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export const ceilDiv = (a: number, b: number): number => Math.floor((a + b - 1) / b);

/** Packs a 0/1 cell array (≤ 64 cells) into two unsigned 32-bit words. */
export function cellsToBits(cells: ArrayLike<number>): [number, number] {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    if (i < 32) lo |= 1 << i;
    else hi |= 1 << (i - 32);
  }
  return [lo >>> 0, hi >>> 0];
}

export function bitsToCells(lo: number, hi: number, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = i < 32 ? (lo >>> i) & 1 : (hi >>> (i - 32)) & 1;
  }
  return out;
}

export function countCells(cells: ArrayLike<number>): number {
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i]) n++;
  return n;
}
