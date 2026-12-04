/**
 * Game controller (spec §6, §11), pure: owns the fold state, the undo stack, the counters and the
 * replay log. Every function returns a new `Game`; nothing here touches React, stores or timers,
 * so the same reducers rebuild a game exactly from its persisted log after the app is killed.
 *
 * Action counter: actions = folds made + punches made + undos made + hints used. Undo reverts the
 * board but keeps the undone action counted and adds one for itself; restart resets the counters
 * (Extra Punches already bought stay, see docs/DECISIONS.md).
 */
import { ECONOMY } from '@/config/economy';
import {
  canPunch,
  createState,
  foldState,
  fromReplayAction,
  hasOverPunch,
  isValidFold,
  isWon,
  punchState,
  starsFor,
  threeStarMax,
  toReplayAction,
  twoStarMax,
  type FoldAction,
  type FoldState,
  type GameAction,
  type Level,
  type ReplayAction,
  type Stars,
} from '@shared/fold';

export interface HistoryEntry {
  /** The state before the action. */
  before: FoldState;
  action: GameAction;
}

export interface Game {
  levelNumber: number;
  level: Level;
  state: FoldState;
  /** Actions currently on the board, oldest first (Undo pops the last one). */
  history: readonly HistoryEntry[];
  folds: number;
  punches: number;
  undos: number;
  hints: number;
  /** Extra Punches used on this level; each raises the punch cap by one. */
  extraPunches: number;
  /** Extra Punches added since the level was opened or restarted (Restart asks first when > 0). */
  attemptExtraPunches: number;
  /** Every counted action in order, including undos (`u`) and hints (`h`). */
  log: readonly ReplayAction[];
  won: boolean;
}

/** What is persisted to resume a level exactly (spec §11). */
export interface GameSnapshot {
  level: number;
  extraPunches: number;
  /** Of those, added in the current attempt (absent in older snapshots: 0). */
  attemptExtraPunches?: number;
  log: ReplayAction[];
}

export function createGame(levelNumber: number, level: Level, extraPunches = 0): Game {
  return {
    levelNumber,
    level,
    state: createState(level.w, level.h),
    history: [],
    folds: 0,
    punches: 0,
    undos: 0,
    hints: 0,
    extraPunches,
    attemptExtraPunches: 0,
    log: [],
    won: false,
  };
}

export const actionCount = (g: Game): number => g.folds + g.punches + g.undos + g.hints;

export const punchCap = (g: Game): number => g.level.punchCap + g.extraPunches;

/** Punches currently on the board (undone punches no longer count against the cap). */
export const punchesUsed = (g: Game): number =>
  g.history.reduce((n, entry) => n + (entry.action.t === 'punch' ? 1 : 0), 0);

export const punchesLeft = (g: Game): number => Math.max(0, punchCap(g) - punchesUsed(g));

export const currentStars = (g: Game): Stars => starsFor(actionCount(g), g.level.parActions);

/** The action count that still keeps the current star rating, or null at one star. */
export function starLimit(g: Game): number | null {
  const stars = currentStars(g);
  if (stars === 3) return threeStarMax(g.level.parActions);
  if (stars === 2) return twoStarMax(g.level.parActions);
  return null;
}

export const canUndo = (g: Game): boolean => !g.won && g.history.length > 0;

export const canAddExtraPunch = (g: Game): boolean =>
  !g.won && g.extraPunches < ECONOMY.extraPunchesPerLevelMax;

export function fold(g: Game, action: FoldAction): Game | null {
  if (g.won || !isValidFold(g.state, action)) return null;
  return {
    ...g,
    state: foldState(g.state, action),
    history: [...g.history, { before: g.state, action }],
    folds: g.folds + 1,
    log: [...g.log, toReplayAction(action)],
  };
}

export interface PunchOutcome {
  game: Game;
  /** Every original cell at the punched position. */
  affected: number[];
  /** Cells that were not holed before. */
  newlyHoled: number[];
}

/** Why a punch tap does nothing. */
export type PunchRefusal = 'won' | 'cap' | 'blocked';

export function punchRefusal(g: Game, x: number, y: number): PunchRefusal | null {
  if (g.won) return 'won';
  if (!canPunch(g.state, x, y)) return 'blocked';
  if (punchesLeft(g) <= 0) return 'cap';
  return null;
}

export function punch(g: Game, x: number, y: number): PunchOutcome | null {
  if (punchRefusal(g, x, y) !== null) return null;
  const result = punchState(g.state, x, y);
  const action: GameAction = { t: 'punch', x, y };
  return {
    game: {
      ...g,
      state: result.state,
      history: [...g.history, { before: g.state, action }],
      punches: g.punches + 1,
      log: [...g.log, toReplayAction(action)],
      won: isWon(result.state, g.level.target),
    },
    affected: result.affected,
    newlyHoled: result.newlyHoled,
  };
}

export interface UndoOutcome {
  game: Game;
  /** The action that was reverted. */
  undone: HistoryEntry;
}

