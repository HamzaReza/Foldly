import {
  MAX_LOGGED_ACTIONS,
  migrateGame,
  migrateProgress,
  migrateSettings,
  sanitizeSnapshot,
} from '../../src/state/migrations';
import { createDefaultProgress, PROGRESS_VERSION } from '../../src/state/progressModel';
import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  effectiveQuality,
  effectiveReducedMotion,
} from '../../src/state/settingsModel';

const NOW = new Date(2026, 11, 4, 12, 0).getTime();

describe('progress migration', () => {
  test('nothing stored (or garbage) gives the defaults', () => {
    const defaults = createDefaultProgress(NOW);
    for (const input of [undefined, null, 42, 'x', [1, 2]]) {
      expect(migrateProgress(input, 0, NOW)).toEqual(defaults);
    }
  });

  test('a valid v1 state comes back unchanged', () => {
    const stored = {
      ...createDefaultProgress(NOW - 86_400_000),
      sessionCount: 7,
      level: 12,
      stars: { 1: 3, 2: 2 },
      album: { 1: true, 2: true },
      coins: 321,
      hints: 0,
      extraPunches: 4,
      tutorialDone: true,
    };
    expect(migrateProgress(JSON.parse(JSON.stringify(stored)), PROGRESS_VERSION, NOW)).toEqual(
      stored,
    );
  });

  test('bad fields fall back one by one and the version is stamped', () => {
    const out = migrateProgress(
      {
        schemaVersion: 0,
        installDate: 'yesterday',
        level: 0,
        coins: -5,
        hints: 2.7,
        extraPunches: Number.NaN,
        stars: { 1: 3, 2: 4, x: 2, 0: 1, 3: '2' },
        album: { 1: true, 2: 'yes' },
        ownedSkins: ['kraft', 'nope', 'kraft'],
        activeSkin: 'nope',
        ownedShapes: 'circle',
        activeShape: 'star',
        tutorialDone: 'true',
      },
      0,
      NOW,
    );
    expect(out.schemaVersion).toBe(PROGRESS_VERSION);
    expect(out.installDate).toBe('2026-12-04');
    expect(out.level).toBe(1);
    expect([out.coins, out.hints, out.extraPunches]).toEqual([100, 2, 1]);
    expect(out.stars).toEqual({ 1: 3 });
    expect(out.album).toEqual({ 1: true });
    expect(out.ownedSkins).toEqual(['notebook', 'kraft']);
    expect(out.activeSkin).toBe('notebook');
    expect(out.ownedShapes).toEqual(['circle']);
    expect(out.activeShape).toBe('circle');
    expect(out.tutorialDone).toBe(false);
  });
});

describe('progress v1 → v4', () => {
  /** Exactly what a Phase 1 build persisted (progress v1). */
  const V1 = {
    schemaVersion: 1,
    installDate: '2026-11-20',
    lastOpenAt: NOW - 3_600_000,
    lastSeenAt: NOW - 3_500_000,
    sessionCount: 14,
    level: 37,
    stars: { 1: 3, 2: 2, 36: 1 },
    album: { 1: true, 2: true, 36: true },
    coins: 412,
    hints: 2,
    extraPunches: 0,
    ownedSkins: ['notebook'],
    activeSkin: 'notebook',
    ownedShapes: ['circle'],
    activeShape: 'circle',
    tutorialDone: true,
  };

  test('keeps every v1 field and adds the Phase 2, 3 and 4 fields with their defaults', () => {
    const out = migrateProgress(V1, 1, NOW);
    expect(PROGRESS_VERSION).toBe(4);
    expect(out).toEqual({
      ...V1,
      schemaVersion: 4,
      albumRewards: [],
      streak: 0,
      bestStreak: 0,
      lastDailyDate: null,
      dailyHistory: {},
      giftDayIndex: 0,
      lastGiftDate: null,
      entitlements: { noAds: false, vip: false },
      processedTransactions: [],
      lastVipClaimDate: null,
      starterPackOffer: { startedAt: null },
      starterPackPurchased: false,
      freeCoins: { claimsToday: 0, date: null, lastAt: 0 },
      signInNudge: false,
    });
  });

  test('a valid v2 state round-trips through JSON unchanged', () => {
    const v2 = {
      ...migrateProgress(V1, 1, NOW),
      albumRewards: [1],
      streak: 3,
      bestStreak: 5,
      lastDailyDate: '2026-12-03',
      dailyHistory: { '2026-12-03': { actions: 7, stars: 3, verified: true } },
      giftDayIndex: 4,
      lastGiftDate: '2026-12-04',
      ownedSkins: ['notebook', 'kraft', 'aurora'],
      activeSkin: 'aurora',
      ownedShapes: ['circle', 'heart'],
      activeShape: 'heart',
      entitlements: { noAds: true, vip: true },
      // Owning the Aurora skin means the Starter Pack was bought (v4 reads it from the skin).
      starterPackPurchased: true,
    };
    expect(migrateProgress(JSON.parse(JSON.stringify(v2)), 2, NOW)).toEqual(v2);
  });

  test('bad Phase 2 fields fall back one by one', () => {
    const out = migrateProgress(
      {
        ...V1,
        albumRewards: [2, 2, 0, 'x', 1.5, 1],
        streak: 4,
        bestStreak: 2,
        lastDailyDate: '2026-12-03',
        dailyHistory: {
          '2026-12-01': { actions: 9, stars: 2, verified: 'yes' },
          '2026-12-02': { actions: 0, stars: 2 },
          '2026-12-03': { actions: 5, stars: 4 },
          yesterday: { actions: 5, stars: 1 },
        },
        giftDayIndex: 9,
        lastGiftDate: '2026-13-01',
        entitlements: { noAds: 1, vip: true },
      },
      2,
      NOW,
    );
    expect(out.albumRewards).toEqual([1, 2]);
    expect([out.streak, out.bestStreak]).toEqual([4, 4]);
    expect(out.dailyHistory).toEqual({ '2026-12-01': { actions: 9, stars: 2, verified: false } });
    expect(out.giftDayIndex).toBe(2);
    expect(out.lastGiftDate).toBeNull();
    expect(out.entitlements).toEqual({ noAds: false, vip: true });
  });

  test('a streak without a last daily date is dropped', () => {
    expect(migrateProgress({ ...V1, streak: 6 }, 1, NOW).streak).toBe(0);
  });

  test('the VIP skin stays selected without being owned; unknown or unowned skins do not', () => {
    expect(migrateProgress({ ...V1, activeSkin: 'gold' }, 2, NOW).activeSkin).toBe('gold');
    expect(migrateProgress({ ...V1, activeSkin: 'kraft' }, 2, NOW).activeSkin).toBe('notebook');
    expect(
      migrateProgress({ ...V1, ownedShapes: ['circle', 'moon'], activeShape: 'moon' }, 2, NOW)
        .ownedShapes,
    ).toEqual(['circle']);
  });
});

