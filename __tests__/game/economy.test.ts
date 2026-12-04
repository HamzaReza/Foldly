import {
  coinUnlockCheck,
  dailyCoins,
  daysToNextChest,
  ECONOMY,
  extraPunchSource,
  GIFT_CYCLE_LENGTH,
  giftReward,
  hintSource,
  nextGiftIndex,
  powerUpSource,
  streakBonus,
  streakChest,
  winCoins,
  winReward,
} from '../../src/config/economy';
import {
  activateShape,
  activateSkin,
  applyWin,
  canClaimGift,
  claimGift,
  createDefaultProgress,
  grantReward,
  resetProgress,
  spendExtraPunch,
  spendHint,
  touchOpen,
  unlockShape,
  unlockSkin,
  type ProgressState,
} from '../../src/state/progressModel';
import { addDays } from '../../src/utils/date';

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

describe('daily rewards and the gift cycle (spec §13)', () => {
  test('streak bonus is 2 per day, capped at 20; daily coins are 40 plus the bonus', () => {
    expect([0, 1, 5, 10, 11, 100].map(streakBonus)).toEqual([0, 2, 10, 20, 20, 20]);
    expect(dailyCoins(3)).toBe(46);
    expect(dailyCoins(50)).toBe(60);
  });

  test('chest every 7th streak day; countdown to the next one', () => {
    expect([1, 6, 7, 8, 14].map((s) => streakChest(s) !== null)).toEqual([
      false,
      false,
      true,
      false,
      true,
    ]);
    expect(streakChest(0)).toBeNull();
    expect([0, 1, 6, 7, 13].map(daysToNextChest)).toEqual([7, 6, 1, 7, 1]);
  });

  test('the 7-day gift cycle follows ECONOMY.dailyGiftCycle and wraps after day 7', () => {
    expect(GIFT_CYCLE_LENGTH).toBe(7);
    expect(giftReward(0)).toEqual({ coins: 20, hints: 0, extraPunches: 0 });
    expect(giftReward(3)).toEqual({ coins: 0, hints: 0, extraPunches: 1 });
    expect(giftReward(6)).toEqual({ coins: 150, hints: 3, extraPunches: 3 });
    expect(giftReward(7)).toEqual(giftReward(0));
    expect(giftReward(-1)).toEqual(giftReward(6));
    expect(nextGiftIndex(6)).toBe(0);
  });

  test('claimGift: once per local date, moving through the cycle, never on an earlier date', () => {
    let s = fresh();
    const rewards: number[] = [];
    for (let day = 0; day < 8; day++) {
      const today = addDays('2026-12-04', day);
      expect(canClaimGift(s, today)).toBe(true);
      const out = claimGift(s, today);
      if (out === null) throw new Error('gift should be claimable');
      rewards.push(out.dayIndex);
      expect(claimGift(out.state, today)).toBeNull();
      s = out.state;
    }
    expect(rewards).toEqual([0, 1, 2, 3, 4, 5, 6, 0]);
    // Day 7 paid 150 coins, 3 hints and 3 Extra Punches on top of the others.
    expect(s.coins).toBe(100 + 20 + 30 + 50 + 150 + 20);
    expect(s.hints).toBe(3 + 1 + 2 + 3);
    expect(s.extraPunches).toBe(1 + 1 + 3);
    // Clock moved back: nothing to claim until the last claimed date has passed.
    expect(claimGift(s, '2026-12-01')).toBeNull();
  });

  test('missed days do not reset the gift cycle', () => {
    const first = claimGift(fresh(), '2026-12-04');
    const later = first === null ? null : claimGift(first.state, '2026-12-20');
    expect(later?.dayIndex).toBe(1);
  });
});

