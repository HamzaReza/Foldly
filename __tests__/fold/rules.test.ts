import {
  buildShareText,
  decodeLevel,
  MAX_REPLAY_ACTIONS,
  solveLevel,
  starsFor,
  threeStarMax,
  toReplayAction,
  twoStarMax,
  validateReplay,
  type ReplayAction,
} from '../../shared/fold';
import { LEVEL_DATA } from '../../src/game/levels.generated';

describe('stars', () => {
  test('integer thresholds ceil(par×1.3) and ceil(par×1.8)', () => {
    expect(threeStarMax(5)).toBe(7); // 6.5 → 7
    expect(twoStarMax(5)).toBe(9);
    expect(threeStarMax(10)).toBe(13);
    expect(twoStarMax(10)).toBe(18);
    expect(starsFor(7, 5)).toBe(3);
    expect(starsFor(8, 5)).toBe(2);
    expect(starsFor(9, 5)).toBe(2);
    expect(starsFor(10, 5)).toBe(1);
    expect(starsFor(2, 2)).toBe(3);
    expect(starsFor(3, 2)).toBe(3);
    expect(starsFor(4, 2)).toBe(2);
  });
});

describe('replay validation', () => {
  const level = decodeLevel(LEVEL_DATA[29]!);
  const solution = solveLevel(level).actions.map(toReplayAction);

  test('accepts the optimal solution as a win', () => {
    const r = validateReplay(level, { actions: solution });
    expect(r).toEqual({ ok: true, actions: solution.length, punches: level.parPunches, won: true });
  });

  test('undo and hints count as actions; undo restores the punch count', () => {
    const firstPunch = solution.findIndex((a) => a[0] === 'p');
    const withUndo: ReplayAction[] = [
      ['h'],
      ...solution.slice(0, firstPunch + 1),
      ['u'],
      ...solution.slice(firstPunch),
    ];
    const r = validateReplay(level, { actions: withUndo });
    expect(r.ok).toBe(true);
    expect(r.won).toBe(true);
    expect(r.actions).toBe(solution.length + 3);
    expect(r.punches).toBe(level.parPunches);
  });

  test('rejects an illegal crease, punches over the cap, actions after the win, and long replays', () => {
    expect(validateReplay(level, { actions: [['f', 0, 0, 0]] }).reason).toBe('illegal_fold');
    expect(validateReplay(level, { actions: [['f', 0, level.w, 1]] }).reason).toBe('illegal_fold');
    expect(validateReplay(level, { actions: [['p', 99, 0]] }).reason).toBe('illegal_punch');
    const spam: ReplayAction[] = [];
    for (let i = 0; i <= level.punchCap; i++) spam.push(['p', i, 0]);
    expect(validateReplay(level, { actions: spam }).reason).toBe('over_cap');
    expect(validateReplay(level, { actions: [...solution, ['h']] }).reason).toBe('after_win');
    expect(
      validateReplay(level, { actions: Array(MAX_REPLAY_ACTIONS + 1).fill(['h']) }).reason,
    ).toBe('too_long');
    expect(validateReplay(level, { actions: [['u']] }).reason).toBe('nothing_to_undo');
    expect(validateReplay(level, { actions: [['x']] }).reason).toBe('bad_action');
    expect(validateReplay(level, { actions: 'nope' }).reason).toBe('bad_action');
  });
});

describe('share text', () => {
  test('shows date, stars, count and an emoji per action without folds details or hints', () => {
    const text = buildShareText({
      dateKey: '2026-12-04',
      stars: 3,
      actionsText: '6 actions',
      actions: [
        ['f', 0, 2, 1],
        ['h'],
        ['p', 0, 0],
        ['u'],
        ['p', 1, 0],
        ['f', 1, 3, 0],
        ['p', 0, 0],
      ],
    });
    expect(text).toBe('Foldly Daily 2026-12-04 ⭐⭐⭐ 6 actions\n🟦🟥↩️🟥🟦🟥');
    expect(text).not.toMatch(/[0-9],/);
  });
});
