import {
  ECONOMY,
  extraPunchSource,
  hintSource,
  powerUpSource,
  winCoins,
  winReward,
} from '../../src/config/economy';
import {
  applyWin,
  createDefaultProgress,
  spendExtraPunch,
  spendHint,
  touchOpen,
  type ProgressState,
} from '../../src/state/progressModel';

const NOW = new Date(2026, 11, 4, 9, 30).getTime();
const fresh = (patch: Partial<ProgressState> = {}): ProgressState => ({
  ...createDefaultProgress(NOW),
  ...patch,
});

describe('economy math (spec §13)', () => {
  test('win coins: 10 base, +3 for 2★, +6 for 3★, hard levels double', () => {
    expect([winCoins(1, false), winCoins(2, false), winCoins(3, false)]).toEqual([10, 13, 16]);
    expect([winCoins(1, true), winCoins(2, true), winCoins(3, true)]).toEqual([20, 26, 32]);
  });

  test('replays pay only the improvement over the best stars', () => {
    expect(winReward(undefined, 2, false)).toBe(13);
    expect(winReward(2, 3, false)).toBe(3);
    expect(winReward(3, 3, false)).toBe(0);
    expect(winReward(3, 1, false)).toBe(0);
    expect(winReward(1, 3, true)).toBe(12);
  });

  test('power-ups: stock first, then coins, otherwise insufficient', () => {
    expect(powerUpSource({ coins: 0, stock: 1 }, 25)).toBe('stock');
    expect(powerUpSource({ coins: 25, stock: 0 }, 25)).toBe('coins');
    expect(powerUpSource({ coins: 24, stock: 0 }, 25)).toBe('insufficient');
    expect(hintSource({ coins: ECONOMY.hintCost, stock: 0 })).toBe('coins');
  });

  test('Extra Punch: per-level limit of 2 comes before stock and coins', () => {
    expect(extraPunchSource({ coins: 1000, stock: 5 }, 2)).toBe('limit');
    expect(extraPunchSource({ coins: 0, stock: 1 }, 1)).toBe('stock');
    expect(extraPunchSource({ coins: 40, stock: 0 }, 0)).toBe('coins');
    expect(extraPunchSource({ coins: 39, stock: 0 }, 0)).toBe('insufficient');
  });
});

describe('progress model', () => {
  test('a new player starts with 100 coins, 3 hints, 1 Extra Punch, Notebook and circle', () => {
    const p = fresh();
    expect([p.coins, p.hints, p.extraPunches, p.level]).toEqual([100, 3, 1, 1]);
    expect(p.installDate).toBe('2026-12-04');
    expect(p.ownedSkins).toEqual(['notebook']);
    expect(p.ownedShapes).toEqual(['circle']);
    expect(touchOpen(p, NOW + 5).sessionCount).toBe(1);
  });

  test('applyWin keeps the best stars, adds the album card, pays and unlocks the next level', () => {
    const first = applyWin(fresh(), { level: 1, stars: 2, hard: false });
    expect(first.coins).toBe(13);
    expect(first.previousStars).toBeUndefined();
    expect(first.state.coins).toBe(113);
    expect(first.state.level).toBe(2);
    expect(first.state.album[1]).toBe(true);

    const worse = applyWin(first.state, { level: 1, stars: 1, hard: false });
    expect(worse.coins).toBe(0);
    expect(worse.state.stars[1]).toBe(2);

    const better = applyWin(worse.state, { level: 1, stars: 3, hard: false });
    expect(better.coins).toBe(3);
    expect(better.state.stars[1]).toBe(3);
    expect(better.state.level).toBe(2);
  });

  test('replaying an old level never moves the next level back; level 5 ends the tutorial', () => {
    const won = applyWin(fresh({ level: 9 }), { level: 3, stars: 3, hard: false });
    expect(won.state.level).toBe(9);
    expect(won.state.tutorialDone).toBe(false);
    expect(
      applyWin(fresh({ level: 5 }), { level: 5, stars: 1, hard: false }).state.tutorialDone,
    ).toBe(true);
  });

  test('spendHint takes stock, then 25 coins, else null', () => {
    expect(spendHint(fresh({ hints: 2 }))).toMatchObject({ source: 'stock', state: { hints: 1 } });
    expect(spendHint(fresh({ hints: 0, coins: 30 }))).toMatchObject({
      source: 'coins',
      state: { coins: 5, hints: 0 },
    });
    expect(spendHint(fresh({ hints: 0, coins: 24 }))).toBeNull();
  });

  test('spendExtraPunch takes stock, then 40 coins, refusing past the limit or when short', () => {
    expect(spendExtraPunch(fresh({ extraPunches: 1 }), 0)).toMatchObject({
      source: 'stock',
      state: { extraPunches: 0 },
    });
    expect(spendExtraPunch(fresh({ extraPunches: 0, coins: 40 }), 1)).toMatchObject({
      source: 'coins',
      state: { coins: 0 },
    });
    expect(spendExtraPunch(fresh({ extraPunches: 0, coins: 39 }), 0)).toBe('insufficient');
    expect(spendExtraPunch(fresh({ extraPunches: 3 }), 2)).toBe('limit');
  });
});