describe('settings migration', () => {
  test('defaults, valid values kept, invalid values replaced', () => {
    expect(migrateSettings(undefined, 0)).toEqual(DEFAULT_SETTINGS);
    const valid = {
      sound: false,
      vibration: false,
      highContrast: true,
      reducedMotion: 'on',
      quality: 'low',
      autoQualityDowngraded: true,
      language: 'en',
      notifications: false,
      notificationPrompt: 'dismissed',
    } as const;
    expect(migrateSettings(valid, 3)).toEqual(valid);
    expect(
      migrateSettings(
        {
          sound: 'no',
          reducedMotion: 'sometimes',
          quality: 'ultra',
          language: '',
          notifications: 'yes',
          notificationPrompt: 'later',
        },
        1,
      ),
    ).toEqual(DEFAULT_SETTINGS);
  });

  test('settings v1 → v2 adds high contrast (off) and keeps the rest', () => {
    const v1 = {
      sound: false,
      vibration: true,
      reducedMotion: 'off',
      quality: 'high',
      autoQualityDowngraded: false,
      language: 'system',
    };
    expect(migrateSettings(v1, 1)).toEqual({
      ...v1,
      highContrast: false,
      notifications: true,
      notificationPrompt: 'none',
    });
  });

  test('settings v2 → v3 adds notifications (on) and a fresh soft prompt, keeping the rest', () => {
    const v2 = {
      sound: true,
      vibration: false,
      highContrast: true,
      reducedMotion: 'system',
      quality: 'auto',
      autoQualityDowngraded: true,
      language: 'ar',
    };
    expect(SETTINGS_VERSION).toBe(3);
    expect(migrateSettings(v2, 2)).toEqual({
      ...v2,
      notifications: true,
      notificationPrompt: 'none',
    });
  });

  test('effective quality and reduced motion', () => {
    expect(effectiveQuality('auto', false)).toBe('high');
    expect(effectiveQuality('auto', true)).toBe('low');
    expect(effectiveQuality('high', true)).toBe('high');
    expect(effectiveReducedMotion('system', true)).toBe(true);
    expect(effectiveReducedMotion('off', true)).toBe(false);
    expect(effectiveReducedMotion('on', false)).toBe(true);
  });
});

