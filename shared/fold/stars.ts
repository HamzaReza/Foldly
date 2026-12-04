import { ceilDiv } from './grid';

export type Stars = 1 | 2 | 3;

export const threeStarMax = (par: number): number => ceilDiv(par * 13, 10);
export const twoStarMax = (par: number): number => ceilDiv(par * 18, 10);

/** Integer-only star thresholds: ≤ ceil(par×1.3) → 3, ≤ ceil(par×1.8) → 2, else 1. */
export function starsFor(actions: number, par: number): Stars {
  if (actions <= threeStarMax(par)) return 3;
  if (actions <= twoStarMax(par)) return 2;
  return 1;
}