describe('coin unlocks validate eligibility themselves (spec §12.7)', () => {
  test('coinUnlockCheck: owned, not for sale, unaffordable, ok', () => {
    expect(coinUnlockCheck({ price: 300, owned: true, coins: 999 })).toEqual({
      ok: false,
      reason: 'owned',
    });
    expect(coinUnlockCheck({ price: null, owned: false, coins: 999 })).toEqual({
      ok: false,
      reason: 'notForSale',
    });
    expect(coinUnlockCheck({ price: 300, owned: false, coins: 299 })).toEqual({
      ok: false,
      reason: 'insufficient',
    });
    expect(coinUnlockCheck({ price: 300, owned: false, coins: 300 })).toEqual({
      ok: true,
      price: 300,
    });
  });

  test('unlockSkin spends and grants in one update, at the §13 price', () => {
    const out = unlockSkin(fresh({ coins: 350 }), 'kraft');
    if (!out.ok) throw new Error(out.reason);
    expect(out.price).toBe(ECONOMY.skinPrices.kraft);
    expect(out.state.coins).toBe(50);
    expect(out.state.ownedSkins).toEqual(['notebook', 'kraft']);
    expect(out.state.activeSkin).toBe('notebook');
  });

  test('unlockSkin refuses owned, free, Starter Pack, VIP and unaffordable skins', () => {
    const rich = fresh({ coins: 10_000, ownedSkins: ['notebook', 'washi'] });
    expect(unlockSkin(rich, 'washi')).toEqual({ ok: false, reason: 'owned' });
    expect(unlockSkin(rich, 'notebook')).toEqual({ ok: false, reason: 'owned' });
    expect(unlockSkin(rich, 'aurora')).toEqual({ ok: false, reason: 'notForSale' });
    expect(unlockSkin(rich, 'gold')).toEqual({ ok: false, reason: 'notForSale' });
    expect(unlockSkin(fresh({ coins: 999 }), 'sunset')).toEqual({
      ok: false,
      reason: 'insufficient',
    });
  });

  test('unlockShape: price, refusals', () => {
    const out = unlockShape(fresh({ coins: 200 }), 'star');
    if (!out.ok) throw new Error(out.reason);
    expect([out.state.coins, out.state.ownedShapes]).toEqual([0, ['circle', 'star']]);
    expect(unlockShape(out.state, 'star')).toEqual({ ok: false, reason: 'owned' });
    expect(unlockShape(out.state, 'circle')).toEqual({ ok: false, reason: 'owned' });
    expect(unlockShape(out.state, 'diamond')).toEqual({ ok: false, reason: 'insufficient' });
  });

  test('only usable skins and shapes can be made active; Gold needs VIP', () => {
    const s = fresh({ ownedSkins: ['notebook', 'kraft'] });
    expect(activateSkin(s, 'kraft')?.activeSkin).toBe('kraft');
    expect(activateSkin(s, 'washi')).toBeNull();
    expect(activateSkin(s, 'gold')).toBeNull();
    expect(
      activateSkin({ ...s, entitlements: { noAds: false, vip: true } }, 'gold')?.activeSkin,
    ).toBe('gold');
    expect(activateShape(s, 'heart')).toBeNull();
    expect(activateShape({ ...s, ownedShapes: ['circle', 'heart'] }, 'heart')?.activeShape).toBe(
      'heart',
    );
  });

  test('reset progress starts over but keeps purchases and install data', () => {
    const played = fresh({
      level: 80,
      coins: 5,
      streak: 4,
      lastDailyDate: '2026-12-03',
      sessionCount: 9,
      ownedSkins: ['notebook', 'kraft', 'aurora'],
      activeSkin: 'aurora',
      entitlements: { noAds: true, vip: false },
    });
    const reset = resetProgress(played, NOW + 1000);
    expect([reset.level, reset.coins, reset.streak, reset.lastDailyDate]).toEqual([
      1,
      100,
      0,
      null,
    ]);
    expect(reset.ownedSkins).toEqual(['notebook', 'aurora']);
    expect(reset.activeSkin).toBe('notebook');
    expect(reset.entitlements).toEqual({ noAds: true, vip: false });
    expect([reset.installDate, reset.sessionCount]).toEqual([played.installDate, 9]);
  });

  test('grantReward adds every part of a bundle', () => {
    expect(grantReward(fresh(), { coins: 5, hints: 1, extraPunches: 2 })).toMatchObject({
      coins: 105,
      hints: 4,
      extraPunches: 3,
    });
  });
});
