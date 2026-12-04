import { CLOUD_SAVE_VERSION } from '../../src/config/constants';
import {
  betterDailyRecord,
  CLOUD_LIMITS,
  fromCloudSave,
  mergeBalance,
  mergeProgress,
  mergeStreak,
  sameCloudProgress,
  toCloudSave,
  toSynced,
  type SyncedProgress,
} from '../../src/services/cloudSave';
import {
  createDefaultProgress,
  PROGRESS_VERSION,
  type ProgressState,
} from '../../src/state/progressModel';

const NOW = Date.UTC(2026, 11, 5, 12);

const base = (over: Partial<ProgressState> = {}): ProgressState => ({
  ...createDefaultProgress(NOW),
  installDate: '2026-11-01',
  ...over,
});

const server = (over: Partial<ProgressState> = {}): SyncedProgress => toSynced(base(over));

describe('toCloudSave / fromCloudSave', () => {
  const progress = base({
    level: 12,
    stars: { 1: 3, 2: 1, 11: 2 },
    album: { 1: true, 2: true, 11: true },
    albumRewards: [1],
    coins: 420,
    hints: 2,
    extraPunches: 5,
    streak: 3,
    bestStreak: 4,
    lastDailyDate: '2026-12-04',
    dailyHistory: {
      '2026-12-03': { actions: 9, stars: 2, verified: true },
      '2026-12-04': { actions: 7, stars: 3, verified: false },
    },
    giftDayIndex: 2,
    lastGiftDate: '2026-12-04',
    ownedSkins: ['notebook', 'kraft'],
    activeSkin: 'kraft',
    ownedShapes: ['circle', 'heart'],
    activeShape: 'heart',
    tutorialDone: true,
    processedTransactions: ['GPA.1'],
    entitlements: { noAds: true, vip: true },
    sessionCount: 40,
  });

  test('writes the contract shape without device-only fields', () => {
    const doc = toCloudSave(progress, 'ada@example.com');
    expect(doc.saveVersion).toBe(CLOUD_SAVE_VERSION);
    expect(doc.progressVersion).toBe(PROGRESS_VERSION);
    expect(doc.email).toBe('ada@example.com');
    expect(Object.keys(doc.progress).sort()).toEqual(
      [
        'installDate',
        'level',
        'stars',
        'album',
        'albumRewards',
        'coins',
        'hints',
        'extraPunches',
        'streak',
        'bestStreak',
        'lastDailyDate',
        'dailyHistory',
        'giftDayIndex',
        'lastGiftDate',
        'ownedSkins',
        'activeSkin',
        'ownedShapes',
        'activeShape',
        'tutorialDone',
        'processedTransactions',
      ].sort(),
    );
    expect(doc.progress.stars).toEqual({ '1': 3, '2': 1, '11': 2 });
    expect(doc.progress.album).toEqual([1, 2, 11]);
    expect(doc.progress.dailyHistory['2026-12-03']).toEqual({ a: 9, s: 2, v: true });
  });

  test('omits a missing email', () => {
    expect('email' in toCloudSave(progress, null)).toBe(false);
  });

  test('round-trips through JSON', () => {
    const parsed = fromCloudSave(JSON.parse(JSON.stringify(toCloudSave(progress, null))), NOW);
    expect(parsed).toEqual({
      kind: 'ok',
      saveVersion: CLOUD_SAVE_VERSION,
      progressVersion: PROGRESS_VERSION,
      progress: toSynced(progress),
    });
  });

  test('respects the rules size caps', () => {
    const stars: Record<number, 1> = {};
    const album: Record<number, true> = {};
    for (let level = 1; level <= 1200; level += 1) {
      stars[level] = 1;
      album[level] = true;
    }
    const doc = toCloudSave(
      base({
        stars,
        album,
        coins: 50_000_000,
        processedTransactions: Array.from({ length: 600 }, (_, i) => `t${i}`),
      }),
      null,
    );
    expect(Object.keys(doc.progress.stars)).toHaveLength(CLOUD_LIMITS.stars);
    expect(doc.progress.stars['1']).toBe(1);
    expect(doc.progress.album).toHaveLength(CLOUD_LIMITS.album);
    expect(doc.progress.coins).toBe(CLOUD_LIMITS.balance);
    expect(doc.progress.processedTransactions).toHaveLength(500);
    expect(doc.progress.processedTransactions.at(-1)).toBe('t599');
  });

  test('a newer save version is reported, never parsed', () => {
    expect(fromCloudSave({ saveVersion: CLOUD_SAVE_VERSION + 1, progress: {} }, NOW)).toEqual({
      kind: 'newer',
      saveVersion: CLOUD_SAVE_VERSION + 1,
    });
  });

  test('a document that is not a save is invalid', () => {
    expect(fromCloudSave(null, NOW)).toEqual({ kind: 'invalid' });
    expect(fromCloudSave({ saveVersion: 1 }, NOW)).toEqual({ kind: 'invalid' });
    expect(fromCloudSave({ saveVersion: '1', progress: {} }, NOW)).toEqual({ kind: 'invalid' });
  });

  test('bad fields fall back one by one', () => {
    const parsed = fromCloudSave(
      {
        saveVersion: 1,
        progressVersion: 3,
        progress: {
          level: 'x',
          coins: 77,
          stars: { '3': 2, '4': 9 },
          album: [3, 'y'],
          dailyHistory: { '2026-12-01': { a: 4, s: 3, v: true }, nope: { a: 1, s: 1 } },
          ownedSkins: ['kraft', 'hacked'],
        },
      },
      NOW,
    );
    if (parsed.kind !== 'ok') throw new Error('expected ok');
    expect(parsed.progress.level).toBe(1);
    expect(parsed.progress.coins).toBe(77);
    expect(parsed.progress.stars).toEqual({ 3: 2 });
    expect(parsed.progress.album).toEqual({ 3: true });
    expect(parsed.progress.dailyHistory).toEqual({
      '2026-12-01': { actions: 4, stars: 3, verified: true },
    });
    expect(parsed.progress.ownedSkins).toEqual(['notebook', 'kraft']);
  });
});

