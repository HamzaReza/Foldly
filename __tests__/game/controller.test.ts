import {
  actionCount,
  addExtraPunch,
  applyLogged,
  canUndo,
  createGame,
  currentStars,
  fold,
  foldsOnBoard,
  InputGate,
  isOutOfPunches,
  punch,
  punchCap,
  punchesLeft,
  punchesUsed,
  punchRefusal,
  recordHint,
  restart,
  restoreGame,
  snapshotOf,
  starLimit,
  undo,
  type Game,
} from '../../src/game/controller';
import { getLevel } from '../../src/game/levels';
import { tutorialStep } from '../../src/game/tutorial';
import { solveLevel, type FoldAction, type GameAction } from '../../shared/fold';

const level1 = getLevel(1);

/** Applies an engine action through the controller. */
function play(g: Game, a: GameAction): Game {
  const next = a.t === 'fold' ? fold(g, a) : punch(g, a.x, a.y)?.game;
  if (!next) throw new Error(`illegal ${JSON.stringify(a)}`);
  return next;
}

const solution = (n: number): GameAction[] => solveLevel(getLevel(n)).actions;

describe('controller: rules and counters', () => {
  test('playing the solver solution wins in par actions with 3 stars', () => {
    for (const n of [1, 6, 21, 61]) {
      let g = createGame(n, getLevel(n));
      for (const a of solution(n)) g = play(g, a);
      expect(g.won).toBe(true);
      expect(actionCount(g)).toBe(getLevel(n).parActions);
      expect(currentStars(g)).toBe(3);
    }
  });

  test('actions = folds + punches + undos + hints; undo keeps the undone action and adds one', () => {
    const [f] = solution(1) as [FoldAction];
    let g = createGame(1, level1);
    g = play(g, f);
    expect(actionCount(g)).toBe(1);
    const u = undo(g)!;
    expect(u.undone.action).toEqual(f);
    g = u.game;
    expect(g.folds).toBe(1);
    expect(g.undos).toBe(1);
    expect(actionCount(g)).toBe(2);
    expect(g.state.w).toBe(level1.w);
    g = recordHint(g);
    expect(actionCount(g)).toBe(3);
    expect(g.log).toEqual([
      ['f', f.axis === 'v' ? 0 : 1, f.k, f.side === 'L' ? 0 : 1],
      ['u'],
      ['h'],
    ]);
  });

  test('undo of a punch frees its slot under the cap but keeps it counted', () => {
    let g = createGame(1, level1);
    g = punch(g, 0, 0)!.game;
    expect(punchesUsed(g)).toBe(1);
    expect(punchesLeft(g)).toBe(0);
    expect(isOutOfPunches(g)).toBe(true);
    expect(punchRefusal(g, 1, 1)).toBe('cap');
    g = undo(g)!.game;
    expect(punchesUsed(g)).toBe(0);
    expect(g.punches).toBe(1);
    expect(actionCount(g)).toBe(2);
    expect(g.state.holed.every((v) => v === 0)).toBe(true);
  });

  test('illegal folds, already-holed spots and nothing-to-undo are refused', () => {
    const g = createGame(1, level1);
    expect(fold(g, { t: 'fold', axis: 'v', k: 0, side: 'L' })).toBeNull();
    expect(fold(g, { t: 'fold', axis: 'h', k: 3, side: 'R' })).toBeNull();
    expect(undo(g)).toBeNull();
    expect(canUndo(g)).toBe(false);
    const withExtra = addExtraPunch(g)!;
    const once = punch(withExtra, 1, 1)!.game;
    expect(punchRefusal(once, 1, 1)).toBe('blocked');
    expect(punch(once, 1, 1)).toBeNull();
    expect(punchRefusal(once, 5, 5)).toBe('blocked');
  });

  test('after the win nothing else is accepted', () => {
    let g = createGame(1, level1);
    for (const a of solution(1)) g = play(g, a);
    expect(g.won).toBe(true);
    expect(canUndo(g)).toBe(false);
    expect(punchRefusal(g, 0, 0)).toBe('won');
    expect(fold(g, { t: 'fold', axis: 'v', k: 1, side: 'L' })).toBeNull();
    expect(addExtraPunch(g)).toBeNull();
  });

  test('Extra Punch raises the cap by one, at most twice per level, and survives restart', () => {
    let g = createGame(1, level1);
    expect(punchCap(g)).toBe(level1.punchCap);
    g = addExtraPunch(g)!;
    g = addExtraPunch(g)!;
    expect(punchCap(g)).toBe(level1.punchCap + 2);
    expect(addExtraPunch(g)).toBeNull();
    g = play(g, { t: 'punch', x: 0, y: 0 });
    const fresh = restart(g);
    expect(fresh.extraPunches).toBe(2);
    expect(actionCount(fresh)).toBe(0);
    expect(fresh.history).toHaveLength(0);
    expect(fresh.log).toHaveLength(0);
  });

  test('star limit follows the integer thresholds', () => {
    let g = createGame(1, level1); // par 2: 3★ ≤ 3, 2★ ≤ 4
    expect(starLimit(g)).toBe(3);
    for (let i = 0; i < 4; i++) g = recordHint(g);
    expect(currentStars(g)).toBe(2);
    expect(starLimit(g)).toBe(4);
    g = recordHint(g);
    expect(currentStars(g)).toBe(1);
    expect(starLimit(g)).toBeNull();
  });

  test('foldsOnBoard lists the folds still on the board, oldest first', () => {
    const n = 61;
    let g = createGame(n, getLevel(n));
    for (const a of solution(n)) g = play(g, a);
    const folds = foldsOnBoard(g);
    expect(folds.map((f) => f.action)).toEqual(solution(n).filter((a) => a.t === 'fold'));
    expect(folds[0]!.before.w).toBe(getLevel(n).w);
  });
});