describe('game snapshot migration', () => {
  test('a well-formed snapshot survives', () => {
    const snapshot = {
      level: 4,
      extraPunches: 1,
      attemptExtraPunches: 1,
      log: [['f', 0, 2, 1], ['p', 1, 0], ['u'], ['h']],
    };
    expect(sanitizeSnapshot(snapshot)).toEqual(snapshot);
    expect(migrateGame({ snapshot }, 1)).toEqual({
      snapshot,
      daily: null,
      lastPlayed: 'level',
      dailyReplays: {},
    });
  });

  test('a snapshot saved before attempt tracking counts no Extra Punch this attempt', () => {
    const legacy = { level: 4, extraPunches: 2, log: [['h']] };
    expect(sanitizeSnapshot(legacy)).toEqual({ ...legacy, attemptExtraPunches: 0 });
    expect(
      sanitizeSnapshot({ level: 4, extraPunches: 1, attemptExtraPunches: 5, log: [] }),
    ).toEqual({ level: 4, extraPunches: 1, attemptExtraPunches: 1, log: [] });
  });

  test('anything malformed drops the snapshot (the level then starts fresh)', () => {
    const bad: unknown[] = [
      null,
      { level: 0, extraPunches: 0, log: [] },
      { level: 2, extraPunches: 0, log: 'x' },
      { level: 2, extraPunches: 0, log: [['f', 2, 1, 0]] },
      { level: 2, extraPunches: 0, log: [['p', 1]] },
      { level: 2, extraPunches: 0, log: [['u', 1]] },
      { level: 2, extraPunches: 0, log: [['z']] },
      {
        level: 2,
        extraPunches: 0,
        log: Array.from({ length: MAX_LOGGED_ACTIONS + 1 }, () => ['h']),
      },
    ];
    for (const value of bad) expect(sanitizeSnapshot(value)).toBeNull();
    expect(migrateGame(undefined, 0)).toEqual({
      snapshot: null,
      daily: null,
      lastPlayed: 'level',
      dailyReplays: {},
    });
  });

  test('a bad extraPunches count becomes 0 (restore clamps it to the per-level maximum)', () => {
    expect(sanitizeSnapshot({ level: 3, extraPunches: -2, log: [] })).toEqual({
      level: 3,
      extraPunches: 0,
      attemptExtraPunches: 0,
      log: [],
    });
  });
});

describe('progress v2 → v3', () => {
  test('a v2 save gets no processed transactions; a v3 list keeps unique non-empty ids', () => {
    const v2 = { ...createDefaultProgress(NOW), schemaVersion: 2 } as Record<string, unknown>;
    delete v2.processedTransactions;
    expect(migrateProgress(v2, 2, NOW).processedTransactions).toEqual([]);
    expect(
      migrateProgress({ ...v2, processedTransactions: ['GPA.1', '', 7, 'GPA.2', 'GPA.1'] }, 3, NOW)
        .processedTransactions,
    ).toEqual(['GPA.1', 'GPA.2']);
  });
});

describe('progress v3 → v4 (Phase 4)', () => {
  test('a v3 save gets the device-local monetization defaults', () => {
    const v3 = {
      ...migrateProgress({ level: 12, coins: 50 }, 3, NOW),
      processedTransactions: ['GPA.1'],
    };
    const {
      lastVipClaimDate: _a,
      starterPackOffer: _b,
      starterPackPurchased: _c,
      freeCoins: _d,
      signInNudge: _e,
      ...stored
    } = v3;
    const out = migrateProgress({ ...stored, schemaVersion: 3 }, 3, NOW);
    expect(out.level).toBe(12);
    expect(out.processedTransactions).toEqual(['GPA.1']);
    expect(out.lastVipClaimDate).toBeNull();
    expect(out.starterPackOffer).toEqual({ startedAt: null });
    expect(out.starterPackPurchased).toBe(false);
    expect(out.freeCoins).toEqual({ claimsToday: 0, date: null, lastAt: 0 });
    expect(out.signInNudge).toBe(false);
  });

  test('a valid v4 state round-trips through JSON unchanged', () => {
    const v4 = {
      ...migrateProgress({}, 4, NOW),
      lastVipClaimDate: '2026-12-04',
      starterPackOffer: { startedAt: NOW - 1000 },
      starterPackPurchased: true,
      freeCoins: { claimsToday: 3, date: '2026-12-05', lastAt: NOW - 60_000 },
      signInNudge: true,
    };
    expect(migrateProgress(JSON.parse(JSON.stringify(v4)), 4, NOW)).toEqual(v4);
  });

  test('bad Phase 4 fields fall back one by one', () => {
    const out = migrateProgress(
      {
        lastVipClaimDate: '2026-02-30',
        starterPackOffer: { startedAt: -5 },
        starterPackPurchased: 'yes',
        freeCoins: { claimsToday: 4, date: 'today', lastAt: 'x' },
        signInNudge: 1,
      },
      4,
      NOW,
    );
    expect(out.lastVipClaimDate).toBeNull();
    expect(out.starterPackOffer).toEqual({ startedAt: null });
    expect(out.starterPackPurchased).toBe(false);
    // Claims without a valid date count for no day.
    expect(out.freeCoins).toEqual({ claimsToday: 0, date: null, lastAt: 0 });
    expect(out.signInNudge).toBe(false);
  });

  test('processed transactions keep the newest 200, deduplicated', () => {
    const ids = Array.from({ length: 250 }, (_, i) => `T${i}`);
    const out = migrateProgress({ processedTransactions: [...ids, 'T249', '', 7] }, 4, NOW);
    expect(out.processedTransactions).toHaveLength(200);
    expect(out.processedTransactions[0]).toBe('T50');
    expect(out.processedTransactions[199]).toBe('T249');
  });
});
