import { ECONOMY } from '@/config/economy';
import {
  applyPurchaseGrant,
  applyWin,
  buyBundle,
  canClaimVipDaily,
  claimFreeCoinsAd,
  claimVipDaily,
  createDefaultProgress,
  freeCoinsAvailability,
  PROCESSED_TRANSACTIONS_KEPT,
  recordTransactions,
  resetProgress,
  setEntitlements,
  skipLevel,
  spendExtraPunch,
  STARTER_PACK_OFFER_MS,
  starterPackExpiresAt,
  starterPackOfferVisible,
  startStarterPackOffer,
  touchOpen,
  type ProgressState,
} from '@/state/progressModel';
import { localDateKey } from '@/utils/date';

/** Local noon, so date keys never depend on the machine's time zone. */
const NOW = new Date(2026, 11, 5, 12, 0, 0).getTime();
const TODAY = localDateKey(NOW);
const COOLDOWN_MS = ECONOMY.freeCoinsAdCooldownSec * 1000;

const fresh = (patch: Partial<ProgressState> = {}): ProgressState => ({
  ...createDefaultProgress(NOW),
  ...patch,
});

describe('buyBundle', () => {
  test('3 hints for 60 coins in one update', () => {
    const out = buyBundle(fresh({ coins: 100, hints: 1 }), 'hints3');
    expect(out?.source).toBe('coins');
    expect(out?.state.coins).toBe(40);
    expect(out?.state.hints).toBe(4);
  });

  test('3 Extra Punches for 100 coins, exactly affordable', () => {
    const out = buyBundle(fresh({ coins: 100, extraPunches: 0 }), 'extraPunches3');
    expect(out?.state.coins).toBe(0);
    expect(out?.state.extraPunches).toBe(3);
  });

  test('null when unaffordable', () => {
    expect(buyBundle(fresh({ coins: 59 }), 'hints3')).toBeNull();
    expect(buyBundle(fresh({ coins: 99 }), 'extraPunches3')).toBeNull();
  });
});

describe('free coins ad', () => {
  test('ready on a new install', () => {
    expect(freeCoinsAvailability(fresh(), NOW)).toEqual({
      ready: true,
      nextAt: null,
      leftToday: ECONOMY.freeCoinsAdDailyMax,
    });
  });

  test('a claim grants 50 coins and starts the 300 s cooldown', () => {
    const out = claimFreeCoinsAd(fresh({ coins: 10 }), NOW);
    expect(out?.reward).toEqual({ coins: 50, hints: 0, extraPunches: 0 });
    expect(out?.state.coins).toBe(60);
    expect(out?.state.freeCoins).toEqual({ claimsToday: 1, date: TODAY, lastAt: NOW });
    const after = out!.state;
    expect(claimFreeCoinsAd(after, NOW + COOLDOWN_MS - 1)).toBeNull();
    expect(freeCoinsAvailability(after, NOW + 1000)).toEqual({
      ready: false,
      nextAt: NOW + COOLDOWN_MS,
      leftToday: 4,
    });
    expect(claimFreeCoinsAd(after, NOW + COOLDOWN_MS)).not.toBeNull();
  });

  test('at most 5 a day; a new local day resets the count', () => {
    let state = fresh();
    for (let i = 0; i < 5; i += 1) {
      const out = claimFreeCoinsAd(state, NOW + i * COOLDOWN_MS);
      expect(out).not.toBeNull();
      state = out!.state;
    }
    const later = NOW + 5 * COOLDOWN_MS;
    const blocked = freeCoinsAvailability(state, later);
    expect(blocked.ready).toBe(false);
    expect(blocked.leftToday).toBe(0);
    expect(blocked.nextAt).toBe(new Date(2026, 11, 6).getTime());
    expect(claimFreeCoinsAd(state, later)).toBeNull();
    const tomorrow = new Date(2026, 11, 6, 9).getTime();
    expect(freeCoinsAvailability(state, tomorrow)).toEqual({
      ready: true,
      nextAt: null,
      leftToday: 5,
    });
    expect(claimFreeCoinsAd(state, tomorrow)?.state.freeCoins.claimsToday).toBe(1);
  });

  test('a clock set back never locks it for more than one cooldown', () => {
    const state = fresh({ freeCoins: { claimsToday: 1, date: TODAY, lastAt: NOW + 3_600_000 } });
    expect(freeCoinsAvailability(state, NOW).nextAt).toBe(NOW + COOLDOWN_MS);
  });
});

