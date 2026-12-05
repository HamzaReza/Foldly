import {
  adRetryDelayMs,
  canShowInterstitial,
  INITIAL_AD_SCHEDULER_STATE,
  interstitialBlock,
  recordInterstitialShown,
  recordLevelWon,
  recordRewardedShown,
  sanitizeAdSchedulerState,
  type AdPlayerStatus,
  type AdSchedulerState,
  type InterstitialContext,
} from '../../src/game/adScheduler';

const MIN = 60_000;
const NOW = 1_800_000_000_000;

const ctx = (patch: Partial<InterstitialContext> = {}): InterstitialContext => ({
  level: 10,
  daily: false,
  skipped: false,
  ...patch,
});

/** A state where everything allows an interstitial. */
const state = (patch: Partial<AdSchedulerState> = {}): AdSchedulerState => ({
  lastInterstitialAt: NOW - 10 * MIN,
  lastRewardedAt: NOW - 10 * MIN,
  levelsSinceInterstitial: 3,
  ...patch,
});

const player = (patch: Partial<AdPlayerStatus> = {}): AdPlayerStatus => ({
  noAds: false,
  vip: false,
  sessionCount: 2,
  sessionStartedAt: NOW - MIN,
  ...patch,
});

describe('interstitial rules', () => {
  test('shows when every condition holds', () => {
    expect(interstitialBlock(ctx(), state(), player(), NOW)).toBeNull();
    expect(canShowInterstitial(ctx(), state(), player(), NOW)).toBe(true);
  });

  test('only from level 6', () => {
    expect(interstitialBlock(ctx({ level: 5 }), state(), player(), NOW)).toBe('level');
    expect(interstitialBlock(ctx({ level: 6 }), state(), player(), NOW)).toBeNull();
  });

  test('at least 3 levels won since the last one', () => {
    const two = state({ levelsSinceInterstitial: 2 });
    expect(interstitialBlock(ctx(), two, player(), NOW)).toBe('levelsBetween');
  });

  test('at least 2 minutes since the last interstitial', () => {
    const recent = state({ lastInterstitialAt: NOW - 2 * MIN + 1 });
    expect(interstitialBlock(ctx(), recent, player(), NOW)).toBe('sinceInterstitial');
    const enough = state({ lastInterstitialAt: NOW - 2 * MIN });
    expect(interstitialBlock(ctx(), enough, player(), NOW)).toBeNull();
  });

  test('at least 1 minute since a rewarded ad', () => {
    const recent = state({ lastRewardedAt: NOW - MIN + 1 });
    expect(interstitialBlock(ctx(), recent, player(), NOW)).toBe('sinceRewarded');
    expect(
      interstitialBlock(ctx(), state({ lastRewardedAt: NOW - MIN }), player(), NOW),
    ).toBeNull();
  });

  test('not in the first 5 minutes of the first session', () => {
    const first = player({ sessionCount: 1, sessionStartedAt: NOW - 5 * MIN + 1 });
    expect(interstitialBlock(ctx(), state(), first, NOW)).toBe('firstSession');
    const later = player({ sessionCount: 1, sessionStartedAt: NOW - 5 * MIN });
    expect(interstitialBlock(ctx(), state(), later, NOW)).toBeNull();
    // A later session has no grace period.
    const second = player({ sessionCount: 2, sessionStartedAt: NOW });
    expect(interstitialBlock(ctx(), state(), second, NOW)).toBeNull();
  });

  test('never for Remove Ads or VIP owners', () => {
    expect(interstitialBlock(ctx(), state(), player({ noAds: true }), NOW)).toBe('entitled');
    expect(interstitialBlock(ctx(), state(), player({ vip: true }), NOW)).toBe('entitled');
  });

  test('never after the Daily or a skipped level', () => {
    expect(interstitialBlock(ctx({ daily: true }), state(), player(), NOW)).toBe('daily');
    expect(interstitialBlock(ctx({ skipped: true }), state(), player(), NOW)).toBe('skipped');
  });

  test('a clock set back only holds ads back', () => {
    const future = state({ lastInterstitialAt: NOW + 60 * MIN });
    expect(interstitialBlock(ctx(), future, player(), NOW)).toBe('sinceInterstitial');
  });

  test('a fresh install counts wins from the start', () => {
    let s = INITIAL_AD_SCHEDULER_STATE;
    expect(interstitialBlock(ctx(), s, player(), NOW)).toBe('levelsBetween');
    s = recordLevelWon(recordLevelWon(recordLevelWon(s)));
    expect(interstitialBlock(ctx(), s, player(), NOW)).toBeNull();
  });
});

describe('scheduler state', () => {
  test('an interstitial resets the win count and starts its cooldown', () => {
    const shown = recordInterstitialShown(state({ levelsSinceInterstitial: 7 }), NOW);
    expect(shown).toMatchObject({ lastInterstitialAt: NOW, levelsSinceInterstitial: 0 });
    expect(interstitialBlock(ctx(), shown, player(), NOW + 3 * MIN)).toBe('levelsBetween');
  });

  test('a rewarded ad starts its own cooldown', () => {
    expect(recordRewardedShown(state(), NOW).lastRewardedAt).toBe(NOW);
  });

  test('a persisted state is read defensively', () => {
    expect(sanitizeAdSchedulerState(null)).toEqual(INITIAL_AD_SCHEDULER_STATE);
    expect(
      sanitizeAdSchedulerState({
        lastInterstitialAt: 'x',
        lastRewardedAt: 5,
        levelsSinceInterstitial: -1,
      }),
    ).toEqual({ lastInterstitialAt: null, lastRewardedAt: 5, levelsSinceInterstitial: 0 });
  });
});

test('load retries back off exponentially up to 60 s', () => {
  expect([0, 1, 2, 3, 4, 5, 6, 40].map(adRetryDelayMs)).toEqual([
    2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000, 60_000,
  ]);
});