describe('mergeBalance', () => {
  test('server + local change since the baseline', () => {
    expect(mergeBalance(150, 300, 100)).toBe(350);
    expect(mergeBalance(80, 300, 100)).toBe(280);
  });

  test('never below zero', () => {
    expect(mergeBalance(0, 10, 100)).toBe(0);
  });

  test('the higher value without a baseline, never the sum', () => {
    expect(mergeBalance(150, 300, null)).toBe(300);
    expect(mergeBalance(500, 300, null)).toBe(500);
  });
});

describe('mergeProgress', () => {
  test('highest level, best stars, unions and earliest install date', () => {
    const merged = mergeProgress(
      base({
        level: 10,
        stars: { 1: 3, 2: 1 },
        album: { 1: true, 2: true },
        albumRewards: [2],
        ownedSkins: ['notebook', 'kraft'],
        ownedShapes: ['circle'],
        processedTransactions: ['b', 'c'],
      }),
      server({
        installDate: '2026-10-15',
        level: 14,
        stars: { 2: 3, 13: 2 },
        album: { 2: true, 13: true },
        albumRewards: [1],
        ownedSkins: ['notebook', 'aurora'],
        ownedShapes: ['circle', 'star'],
        processedTransactions: ['a', 'b'],
      }),
      null,
    );
    expect(merged.level).toBe(14);
    expect(merged.stars).toEqual({ 1: 3, 2: 3, 13: 2 });
    expect(merged.album).toEqual({ 1: true, 2: true, 13: true });
    expect(merged.albumRewards).toEqual([1, 2]);
    expect(merged.ownedSkins).toEqual(['notebook', 'kraft', 'aurora']);
    expect(merged.ownedShapes).toEqual(['circle', 'star']);
    expect(merged.processedTransactions).toEqual(['a', 'b', 'c']);
    expect(merged.installDate).toBe('2026-10-15');
  });

  test('keeps the device-only fields of this phone', () => {
    const local = base({ sessionCount: 9, entitlements: { noAds: true, vip: false } });
    const merged = mergeProgress(local, server({ level: 3 }), null);
    expect(merged.sessionCount).toBe(9);
    expect(merged.entitlements).toEqual({ noAds: true, vip: false });
    expect(merged.schemaVersion).toBe(PROGRESS_VERSION);
  });

  test('balances use the baseline per field', () => {
    const merged = mergeProgress(
      base({ coins: 120, hints: 1, extraPunches: 4 }),
      server({ coins: 500, hints: 6, extraPunches: 0 }),
      { coins: 100, hints: 3, extraPunches: 2 },
    );
    expect([merged.coins, merged.hints, merged.extraPunches]).toEqual([520, 4, 2]);
  });

  test('balances take the higher value on the first sync with an account', () => {
    const merged = mergeProgress(
      base({ coins: 120, hints: 9 }),
      server({ coins: 500, hints: 1 }),
      null,
    );
    expect([merged.coins, merged.hints]).toEqual([500, 9]);
  });

  test('daily history: union, verified wins, then fewer actions', () => {
    const merged = mergeProgress(
      base({
        dailyHistory: {
          '2026-12-01': { actions: 5, stars: 3, verified: false },
          '2026-12-02': { actions: 9, stars: 2, verified: false },
          '2026-12-04': { actions: 6, stars: 3, verified: false },
        },
      }),
      server({
        dailyHistory: {
          '2026-12-01': { actions: 8, stars: 2, verified: true },
          '2026-12-02': { actions: 7, stars: 3, verified: false },
          '2026-12-03': { actions: 4, stars: 3, verified: true },
        },
      }),
      null,
    );
    expect(merged.dailyHistory).toEqual({
      '2026-12-01': { actions: 8, stars: 2, verified: true },
      '2026-12-02': { actions: 7, stars: 3, verified: false },
      '2026-12-03': { actions: 4, stars: 3, verified: true },
      '2026-12-04': { actions: 6, stars: 3, verified: false },
    });
  });

  test('the gift cycle comes from the side that claimed last', () => {
    const later = mergeProgress(
      base({ giftDayIndex: 1, lastGiftDate: '2026-12-02' }),
      server({ giftDayIndex: 4, lastGiftDate: '2026-12-04' }),
      null,
    );
    expect([later.giftDayIndex, later.lastGiftDate]).toEqual([4, '2026-12-04']);
    const local = mergeProgress(
      base({ giftDayIndex: 5, lastGiftDate: '2026-12-05' }),
      server({ giftDayIndex: 4, lastGiftDate: '2026-12-04' }),
      null,
    );
    expect([local.giftDayIndex, local.lastGiftDate]).toEqual([5, '2026-12-05']);
  });

  test('the active skin and shape stay this device’s unless still the default', () => {
    const owned = { ownedSkins: ['notebook', 'kraft', 'aurora'], ownedShapes: ['circle', 'star'] };
    const fresh = mergeProgress(
      base(),
      server({ ...owned, activeSkin: 'aurora', activeShape: 'star' }),
      null,
    );
    expect([fresh.activeSkin, fresh.activeShape]).toEqual(['aurora', 'star']);
    const chosen = mergeProgress(
      base({ ...owned, activeSkin: 'kraft' }),
      server({ ...owned, activeSkin: 'aurora' }),
      null,
    );
    expect(chosen.activeSkin).toBe('kraft');
  });

  test('tutorial done on either side', () => {
    expect(mergeProgress(base(), server({ tutorialDone: true }), null).tutorialDone).toBe(true);
  });

  test('merging a save into itself changes nothing', () => {
    const local = base({ level: 7, coins: 300, stars: { 1: 2 }, album: { 1: true } });
    const merged = mergeProgress(local, toSynced(local), { coins: 300, hints: 3, extraPunches: 1 });
    expect(merged).toEqual(local);
    expect(sameCloudProgress(merged, local)).toBe(true);
  });
});