describe('skipLevel', () => {
  test('opens the next level with no stars, coins or card', () => {
    const state = fresh({ level: 12, coins: 30 });
    const out = skipLevel(state, 12);
    expect(out.level).toBe(13);
    expect(out.stars[12]).toBeUndefined();
    expect(out.album[12]).toBeUndefined();
    expect(out.coins).toBe(30);
  });

  test('an earlier level never moves the frontier back; a later one is refused', () => {
    const state = fresh({ level: 12 });
    expect(skipLevel(state, 5).level).toBe(12);
    expect(skipLevel(state, 13)).toBe(state);
    expect(skipLevel(state, 0)).toBe(state);
  });

  test('skipping level 5 completes the tutorial', () => {
    expect(skipLevel(fresh({ level: 5 }), 5).tutorialDone).toBe(true);
  });
});

describe('VIP', () => {
  test('daily coins and hints once per local date, only while VIP', () => {
    const vip = fresh({ coins: 0, hints: 0, entitlements: { noAds: false, vip: true } });
    const out = claimVipDaily(vip, TODAY);
    expect(out?.reward).toEqual({ coins: 100, hints: 3, extraPunches: 0 });
    expect(out?.state.coins).toBe(100);
    expect(out?.state.hints).toBe(3);
    expect(out?.state.lastVipClaimDate).toBe(TODAY);
    expect(claimVipDaily(out!.state, TODAY)).toBeNull();
    expect(canClaimVipDaily(out!.state, '2026-12-04')).toBe(false);
    expect(canClaimVipDaily(out!.state, '2026-12-06')).toBe(true);
    expect(claimVipDaily(fresh(), TODAY)).toBeNull();
  });

  test('a free Extra Punch per level, before stock and coins', () => {
    const vip = fresh({ coins: 0, extraPunches: 0, entitlements: { noAds: false, vip: true } });
    const first = spendExtraPunch(vip, 0);
    expect(first).toEqual({ source: 'vip', state: vip });
    expect(spendExtraPunch(vip, 1)).toBe('insufficient');
    expect(spendExtraPunch({ ...vip, extraPunches: 1 }, 1)).toMatchObject({ source: 'stock' });
    expect(spendExtraPunch(vip, ECONOMY.extraPunchesPerLevelMax)).toBe('limit');
    expect(spendExtraPunch(fresh({ extraPunches: 0, coins: 0 }), 0)).toBe('insufficient');
  });

  test('setEntitlements keeps the same state when nothing changed', () => {
    const state = fresh();
    expect(setEntitlements(state, { noAds: false, vip: false })).toBe(state);
    expect(setEntitlements(state, { noAds: true, vip: false }).entitlements).toEqual({
      noAds: true,
      vip: false,
    });
  });
});

describe('Starter Pack offer', () => {
  test('starts once, when level 8 is won', () => {
    const at7 = applyWin(fresh({ level: 7 }), { level: 7, stars: 3, hard: false, now: NOW });
    expect(at7.state.starterPackOffer.startedAt).toBeNull();
    const at8 = applyWin(at7.state, { level: 8, stars: 3, hard: false, now: NOW });
    expect(at8.state.starterPackOffer.startedAt).toBe(NOW);
    const again = applyWin(at8.state, { level: 9, stars: 3, hard: false, now: NOW + 5 });
    expect(again.state.starterPackOffer.startedAt).toBe(NOW);
  });

  test('a player already past level 8 gets it on the next launch', () => {
    expect(touchOpen(fresh({ level: 20 }), NOW).starterPackOffer.startedAt).toBe(NOW);
    expect(touchOpen(fresh({ level: 8 }), NOW).starterPackOffer.startedAt).toBeNull();
  });

  test('visible for 72 hours, never after a purchase', () => {
    const started = startStarterPackOffer(fresh({ level: 9 }), NOW);
    expect(starterPackExpiresAt(started)).toBe(NOW + STARTER_PACK_OFFER_MS);
    expect(starterPackOfferVisible(started, NOW + STARTER_PACK_OFFER_MS - 1)).toBe(true);
    expect(starterPackOfferVisible(started, NOW + STARTER_PACK_OFFER_MS)).toBe(false);
    expect(starterPackOfferVisible({ ...started, starterPackPurchased: true }, NOW)).toBe(false);
    expect(starterPackOfferVisible({ ...started, ownedSkins: ['notebook', 'aurora'] }, NOW)).toBe(
      false,
    );
    expect(starterPackOfferVisible(fresh({ level: 30 }), NOW)).toBe(false);
  });

  test('never starts for a player who already bought it', () => {
    const bought = fresh({ level: 9, starterPackPurchased: true });
    expect(startStarterPackOffer(bought, NOW)).toBe(bought);
  });
});

