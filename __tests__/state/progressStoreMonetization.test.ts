import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = new Date(2026, 11, 5, 12).getTime();

const reset = (patch: Partial<ReturnType<typeof createDefaultProgress>> = {}) =>
  useProgressStore.setState({ ...createDefaultProgress(NOW), ...patch });

describe('progress store: Phase 4 actions', () => {
  test('buyBundle spends and grants atomically, or changes nothing', () => {
    reset({ coins: 70, hints: 0 });
    expect(useProgressStore.getState().buyBundle('hints3')?.source).toBe('coins');
    expect(useProgressStore.getState()).toMatchObject({ coins: 10, hints: 3 });
    expect(useProgressStore.getState().buyBundle('hints3')).toBeNull();
    expect(useProgressStore.getState()).toMatchObject({ coins: 10, hints: 3 });
  });

  test('grantReward adds an ad reward', () => {
    reset({ coins: 5 });
    useProgressStore.getState().grantReward({ coins: 40, hints: 1, extraPunches: 0 });
    expect(useProgressStore.getState()).toMatchObject({ coins: 45, hints: 4 });
  });

  test('claimFreeCoinsAd returns the reward, then null on cooldown', () => {
    reset({ coins: 0 });
    const store = useProgressStore.getState();
    expect(store.claimFreeCoinsAd(NOW)).toEqual({ coins: 50, hints: 0, extraPunches: 0 });
    expect(useProgressStore.getState().claimFreeCoinsAd(NOW + 1000)).toBeNull();
    expect(useProgressStore.getState().coins).toBe(50);
    expect(useProgressStore.getState().freeCoinsAvailability(NOW + 1000)).toMatchObject({
      ready: false,
      leftToday: 4,
    });
  });

  test('skipLevel, claimVipDaily and the Starter Pack offer', () => {
    reset({ level: 8, entitlements: { noAds: false, vip: true } });
    useProgressStore.getState().skipLevel(8);
    expect(useProgressStore.getState().level).toBe(9);
    expect(useProgressStore.getState().claimVipDaily('2026-12-05')).toMatchObject({ coins: 100 });
    expect(useProgressStore.getState().claimVipDaily('2026-12-05')).toBeNull();
    useProgressStore.getState().touchOpen(NOW);
    expect(useProgressStore.getState().starterPackOfferVisible(NOW + 1)).toBe(true);
    useProgressStore.getState().markStarterPackPurchased();
    expect(useProgressStore.getState().starterPackOfferVisible(NOW + 1)).toBe(false);
  });

  test('recordWin starts the offer with the clock', () => {
    reset({ level: 8 });
    useProgressStore.getState().recordWin({ level: 8, stars: 2, hard: false });
    expect(useProgressStore.getState().starterPackOffer.startedAt).not.toBeNull();
  });

  test('applyPurchaseGrant, the nudge and its clearing', () => {
    reset({ coins: 0 });
    const grant = {
      id: 'GPA.9',
      productId: 'coins_1500' as const,
      coins: 1500,
      hints: 0,
      extraPunches: 0,
    };
    expect(useProgressStore.getState().applyPurchaseGrant(grant, { nudge: true }).applied).toBe(
      true,
    );
    expect(useProgressStore.getState().applyPurchaseGrant(grant).applied).toBe(false);
    expect(useProgressStore.getState()).toMatchObject({ coins: 1500, signInNudge: true });
    useProgressStore.getState().clearSignInNudge();
    expect(useProgressStore.getState().signInNudge).toBe(false);
  });

  test('setEntitlements only writes a change', () => {
    reset();
    const before = useProgressStore.getState().entitlements;
    useProgressStore.getState().setEntitlements({ noAds: false, vip: false });
    expect(useProgressStore.getState().entitlements).toBe(before);
    useProgressStore.getState().setEntitlements({ noAds: true, vip: true });
    expect(useProgressStore.getState().entitlements).toEqual({ noAds: true, vip: true });
  });
});
