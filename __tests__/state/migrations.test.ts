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
    expect(out.ownedSkins).toEqual(['notebook']);
    expect(out.activeSkin).toBe('notebook');
    expect(out.ownedShapes).toEqual(['circle']);
    expect(out.activeShape).toBe('circle');
    expect(out.tutorialDone).toBe(false);
  });
});

describe('settings migration', () => {
  test('defaults, valid values kept, invalid values replaced', () => {
    expect(migrateSettings(undefined, 0)).toEqual(DEFAULT_SETTINGS);
    const valid = {
      sound: false,
      vibration: false,
      reducedMotion: 'on',
      quality: 'low',
      autoQualityDowngraded: true,
      language: 'en',
    } as const;
    expect(migrateSettings(valid, 1)).toEqual(valid);
    expect(
      migrateSettings(
        { sound: 'no', reducedMotion: 'sometimes', quality: 'ultra', language: '' },
        1,
      ),
    ).toEqual(DEFAULT_SETTINGS);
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
    expect(migrateGame({ snapshot }, 1)).toEqual({ snapshot });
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
    expect(migrateGame(undefined, 0)).toEqual({ snapshot: null });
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