describe('purchase grants', () => {
  const coins500 = {
    id: 'GPA.1',
    productId: 'coins_500' as const,
    coins: 500,
    hints: 0,
    extraPunches: 0,
  };

  test('applies once per transaction id', () => {
    const first = applyPurchaseGrant(fresh({ coins: 10 }), coins500);
    expect(first.applied).toBe(true);
    expect(first.state.coins).toBe(510);
    expect(first.state.processedTransactions).toEqual(['GPA.1']);
    const second = applyPurchaseGrant(first.state, coins500);
    expect(second.applied).toBe(false);
    expect(second.state).toBe(first.state);
  });

  test('an alias already processed blocks the grant and records the new id', () => {
    const state = fresh({ processedTransactions: ['RC.1'] });
    const out = applyPurchaseGrant(state, { ...coins500, aliases: ['RC.1'] });
    expect(out.applied).toBe(false);
    expect(out.state.coins).toBe(state.coins);
    expect(out.state.processedTransactions).toEqual(['RC.1', 'GPA.1']);
  });

  test('the Starter Pack grants balances, the Aurora skin and ends the offer', () => {
    const out = applyPurchaseGrant(fresh({ coins: 0, hints: 0, extraPunches: 0 }), {
      id: 'GPA.2',
      productId: 'starter_pack',
      coins: 1500,
      hints: 10,
      extraPunches: 5,
    });
    expect(out.state).toMatchObject({ coins: 1500, hints: 10, extraPunches: 5 });
    expect(out.state.ownedSkins).toContain('aurora');
    expect(out.state.starterPackPurchased).toBe(true);
  });

  test('a refund is negative and never takes a balance below 0', () => {
    const out = applyPurchaseGrant(fresh({ coins: 200, hints: 2, extraPunches: 1 }), {
      id: 'refund_GPA.2',
      productId: 'starter_pack',
      coins: -1500,
      hints: -10,
      extraPunches: -5,
    });
    expect(out.state).toMatchObject({ coins: 0, hints: 0, extraPunches: 0 });
    expect(out.state.starterPackPurchased).toBe(false);
    expect(out.state.signInNudge).toBe(false);
  });

  test('a guest purchase with balances raises the sign-in nudge', () => {
    expect(applyPurchaseGrant(fresh(), coins500, { nudge: true }).state.signInNudge).toBe(true);
    expect(applyPurchaseGrant(fresh(), coins500, { nudge: false }).state.signInNudge).toBe(false);
  });

  test('keeps the newest 200 processed ids', () => {
    const ids = Array.from({ length: PROCESSED_TRANSACTIONS_KEPT }, (_, i) => `T${i}`);
    const out = recordTransactions(ids, ['NEW', 'T5']);
    expect(out).toHaveLength(PROCESSED_TRANSACTIONS_KEPT);
    expect(out[0]).toBe('T1');
    expect(out.at(-1)).toBe('NEW');
  });
});

describe('reset progress keeps purchases and once-only claims', () => {
  test('processed transactions, Starter Pack, VIP claim, free-coins counters and nudge stay', () => {
    const state = fresh({
      level: 40,
      coins: 900,
      processedTransactions: ['GPA.1'],
      starterPackOffer: { startedAt: NOW },
      starterPackPurchased: true,
      lastVipClaimDate: TODAY,
      freeCoins: { claimsToday: 5, date: TODAY, lastAt: NOW },
      signInNudge: true,
    });
    const out = resetProgress(state, NOW + 1);
    expect(out.level).toBe(1);
    expect(out.coins).toBe(ECONOMY.startCoins);
    expect(out).toMatchObject({
      processedTransactions: ['GPA.1'],
      starterPackOffer: { startedAt: NOW },
      starterPackPurchased: true,
      lastVipClaimDate: TODAY,
      freeCoins: { claimsToday: 5, date: TODAY, lastAt: NOW },
      signInNudge: true,
    });
  });
});