export function undo(g: Game): UndoOutcome | null {
  if (!canUndo(g)) return null;
  const undone = g.history[g.history.length - 1]!;
  return {
    game: {
      ...g,
      state: undone.before,
      history: g.history.slice(0, -1),
      undos: g.undos + 1,
      log: [...g.log, ['u']],
    },
    undone,
  };
}

/** A hint was shown (only called when the solver found one). */
export function recordHint(g: Game): Game {
  return { ...g, hints: g.hints + 1, log: [...g.log, ['h']] };
}

export function addExtraPunch(g: Game): Game | null {
  if (!canAddExtraPunch(g)) return null;
  return {
    ...g,
    extraPunches: g.extraPunches + 1,
    attemptExtraPunches: g.attemptExtraPunches + 1,
  };
}

export const restart = (g: Game): Game => createGame(g.levelNumber, g.level, g.extraPunches);

/** A hint or an Extra Punch was used in this attempt, so Restart confirms first. */
export const usedPowerUp = (g: Game): boolean => g.hints > 0 || g.attemptExtraPunches > 0;

export const hasWrongHole = (g: Game): boolean => hasOverPunch(g.state, g.level.target);

/**
 * Cheap stuck check (spec §11): the cap is used up and the pattern does not match. The full
 * unsolvability proof runs separately through the sliced solver.
 */
export const isOutOfPunches = (g: Game): boolean => !g.won && punchesLeft(g) === 0;

/**
 * Why the player is stuck: the cap is used up, the solver proved no solution within the cap, or a
 * hole sits outside the pattern (only Undo removes it, so an Extra Punch cannot help).
 */
export type StuckReason = 'noPunches' | 'unsolvable' | 'wrongHole';

/** Stuck without a search: a hole outside the target first, then the cap used up; else null. */
export function quickStuckReason(g: Game): StuckReason | null {
  if (g.won) return null;
  if (hasWrongHole(g)) return 'wrongHole';
  if (isOutOfPunches(g)) return 'noPunches';
  return null;
}

export const snapshotOf = (g: Game): GameSnapshot => ({
  level: g.levelNumber,
  extraPunches: g.extraPunches,
  attemptExtraPunches: g.attemptExtraPunches,
  log: [...g.log],
});

/** Applies one logged action with the same reducers as live play; null if it is illegal. */
export function applyLogged(g: Game, entry: ReplayAction): Game | null {
  switch (entry[0]) {
    case 'u':
      return undo(g)?.game ?? null;
    case 'h':
      return g.won ? null : recordHint(g);
    case 'f':
    case 'p': {
      const action = fromReplayAction(entry);
      if (action === null) return null;
      return action.t === 'fold' ? fold(g, action) : (punch(g, action.x, action.y)?.game ?? null);
    }
  }
}

/**
 * Rebuilds a game from its snapshot. Returns null when the snapshot does not belong to this level
 * or any logged action is illegal (the caller then starts the level fresh).
 */
export function restoreGame(
  levelNumber: number,
  level: Level,
  snapshot: GameSnapshot,
): Game | null {
  if (snapshot.level !== levelNumber) return null;
  const extra = Math.min(
    Math.max(0, Math.floor(snapshot.extraPunches)),
    ECONOMY.extraPunchesPerLevelMax,
  );
  const attemptExtra = Math.min(
    Math.max(0, Math.floor(snapshot.attemptExtraPunches ?? 0)),
    extra,
  );
  let g: Game | null = { ...createGame(levelNumber, level, extra), attemptExtraPunches: attemptExtra };
  for (const entry of snapshot.log) {
    if (g === null || g.won) return null;
    g = applyLogged(g, entry);
  }
  return g;
}

export interface FoldRecord {
  /** The state before the fold. */
  before: FoldState;
  action: FoldAction;
}

/** The folds currently on the board, in the order they were made (the win reveal undoes them). */
export function foldsOnBoard(g: Game): FoldRecord[] {
  const out: FoldRecord[] = [];
  for (const entry of g.history) {
    if (entry.action.t === 'fold') out.push({ before: entry.before, action: entry.action });
  }
  return out;
}

/** Game inputs that wait while an animation runs (spec §2, §10: queue length 1). */
export type GameInput =
  | { kind: 'fold'; action: FoldAction }
  | { kind: 'punch'; x: number; y: number }
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'undo' }
  | { kind: 'hint' };

/**
 * Input gate with a queue of length 1: while busy, the newest input replaces any waiting one;
 * `finish` ends the animation and hands back the waiting input (if any) to apply next.
 */
export class InputGate {
  private busy = false;
  private waiting: GameInput | null = null;

  get isBusy(): boolean {
    return this.busy;
  }

  get pending(): GameInput | null {
    return this.waiting;
  }

  /** Returns the input to apply now, or null when it was queued. */
  submit(input: GameInput): GameInput | null {
    if (!this.busy) return input;
    this.waiting = input;
    return null;
  }

  start(): void {
    this.busy = true;
  }

  finish(): GameInput | null {
    this.busy = false;
    const next = this.waiting;
    this.waiting = null;
    return next;
  }

  /** Restart, level change: drop everything. */
  reset(): void {
    this.busy = false;
    this.waiting = null;
  }
}
