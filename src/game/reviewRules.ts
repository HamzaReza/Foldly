/**
 * When to ask for a store review (spec §21), pure with an injected clock. The prompt is asked only
 * after 3 stars on 3 numbered levels in a row at level 10 or later, at most once per 60 days and
 * 3 times in all, and never right after an ad. The review service records each numbered win here
 * and asks `reviewBlock` before it calls the store.
 */

export const REVIEW_RULES = {
  /** Wins below this level neither count toward the run nor break it. */
  minLevel: 10,
  /** Three-star wins in a row needed. */
  threeStarRun: 3,
  minMsBetweenPrompts: 60 * 24 * 60 * 60_000,
  maxPrompts: 3,
  /** No prompt within this long of an ad closing (interstitial or rewarded). */
  minMsSinceAd: 2 * 60_000,
} as const;

/** Per-device review state (field names from spec §19). */
export interface ReviewState {
  lastPromptAt: number | null;
  promptCount: number;
  /** Three-star numbered wins in a row at level 10 or later. */
  threeStarStreak: number;
}

export const INITIAL_REVIEW_STATE: ReviewState = {
  lastPromptAt: null,
  promptCount: 0,
  threeStarStreak: 0,
};

export type ReviewBlock = 'run' | 'maxPrompts' | 'sincePrompt' | 'sinceAd';

/** A numbered level was won: a 3-star win at level 10+ extends the run, a lower score ends it. */
export function recordReviewWin(state: ReviewState, level: number, stars: number): ReviewState {
  if (level < REVIEW_RULES.minLevel) return state;
  return { ...state, threeStarStreak: stars >= 3 ? state.threeStarStreak + 1 : 0 };
}

/**
 * True while less than `ms` has passed since `at`. A time in the future (the clock was set back)
 * counts as recent, so a changed clock can only hold the prompt back.
 */
const within = (at: number | null, ms: number, now: number): boolean =>
  at !== null && now - at < ms;

/** The first rule that holds the prompt back, or null when it may be asked now. */
export function reviewBlock(
  state: ReviewState,
  lastAdAt: number | null,
  now: number,
): ReviewBlock | null {
  const rules = REVIEW_RULES;
  if (state.threeStarStreak < rules.threeStarRun) return 'run';
  if (state.promptCount >= rules.maxPrompts) return 'maxPrompts';
  if (within(state.lastPromptAt, rules.minMsBetweenPrompts, now)) return 'sincePrompt';
  if (within(lastAdAt, rules.minMsSinceAd, now)) return 'sinceAd';
  return null;
}

/** The prompt was asked: counted, dated, and the run starts over. */
export const recordReviewPrompted = (state: ReviewState, now: number): ReviewState => ({
  lastPromptAt: now,
  promptCount: state.promptCount + 1,
  threeStarStreak: 0,
});

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;

/** Reads a persisted review state field by field; anything malformed falls back to its default. */
export function sanitizeReviewState(raw: unknown): ReviewState {
  if (typeof raw !== 'object' || raw === null) return INITIAL_REVIEW_STATE;
  const r = raw as Record<string, unknown>;
  const at = r.lastPromptAt;
  return {
    lastPromptAt: typeof at === 'number' && Number.isFinite(at) ? at : null,
    promptCount: count(r.promptCount),
    threeStarStreak: count(r.threeStarStreak),
  };
}
