import { applyAction, createState, isWon } from './state';
import type { FoldState, GameAction, Level } from './types';

/** f: fold (axis 0 = v, 1 = h; side 0 = L, 1 = R), p: punch, u: undo, h: hint used. */
export type ReplayAction =
  | readonly ['f', 0 | 1, number, 0 | 1]
  | readonly ['p', number, number]
  | readonly ['u']
  | readonly ['h'];

export interface Replay {
  v: 1;
  dateKey: string;
  actions: ReplayAction[];
}

export interface ReplayResult {
  ok: boolean;
  /** Counted actions: folds + punches + undos + hints. */
  actions: number;
  /** Punches on the board at the end (after undos). */
  punches: number;
  won: boolean;
  reason?:
    | 'too_long'
    | 'bad_action'
    | 'illegal_fold'
    | 'illegal_punch'
    | 'over_cap'
    | 'nothing_to_undo'
    | 'after_win';
}

export const MAX_REPLAY_ACTIONS = 60;

export function toReplayAction(a: GameAction): ReplayAction {
  return a.t === 'fold'
    ? ['f', a.axis === 'v' ? 0 : 1, a.k, a.side === 'L' ? 0 : 1]
    : ['p', a.x, a.y];
}

export function fromReplayAction(a: ReplayAction): GameAction | null {
  if (a[0] === 'f')
    return { t: 'fold', axis: a[1] === 0 ? 'v' : 'h', k: a[2], side: a[3] === 0 ? 'L' : 'R' };
  if (a[0] === 'p') return { t: 'punch', x: a[1], y: a[2] };
  return null;
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function isWellFormed(a: unknown): a is ReplayAction {
  if (!Array.isArray(a)) return false;
  switch (a[0]) {
    case 'f':
      return (
        a.length === 4 && (a[1] === 0 || a[1] === 1) && isInt(a[2]) && (a[3] === 0 || a[3] === 1)
      );
    case 'p':
      return a.length === 3 && isInt(a[1]) && isInt(a[2]);
    case 'u':
    case 'h':
      return a.length === 1;
    default:
      return false;
  }
}

/** Replays with the same pure engine the game uses; any illegal step rejects the whole replay. */
export function validateReplay(level: Level, replay: { actions: unknown }): ReplayResult {
  const fail = (reason: ReplayResult['reason'], actions = 0, punches = 0): ReplayResult => ({
    ok: false,
    actions,
    punches,
    won: false,
    reason,
  });
  if (!Array.isArray(replay.actions)) return fail('bad_action');
  if (replay.actions.length > MAX_REPLAY_ACTIONS) return fail('too_long');

  const stack: { state: FoldState; punches: number }[] = [];
  let state = createState(level.w, level.h);
  let punches = 0;
  let won = false;
  let count = 0;
  for (const raw of replay.actions) {
    if (won) return fail('after_win', count, punches);
    if (!isWellFormed(raw)) return fail('bad_action', count, punches);
    count++;
    if (raw[0] === 'h') continue;
    if (raw[0] === 'u') {
      const prev = stack.pop();
      if (!prev) return fail('nothing_to_undo', count, punches);
      state = prev.state;
      punches = prev.punches;
      continue;
    }
    const action = fromReplayAction(raw)!;
    if (action.t === 'punch' && punches >= level.punchCap) return fail('over_cap', count, punches);
    const next = applyAction(state, action);
    if (!next) return fail(action.t === 'fold' ? 'illegal_fold' : 'illegal_punch', count, punches);
    stack.push({ state, punches });
    state = next;
    if (action.t === 'punch') {
      punches++;
      won = isWon(state, level.target);
    }
  }
  return { ok: true, actions: count, punches, won };
}
