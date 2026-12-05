/**
 * Mock ads for debug builds (spec §15): no SDK, no network. Loads succeed after a short delay, and
 * showing an ad puts the "TEST AD (mock)" overlay (`src/ui/ads/MockAdOverlay.tsx`, mounted by
 * `AdOverlayHost` in the root layout) over the app with a 3 s countdown. A rewarded mock earns its
 * reward only when the countdown has finished before it is closed. Consent is never required.
 */
import { create } from 'zustand';

import type { AdProvider, FullScreenAd, ShowOutcome } from './ads';
import type { ConsentApi, ConsentInfo } from './consent';

export type MockAdFormat = 'rewarded' | 'interstitial';

export interface MockAdRequest {
  id: number;
  format: MockAdFormat;
}

/** Seconds before a mock rewarded ad pays / a mock interstitial can be closed. */
export const MOCK_AD_SECONDS = 3;

/** Simulated load time. */
export const MOCK_LOAD_MS = 400;

interface MockAdState {
  /** The mock ad on screen, or null. */
  current: MockAdRequest | null;
}

export const useMockAdStore = create<MockAdState>(() => ({ current: null }));

let nextId = 1;
let pending: ((outcome: ShowOutcome) => void) | null = null;

/** Called by the overlay when it closes: `earned` only after a full rewarded countdown. */
export function finishMockAd(earned: boolean): void {
  const resolve = pending;
  pending = null;
  useMockAdStore.setState({ current: null });
  resolve?.({ earned });
}

function createMockAd(format: MockAdFormat): FullScreenAd {
  let loaded = false;
  return {
    load: () =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          loaded = true;
          resolve();
        }, MOCK_LOAD_MS);
      }),
    show: () => {
      if (!loaded || pending !== null) {
        return Promise.reject(new Error('Mock ad not ready'));
      }
      loaded = false;
      return new Promise<ShowOutcome>((resolve) => {
        pending = resolve;
        useMockAdStore.setState({ current: { id: nextId++, format } });
      });
    },
  };
}

const MOCK_CONSENT_INFO: ConsentInfo = {
  canRequestAds: true,
  privacyOptionsRequirementStatus: 'NOT_REQUIRED',
};

const mockConsent: ConsentApi = {
  requestInfoUpdate: () => Promise.resolve(MOCK_CONSENT_INFO),
  loadAndShowConsentFormIfRequired: () => Promise.resolve(MOCK_CONSENT_INFO),
  showPrivacyOptionsForm: () => Promise.resolve(MOCK_CONSENT_INFO),
  getConsentInfo: () => Promise.resolve(MOCK_CONSENT_INFO),
};

export function createMockAdProvider(): AdProvider {
  return {
    kind: 'mock',
    consent: mockConsent,
    initialize: () => Promise.resolve(),
    createRewarded: () => createMockAd('rewarded'),
    createInterstitial: () => createMockAd('interstitial'),
  };
}
