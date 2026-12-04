/** Fold axis: `v` folds along a vertical crease (changes x), `h` along a horizontal one (changes y). */
export type Axis = 'v' | 'h';
/**
 * Which side moves. For `v`, `L` = columns x < k fold over onto the right, `R` = columns x >= k fold
 * over onto the left. For `h`, `L` = rows y < k (top), `R` = rows y >= k (bottom).
 */
export type Side = 'L' | 'R';

export interface FoldAction {
  t: 'fold';
  axis: Axis;
  k: number;
  side: Side;
}

export interface PunchAction {
  t: 'punch';
  x: number;
  y: number;
}

export type GameAction = FoldAction | PunchAction;

export interface Level {
  w: number;
  h: number;
  /** Length w*h, 1 = must be holed. */
  target: Uint8Array;
  punchCap: number;
  parActions: number;
  parPunches: number;
  parFolds: number;
  hard: boolean;
}

/** Arrays of length w0*h0, indexed by original cell id (y*w0 + x). */
export interface FoldState {
  w0: number;
  h0: number;
  /** Current stack size. */
  w: number;
  h: number;
  /** Current position of each original cell. */
  x: Int16Array;
  y: Int16Array;
  /** 1 if the cell currently shows its back side (parity of flips). */
  back: Uint8Array;
  /** Layer order for rendering only; never affects logic. */
  z: Int16Array;
  holed: Uint8Array;
}

export interface LevelConfig {
  w: number;
  h: number;
  /** Folds the generator applies (hard levels already include the extra fold). */
  folds: number;
  /** Punches the generator applies. */
  punches: number;
  minPar: number;
  minHoles: number;
  /** Upper bound on target holes, in percent of all cells. */
  maxHolesPct: number;
  hard: boolean;
}
