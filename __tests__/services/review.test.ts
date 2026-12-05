import { INITIAL_REVIEW_STATE, type ReviewState } from '../../src/game/reviewRules';
import { createReviewController, type StoreReviewApi } from '../../src/services/review';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = 1_800_000_000_000;

function setup(options: { available?: boolean; lastAdAt?: number | null } = {}) {
  let saved: ReviewState = INITIAL_REVIEW_STATE;
  const api: StoreReviewApi = {
    isAvailableAsync: jest.fn(async () => options.available ?? true),
    requestReview: jest.fn(async () => undefined),
  };
  const controller = createReviewController({
    now: () => NOW,
    lastAdAt: () => options.lastAdAt ?? null,
    state: { get: () => saved, set: (next) => (saved = next) },
    loadStoreReview: async () => api,
  });
  return { controller, api, state: () => saved };
}

describe('review controller', () => {
  it('asks Play on the third three-star win in a row from level 10, then restarts the run', async () => {
    const { controller, api, state } = setup();
    expect(await controller.afterWin(10, 3)).toBe(false);
    expect(await controller.afterWin(11, 3)).toBe(false);
    expect(await controller.afterWin(12, 3)).toBe(true);
    expect(api.requestReview).toHaveBeenCalledTimes(1);
    expect(state()).toEqual({ lastPromptAt: NOW, promptCount: 1, threeStarStreak: 0 });
  });

  it('holds the prompt right after an ad and keeps the run for a later win', async () => {
    const { controller, api, state } = setup({ lastAdAt: NOW - 1000 });
    for (const level of [10, 11, 12]) await controller.afterWin(level, 3);
    expect(api.requestReview).not.toHaveBeenCalled();
    expect(state().threeStarStreak).toBe(3);
  });

  it('does not count a prompt when the store review is unavailable', async () => {
    const { controller, api, state } = setup({ available: false });
    for (const level of [10, 11, 12]) await controller.afterWin(level, 3);
    expect(api.requestReview).not.toHaveBeenCalled();
    expect(state().promptCount).toBe(0);
  });
});