describe('controller: snapshot and resume', () => {
  test('restoreGame rebuilds counters, holes and extra punches exactly', () => {
    const [f] = solution(1) as [FoldAction];
    let g = addExtraPunch(createGame(1, level1))!;
    g = play(g, f);
    g = undo(g)!.game;
    g = play(g, f);
    g = recordHint(g);
    g = play(g, { t: 'punch', x: 0, y: 0 });
    const snap = JSON.parse(JSON.stringify(snapshotOf(g)));
    const back = restoreGame(1, level1, snap)!;
    expect(back).not.toBeNull();
    expect(actionCount(back)).toBe(actionCount(g));
    expect([back.folds, back.punches, back.undos, back.hints]).toEqual([
      g.folds,
      g.punches,
      g.undos,
      g.hints,
    ]);
    expect(Array.from(back.state.holed)).toEqual(Array.from(g.state.holed));
    expect(Array.from(back.state.x)).toEqual(Array.from(g.state.x));
    expect(back.extraPunches).toBe(1);
    expect(back.won).toBe(g.won);
  });

  test('restoreGame refuses another level or an illegal log', () => {
    expect(restoreGame(2, getLevel(2), { level: 1, extraPunches: 0, log: [] })).toBeNull();
    expect(restoreGame(1, level1, { level: 1, extraPunches: 0, log: [['u']] })).toBeNull();
    expect(restoreGame(1, level1, { level: 1, extraPunches: 0, log: [['f', 0, 9, 0]] })).toBeNull();
    expect(restoreGame(1, level1, { level: 1, extraPunches: 9, log: [] })!.extraPunches).toBe(2);
  });

  test('applyLogged refuses actions after a win', () => {
    let g = createGame(1, level1);
    for (const a of solution(1)) g = play(g, a);
    expect(applyLogged(g, ['h'])).toBeNull();
  });
});

describe('tutorial guide', () => {
  test('levels 1–5 guide the fold first, then the punch; later levels have no guide', () => {
    for (let n = 1; n <= 5; n++) {
      let g = createGame(n, getLevel(n));
      const first = tutorialStep(g)!;
      expect(first.guide?.kind).toBe('fold');
      expect(first.caption).toBe('tutorial.fold');
      const f = first.guide as Extract<typeof first.guide, { kind: 'fold' }>;
      g = play(g, { t: 'fold', axis: f.axis, k: f.k, side: f.side });
      const second = tutorialStep(g)!;
      expect(second.guide?.kind).toBe('punch');
      const p = second.guide as Extract<typeof second.guide, { kind: 'punch' }>;
      g = play(g, { t: 'punch', x: p.x, y: p.y });
      expect(g.won).toBe(true);
    }
    expect(tutorialStep(createGame(6, getLevel(6)))).toBeNull();
  });

  test('a dead end in a guided level asks for Undo', () => {
    let g = createGame(1, level1);
    const wrong = [0, 1, 2]
      .flatMap((y) => [0, 1, 2].map((x) => ({ x, y })))
      .find(({ x, y }) => level1.target[y * 3 + x] === 0)!;
    g = punch(g, wrong.x, wrong.y)!.game;
    expect(tutorialStep(g)).toEqual({ guide: null, caption: 'tutorial.undo' });
  });
});

describe('InputGate (queue length 1)', () => {
  test('applies at once when idle', () => {
    const gate = new InputGate();
    expect(gate.submit({ kind: 'undo' })).toEqual({ kind: 'undo' });
  });

  test('while busy only the newest input waits, and finish hands it back once', () => {
    const gate = new InputGate();
    gate.start();
    expect(gate.isBusy).toBe(true);
    expect(gate.submit({ kind: 'tap', x: 1, y: 2 })).toBeNull();
    expect(gate.submit({ kind: 'punch', x: 3, y: 4 })).toBeNull();
    expect(gate.pending).toEqual({ kind: 'punch', x: 3, y: 4 });
    expect(gate.finish()).toEqual({ kind: 'punch', x: 3, y: 4 });
    expect(gate.isBusy).toBe(false);
    expect(gate.finish()).toBeNull();
  });

  test('reset drops the waiting input', () => {
    const gate = new InputGate();
    gate.start();
    gate.submit({ kind: 'hint' });
    gate.reset();
    expect(gate.isBusy).toBe(false);
    expect(gate.finish()).toBeNull();
  });
});
