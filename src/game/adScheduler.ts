/**
 * Interstitial pacing (spec §5, §15), pure with an injected clock. An interstitial is shown only on
 * Next after a win, and only when every rule below holds; the ads service asks `interstitialBlock`
 * and records what happened with the `record…` helpers. The scheduler state is per device (the
 * ads service persists it under its own key), never part of the progress or the cloud save.
 * Also the rule for offering "Skip level ▶" (spec §11).
 */
import type { Game } from './controller';

export const INTERSTITIAL_RULES = {
  /** The level just won must be this or later. */
  minLevel: 6,
  /** Levels won since the last interstitial (or since tracking began). */
  minLevelsBetween: 3,
  minMsSinceInterstitial: 2 * 60_000,
  minMsSinceRewarded: 60_000,
  /** No interstitial during the first minutes of the first session. */
  firstSessionGraceMs: 5 * 60_000,
} as const;

/** Load-failure retries: doubles from this delay, capped (spec §15). */
export const AD_RETRY_BASE_MS = 2_000;
export const AD_RETRY_MAX_MS = 60_000;

/** What the play screen knows about the win the player is leaving with Next. */
export interface InterstitialContext {
  /** The level just won (the Daily passes its own play number). */
  level: number;
  daily: boolean;
  /** The level was skipped with a rewarded ad, not won. */
  skipped: boolean;
}

export interface AdSchedulerState {
  lastInterstitialAt: number | null;
  /** When the last rewarded ad closed. */
  lastRewardedAt: number | null;
  levelsSinceInterstitial: number;
}

/** The player's side of the rules, read from the progress store when Next is pressed. */
export interface AdPlayerStatus {
  noAds: boolean;
  vip: boolean;
  /** Cold launches so far, this one included (1 = the first session). */
  sessionCount: number;
  /** When this session started (the progress store's `lastOpenAt`). */
  sessionStartedAt: number;
}

export type InterstitialBlock =
  | 'entitled'
  | 'daily'
  | 'skipped'
  | 'level'
  | 'levelsBetween'
  | 'sinceInterstitial'
  | 'sinceRewarded'
  | 'firstSession';

export const INITIAL_AD_SCHEDULER_STATE: AdSchedulerState = {
  lastInterstitialAt: null,
  lastRewardedAt: null,
  levelsSinceInterstitial: 0,
};

/**
 * True while less than `ms` has passed since `at`. A time in the future (the clock was set back)
 * counts as recent, so a changed clock can only hold ads back, never show more.
 */
const within = (at: number | null, ms: number, now: number): boolean =>
  at !== null && now - at < ms;

/** The first rule that holds the interstitial back, or null when it may show. */
export function interstitialBlock(
  ctx: InterstitialContext,
  state: AdSchedulerState,
  player: AdPlayerStatus,
  now: number,
): InterstitialBlock | null {
  const rules = INTERSTITIAL_RULES;
  if (player.noAds || player.vip) return 'entitled';
  if (ctx.daily) return 'daily';
  if (ctx.skipped) return 'skipped';
  if (ctx.level < rules.minLevel) return 'level';
  if (state.levelsSinceInterstitial < rules.minLevelsBetween) return 'levelsBetween';
  if (within(state.lastInterstitialAt, rules.minMsSinceInterstitial, now)) {
    return 'sinceInterstitial';
  }
  if (within(state.lastRewardedAt, rules.minMsSinceRewarded, now)) return 'sinceRewarded';
  if (player.sessionCount <= 1 && within(player.sessionStartedAt, rules.firstSessionGraceMs, now)) {
    return 'firstSession';
  }
  return null;
}

export const canShowInterstitial = (
  ctx: InterstitialContext,
  state: AdSchedulerState,
  player: AdPlayerStatus,
  now: number,
): boolean => interstitialBlock(ctx, state, player, now) === null;

/** A numbered level was won (Daily wins and skips don't count). */
export const recordLevelWon = (state: AdSchedulerState): AdSchedulerState => ({
  ...state,
  levelsSinceInterstitial: state.levelsSinceInterstitial + 1,
});

export const recordInterstitialShown = (
  state: AdSchedulerState,
  now: number,
): AdSchedulerState => ({
  ...state,
  lastInterstitialAt: now,
  levelsSinceInterstitial: 0,
});

export const recordRewardedShown = (state: AdSchedulerState, now: number): AdSchedulerState => ({
  ...state,
  lastRewardedAt: now,
});

/** Delay before load retry number `attempt` (0-based): 2 s, 4 s, 8 s … capped at 60 s. */
export const adRetryDelayMs = (attempt: number): number =>
  Math.min(AD_RETRY_MAX_MS, AD_RETRY_BASE_MS * 2 ** Math.max(0, Math.min(attempt, 16)));

/** Reads a persisted scheduler state defensively (unknown shape → the initial state). */
export function sanitizeAdSchedulerState(input: unknown): AdSchedulerState {
  if (typeof input !== 'object' || input === null) return INITIAL_AD_SCHEDULER_STATE;
  const raw = input as Record<string, unknown>;
  const time = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  const count = raw.levelsSinceInterstitial;
  return {
    lastInterstitialAt: time(raw.lastInterstitialAt),
    lastRewardedAt: time(raw.lastRewardedAt),
    levelsSinceInterstitial:
      typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : 0,
  };
}

/** Skip level is offered after this many restarts of the same level (spec §11)… */
export const SKIP_AFTER_RESTARTS = 3;
/** …or after this long on one level. */
export const SKIP_AFTER_MS = 2 * 60_000;

/**
 * Whether "Skip level ▶" may be offered: never in the Daily, never on a won board, and only on the
 * frontier level (skipping a level already passed would change nothing).
 */
export const canOfferSkip = (
  game: Pick<Game, 'won' | 'levelNumber'>,
  daily: boolean,
  frontier: number,
): boolean => !daily && !game.won && game.levelNumber === frontier;
