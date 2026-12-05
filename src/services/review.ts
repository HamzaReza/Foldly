/**
 * The in-app store review prompt (spec §21) over `expo-store-review`, which shows Google Play's
 * own review sheet (no text of ours). The rules live in `@/game/reviewRules`; this service keeps
 * their state per device (never in the progress or the cloud save) and asks Play when they allow.
 * Play decides by itself whether the sheet really appears and never says, so a request counts as
 * a prompt. `expo-store-review` itself is imported only when a review is due.
 */
import { persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import {
  INITIAL_REVIEW_STATE,
  recordReviewPrompted,
  recordReviewWin,
  reviewBlock,
  sanitizeReviewState,
  type ReviewState,
} from '@/game/reviewRules';
import { createPersistStorage } from '@/state/storage';
import { logger } from '@/utils/logger';

import { lastAdShownAt } from './ads';

export interface StoreReviewApi {
  isAvailableAsync(): Promise<boolean>;
  requestReview(): Promise<void>;
}

export interface ReviewDeps {
  now: () => number;
  /** When the last ad (interstitial or rewarded) closed, or null. */
  lastAdAt: () => number | null;
  state: { get: () => ReviewState; set: (state: ReviewState) => void };
  loadStoreReview: () => Promise<StoreReviewApi>;
}

export function createReviewController(deps: ReviewDeps) {
  let asking = false;
  return {
    /** A numbered level was won and its win overlay is up: records it, then asks Play when due. */
    async afterWin(level: number, stars: number): Promise<boolean> {
      deps.state.set(recordReviewWin(deps.state.get(), level, stars));
      if (asking) return false;
      const block = reviewBlock(deps.state.get(), deps.lastAdAt(), deps.now());
      if (block !== null) return false;
      asking = true;
      try {
        const api = await deps.loadStoreReview();
        if (!(await api.isAvailableAsync())) return false;
        deps.state.set(recordReviewPrompted(deps.state.get(), deps.now()));
        await api.requestReview();
        return true;
      } catch (error: unknown) {
        logger.warn('Store review request failed', error);
        return false;
      } finally {
        asking = false;
      }
    },
  };
}

// ─── Default instance ────────────────────────────────────────────────────────

const REVIEW_STORAGE_KEY = 'foldly.review';

const reviewStore = createStore<ReviewState>()(
  persist(() => INITIAL_REVIEW_STATE, {
    name: REVIEW_STORAGE_KEY,
    version: 1,
    storage: createPersistStorage<ReviewState>(),
    merge: (persisted, current) =>
      persisted === undefined ? current : sanitizeReviewState(persisted),
  }),
);

const controller = createReviewController({
  now: () => Date.now(),
  lastAdAt: lastAdShownAt,
  state: {
    get: () => reviewStore.getState(),
    set: (state) => reviewStore.setState(state, true),
  },
  loadStoreReview: () => import('expo-store-review'),
});

export const reviewAfterWin = (level: number, stars: number): Promise<boolean> =>
  controller.afterWin(level, stars);
