import { addDays, displayStreak, localDateKey } from '../../src/game/dailySeed';
import { DEMO_PROGRESS, seedDemoProgress } from '../../src/services/demoProgress';
import { useAccountStore } from '../../src/state/accountStore';
import { createDefaultProgress } from '../../src/state/progressModel';
import { pickProgress, useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('../../src/services/firebase', () => ({ getFirebase: () => null }));

const NOW = new Date(2026, 11, 5, 12).getTime();
const TODAY = localDateKey(NOW);

const fresh = () => useProgressStore.setState(createDefaultProgress(NOW));

describe('demo progress seed (screenshots build)', () => {
  const original = process.env.EXPO_PUBLIC_DEMO_PROGRESS;

  beforeEach(() => {
    fresh();
    useAccountStore.setState({ status: 'guest', user: null });
  });

  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_DEMO_PROGRESS;
    else process.env.EXPO_PUBLIC_DEMO_PROGRESS = original;
  });

  test('without the env var nothing changes', () => {
    delete process.env.EXPO_PUBLIC_DEMO_PROGRESS;
    const before = pickProgress(useProgressStore.getState());
    expect(seedDemoProgress(NOW)).toBe(false);
    expect(pickProgress(useProgressStore.getState())).toEqual(before);
  });

  test('seeds a consistent mid-game player', () => {
    process.env.EXPO_PUBLIC_DEMO_PROGRESS = '1';
    expect(seedDemoProgress(NOW)).toBe(true);
    const s = useProgressStore.getState();

    expect(s.level).toBe(DEMO_PROGRESS.level);
    expect(Object.keys(s.stars)).toHaveLength(DEMO_PROGRESS.level - 1);
    expect(Object.keys(s.album)).toHaveLength(DEMO_PROGRESS.level - 1);
    expect(Object.values(s.stars).filter((n) => n === 2).length).toBeGreaterThan(0);
    expect(Object.values(s.stars).every((n) => n === 2 || n === 3)).toBe(true);
    expect(s.stars[120]).toBeDefined();
    expect(s.tutorialDone).toBe(true);

    expect(s.coins).toBe(2450);
    expect(s.hints).toBeGreaterThan(0);
    expect(s.extraPunches).toBeGreaterThan(0);

    // Chapters 1–4 albums are complete and paid their skins.
    expect(s.albumRewards).toEqual([1, 2, 3, 4]);
    expect(s.ownedSkins).toEqual(
      expect.arrayContaining(['notebook', 'kraft', 'washi', 'blueprint', 'sunset']),
    );
    expect(s.ownedSkins).not.toContain('aurora');
    expect(s.ownedSkins).not.toContain('gold');
    expect(s.ownedSkins).toContain(s.activeSkin);
    expect(s.activeSkin).not.toBe('notebook');
    expect(s.ownedShapes).toContain(s.activeShape);

    expect(s.streak).toBe(6);
    expect(displayStreak(s, TODAY)).toBe(6);
    expect(s.lastDailyDate).toBe(addDays(TODAY, -1));
    expect(s.dailyHistory[TODAY]).toBeUndefined();
    for (let i = 1; i <= 6; i++) expect(s.dailyHistory[addDays(TODAY, -i)]).toBeDefined();
    expect(s.bestStreak).toBeGreaterThanOrEqual(s.streak);

    expect(s.entitlements).toEqual({ noAds: false, vip: false });
    expect(s.processedTransactions).toEqual([]);
    expect(s.starterPackPurchased).toBe(false);
    expect(s.starterPackOfferVisible(NOW)).toBe(false);
  });

  test('is idempotent: a relaunch keeps the player', () => {
    process.env.EXPO_PUBLIC_DEMO_PROGRESS = '1';
    expect(seedDemoProgress(NOW)).toBe(true);
    useProgressStore.getState().recordWin({ level: 130, stars: 3, hard: true, now: NOW });
    const after = pickProgress(useProgressStore.getState());
    expect(seedDemoProgress(NOW + 60_000)).toBe(false);
    expect(pickProgress(useProgressStore.getState())).toEqual(after);
    expect(after.level).toBe(131);
  });

  test('skips a signed-in player', () => {
    process.env.EXPO_PUBLIC_DEMO_PROGRESS = '1';
    useAccountStore.setState({ status: 'signedIn' });
    expect(seedDemoProgress(NOW)).toBe(false);
    expect(useProgressStore.getState().level).toBe(1);
  });
});