describe('mergeStreak', () => {
  const day = (actions = 5) => ({ actions, stars: 3 as const, verified: false });

  test('the later side’s streak, recounted over the merged history', () => {
    // Server played 12-01..12-04 (streak 4); this phone only 12-05 (streak 1 after a gap here).
    const history = {
      '2026-12-01': day(),
      '2026-12-02': day(),
      '2026-12-03': day(),
      '2026-12-04': day(),
      '2026-12-05': day(),
    };
    expect(
      mergeStreak(
        { streak: 1, bestStreak: 2, lastDailyDate: '2026-12-05' },
        { streak: 4, bestStreak: 4, lastDailyDate: '2026-12-04' },
        history,
      ),
    ).toEqual({ streak: 5, bestStreak: 5, lastDailyDate: '2026-12-05' });
  });

  test('a gap keeps only the later run', () => {
    const history = { '2026-12-01': day(), '2026-12-02': day(), '2026-12-05': day() };
    expect(
      mergeStreak(
        { streak: 1, bestStreak: 3, lastDailyDate: '2026-12-05' },
        { streak: 2, bestStreak: 2, lastDailyDate: '2026-12-02' },
        history,
      ),
    ).toEqual({ streak: 1, bestStreak: 3, lastDailyDate: '2026-12-05' });
  });

  test('a long streak older than the kept history still counts', () => {
    const history = { '2026-12-04': day(), '2026-12-05': day() };
    expect(
      mergeStreak(
        { streak: 450, bestStreak: 450, lastDailyDate: '2026-12-04' },
        { streak: 1, bestStreak: 1, lastDailyDate: '2026-12-05' },
        history,
      ),
    ).toEqual({ streak: 451, bestStreak: 451, lastDailyDate: '2026-12-05' });
  });

  test('no daily on either side', () => {
    expect(
      mergeStreak(
        { streak: 0, bestStreak: 0, lastDailyDate: null },
        { streak: 0, bestStreak: 6, lastDailyDate: null },
        {},
      ),
    ).toEqual({ streak: 0, bestStreak: 6, lastDailyDate: null });
  });
});

describe('betterDailyRecord', () => {
  test('verified, then fewer actions, then more stars, then the first', () => {
    const a = { actions: 9, stars: 1 as const, verified: true };
    const b = { actions: 3, stars: 3 as const, verified: false };
    expect(betterDailyRecord(a, b)).toBe(a);
    expect(betterDailyRecord({ ...b, actions: 4 }, b)).toBe(b);
    expect(betterDailyRecord({ ...b, stars: 2 }, b)).toBe(b);
    const same = { ...b };
    expect(betterDailyRecord(same, b)).toBe(same);
  });
});
