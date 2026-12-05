import {
  INITIAL_REVIEW_STATE,
  recordReviewPrompted,
  recordReviewWin,
  REVIEW_RULES,
  reviewBlock,
  sanitizeReviewState,
  type ReviewState,
} from '../../src/game/reviewRules';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const NOW = 1_800_000_000_000;

const state = (patch: Partial<ReviewState> = {}): ReviewState => ({
  ...INITIAL_REVIEW_STATE,
  ...patch,
});

const wins = (from: ReviewState, list: readonly [number, number][]): ReviewState =>
  list.reduce((s, [level, stars]) => recordReviewWin(s, level, stars), from);

describe('recordReviewWin', () => {
  it('counts three-star wins in a row from level 10', () => {
    expect(
      wins(state(), [
        [10, 3],
        [11, 3],
        [12, 3],
      ]).threeStarStreak,
    ).toBe(3);
  });

  it('ends the run on a win under three stars', () => {
    expect(
      wins(state(), [
        [10, 3],
        [11, 3],
        [12, 2],
      ]).threeStarStreak,
    ).toBe(0);
  });

  it('ignores wins below level 10 (neither counts nor breaks the run)', () => {
    expect(
      wins(state(), [
        [8, 3],
        [9, 3],
      ]).threeStarStreak,
    ).toBe(0);
    expect(wins(state({ threeStarStreak: 2 }), [[9, 1]]).threeStarStreak).toBe(2);
  });
});

describe('reviewBlock', () => {
  const ready = state({ threeStarStreak: 3 });

  it('allows the prompt after a run of three with no prompt or ad before', () => {
    expect(reviewBlock(ready, null, NOW)).toBeNull();
  });

  it('needs the full run', () => {
    expect(reviewBlock(state({ threeStarStreak: 2 }), null, NOW)).toBe('run');
  });

  it('asks at most three times in all', () => {
    const asked = state({ threeStarStreak: 3, promptCount: 3, lastPromptAt: NOW - 400 * DAY });
    expect(reviewBlock(asked, null, NOW)).toBe('maxPrompts');
  });

  it('waits 60 days between prompts', () => {
    const at = NOW - 60 * DAY;
    expect(reviewBlock({ ...ready, promptCount: 1, lastPromptAt: at + 1 }, null, NOW)).toBe(
      'sincePrompt',
    );
    expect(reviewBlock({ ...ready, promptCount: 1, lastPromptAt: at }, null, NOW)).toBeNull();
  });

  it('never asks right after an ad', () => {
    expect(reviewBlock(ready, NOW - REVIEW_RULES.minMsSinceAd + 1, NOW)).toBe('sinceAd');
    expect(reviewBlock(ready, NOW - REVIEW_RULES.minMsSinceAd, NOW)).toBeNull();
  });

  it('treats times in the future (clock set back) as recent', () => {
    expect(reviewBlock({ ...ready, promptCount: 1, lastPromptAt: NOW + DAY }, null, NOW)).toBe(
      'sincePrompt',
    );
    expect(reviewBlock(ready, NOW + MIN, NOW)).toBe('sinceAd');
  });
});

describe('recordReviewPrompted', () => {
  it('counts and dates the prompt and restarts the run', () => {
    expect(recordReviewPrompted(state({ threeStarStreak: 4, promptCount: 1 }), NOW)).toEqual({
      lastPromptAt: NOW,
      promptCount: 2,
      threeStarStreak: 0,
    });
  });
});

describe('sanitizeReviewState', () => {
  it('keeps valid fields and defaults the rest', () => {
    expect(sanitizeReviewState({ lastPromptAt: NOW, promptCount: 2, threeStarStreak: 1 })).toEqual({
      lastPromptAt: NOW,
      promptCount: 2,
      threeStarStreak: 1,
    });
    expect(
      sanitizeReviewState({ lastPromptAt: 'x', promptCount: -1, threeStarStreak: NaN }),
    ).toEqual(INITIAL_REVIEW_STATE);
    expect(sanitizeReviewState(null)).toEqual(INITIAL_REVIEW_STATE);
  });
});
