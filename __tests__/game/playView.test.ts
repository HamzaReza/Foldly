import {
  addExtraPunch,
  createGame,
  fold,
  punch,
  quickStuckReason,
  recordHint,
  restart,
  restoreGame,
  snapshotOf,
  undo,
  usedPowerUp,
  type Game,
} from '../../src/game/controller';
import { repeatHint, type ShownHint } from '../../src/game/hints';
import { getLevel } from '../../src/game/levels';
import { modeFor, preselectedCrease, tutorialView } from '../../src/game/playView';
import { encodeCrease, NO_CREASE } from '../../src/render/layout';
import { solveLevel, type FoldAction, type GameAction } from '../../shared/fold';

function play(g: Game, a: GameAction): Game {
  const next = a.t === 'fold' ? fold(g, a) : punch(g, a.x, a.y)?.game;
  if (!next) throw new Error(`illegal ${JSON.stringify(a)}`);
  return next;
}

const firstFold = (n: number): FoldAction => {
  const a = solveLevel(getLevel(n)).actions[0];
  if (a?.t !== 'fold') throw new Error(`level ${n} does not start with a fold`);
  return a;
};

/** Folds a w×h sheet down to one cell by halving each axis at k = 1 until it is 1 wide/tall. */
function foldToOneCell(g: Game): Game {
  let out = g;
  while (out.state.w > 1) out = fold(out, { t: 'fold', axis: 'v', k: 1, side: 'R' })!;
  while (out.state.h > 1) out = fold(out, { t: 'fold', axis: 'h', k: 1, side: 'R' })!;
  return out;
}

describe('toolbar mode after an action', () => {
  test('guided levels follow the guide: Fold for the fold step, Punch after it, Fold after Undo', () => {
    const start = createGame(2, getLevel(2));
    expect(modeFor(start, tutorialView(start))).toBe('fold');
    const folded = play(start, firstFold(2));
    expect(modeFor(folded, tutorialView(folded))).toBe('punch');
    const back = undo(folded)!.game;
    expect(modeFor(back, tutorialView(back))).toBe('fold');
  });

  test("normal levels keep the player's mode, except a single-cell stack switches to Punch", () => {
    const start = createGame(6, getLevel(6));
    expect(modeFor(start, tutorialView(start))).toBeNull();
    const halfway = play(start, firstFold(6));
    expect(modeFor(halfway, tutorialView(halfway))).toBeNull();
    const single = foldToOneCell(start);
    expect([single.state.w, single.state.h]).toEqual([1, 1]);
    expect(modeFor(single, tutorialView(single))).toBe('punch');
  });
});

describe('level 1 crease pre-selection', () => {
  test('pre-selected at the start and again after Restart, not after a fold or on other levels', () => {
    const start = createGame(1, getLevel(1));
    const f = firstFold(1);
    const code = encodeCrease({ axis: f.axis, k: f.k });
    expect(preselectedCrease(start, tutorialView(start))).toBe(code);
    const folded = play(start, f);
    expect(preselectedCrease(folded, tutorialView(folded))).toBe(NO_CREASE);
    const restarted = restart(folded);
    expect(preselectedCrease(restarted, tutorialView(restarted))).toBe(code);
    const level2 = createGame(2, getLevel(2));
    expect(preselectedCrease(level2, tutorialView(level2))).toBe(NO_CREASE);
  });
});

describe('stuck reasons', () => {
  test('a hole outside the target wins over the cap; cap alone is noPunches; else null', () => {
    const level = getLevel(1);
    const fresh = createGame(1, level);
    expect(quickStuckReason(fresh)).toBeNull();
    const off = Array.from(level.target).findIndex((v) => v === 0);
    const wrong = punch(fresh, off % level.w, Math.floor(off / level.w))!.game;
    expect(quickStuckReason(wrong)).toBe('wrongHole');
    // Still wrong with punches left after an Extra Punch: Extra Punch cannot help.
    expect(quickStuckReason(addExtraPunch(wrong)!)).toBe('wrongHole');
    const on = Array.from(level.target).findIndex((v) => v === 1);
    const capped = punch(fresh, on % level.w, Math.floor(on / level.w))!.game;
    expect(capped.won).toBe(false);
    expect(quickStuckReason(capped)).toBe('noPunches');
  });
});

describe('repeated hint', () => {
  test('free again on the same board or after Undo returns to it, not after a change', () => {
    const start = createGame(6, getLevel(6));
    const action = firstFold(6);
    const hinted = recordHint(start);
    const last: ShownHint = { state: hinted.state, action };
    expect(repeatHint(last, hinted)).toEqual(action);
    const moved = play(hinted, action);
    expect(repeatHint(last, moved)).toBeNull();
    expect(repeatHint(last, undo(moved)!.game)).toEqual(action);
    expect(repeatHint(null, hinted)).toBeNull();
  });
});

describe('Restart confirmation', () => {
  test('asked only after a hint or an Extra Punch in this attempt, survives a kill', () => {
    const start = createGame(6, getLevel(6));
    expect(usedPowerUp(play(start, firstFold(6)))).toBe(false);
    expect(usedPowerUp(recordHint(start))).toBe(true);
    const extra = addExtraPunch(start)!;
    expect(usedPowerUp(extra)).toBe(true);
    const restored = restoreGame(6, getLevel(6), JSON.parse(JSON.stringify(snapshotOf(extra))))!;
    expect(usedPowerUp(restored)).toBe(true);
    // Restart keeps the bought Extra Punch but starts a new attempt.
    const again = restart(extra);
    expect(again.extraPunches).toBe(1);
    expect(usedPowerUp(again)).toBe(false);
    // Snapshots from before this field existed restore as "no power-up in this attempt".
    const legacy = restoreGame(6, getLevel(6), { level: 6, extraPunches: 1, log: [] })!;
    expect(usedPowerUp(legacy)).toBe(false);
  });
});
