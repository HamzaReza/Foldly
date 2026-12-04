/**
 * Hints and the unsolvability proof (spec §7.7, §11) on the device: the shared A* search runs from
 * the current state in slices of `SLICE_NODES` nodes and yields to the UI between slices, so no
 * slice blocks the JS thread for long. The node budget (not a clock) decides `capped`, so a hint
 * is the same on every device.
 */
import {
  DEFAULT_NODE_BUDGET,
  FoldSearch,
  searchStartFromState,
  SLICE_NODES,
  type FoldState,
  type GameAction,
  type SolveResult,
} from '@shared/fold';

import { punchesLeft, type Game } from './controller';

export type HintResult =
  | { kind: 'action'; action: GameAction }
  /** Proof that no solution remains within the cap: "Can't be solved from here." */
  | { kind: 'exhausted' }
  /** The budget ran out without an answer: "No hint found." */
  | { kind: 'capped' };

export interface SlicedSearch {
  promise: Promise<SolveResult | null>;
  /** Stops after the current slice; the promise resolves with null. */
  cancel: () => void;
}

export interface SlicedSearchOptions {
  nodeBudget?: number;
  sliceNodes?: number;
  /** Schedules the next slice (defaults to a zero-delay timer, which lets the UI run first). */
  schedule?: (next: () => void) => void;
}

const defaultSchedule = (next: () => void): void => {
  setTimeout(next, 0);
};

export function startSlicedSearch(game: Game, options: SlicedSearchOptions = {}): SlicedSearch {
  const search = new FoldSearch(
    searchStartFromState(game.state, game.level.target, punchesLeft(game)),
    { nodeBudget: options.nodeBudget ?? DEFAULT_NODE_BUDGET },
  );
  const slice = options.sliceNodes ?? SLICE_NODES;
  const schedule = options.schedule ?? defaultSchedule;
  let cancelled = false;
  const promise = new Promise<SolveResult | null>((resolve) => {
    const run = (): void => {
      if (cancelled) {
        resolve(null);
        return;
      }
      const result = search.step(slice);
      if (result !== null) resolve(result);
      else schedule(run);
    };
    schedule(run);
  });
  return {
    promise,
    cancel: () => {
      cancelled = true;
    },
  };
}

export function hintFromResult(result: SolveResult): HintResult {
  if (result.status === 'solved') {
    const action = result.actions[0];
    // A solved search from a non-won state always has a first action.
    return action === undefined ? { kind: 'capped' } : { kind: 'action', action };
  }
  return { kind: result.status };
}

/** A paid hint and the board it was for. */
export interface ShownHint {
  state: FoldState;
  action: GameAction;
}

/**
 * The last paid hint, when the board is exactly the one it was for (nothing changed since, or Undo
 * came back to it: states are immutable, so identity is exact). Shown again for free.
 */
export const repeatHint = (last: ShownHint | null, game: Game): GameAction | null =>
  last !== null && last.state === game.state ? last.action : null;
