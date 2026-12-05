/**
 * Ads (spec §5, §15): rewarded and interstitial only, behind one provider abstraction.
 *
 * - Debug builds use mock ads (`ads.mock.ts`, the "TEST AD (mock)" overlay).
 * - `EXPO_PUBLIC_ADS_USE_TEST_IDS=true` (the preview profile) uses Google's test units.
 * - Otherwise (production) the real units from the env. A release build without them, or with
 *   Google's sample ids, has ads disabled with a warning: test ids never ship silently.
 *
 * Nothing ad-related loads at startup: `react-native-google-mobile-ads` is imported only when
 * `ensureAdsStarted` sees the player at the start of level 5 or later, after the first frame. Then
 * UMP consent runs, and the SDK starts (PG, not child-directed, not under the age of consent) only
 * when consent allows ad requests; without it there are no ads at all.
 *
 * One rewarded and one interstitial stay preloaded; each is reloaded after it shows, and a failed
 * load retries with exponential backoff capped at 60 s. Audio is suspended while an ad is up and
 * resumed after (an ad is its own Activity; the audio service ignores the `active` event while
 * suspended). Rewarded results are `ok` only when the earned-reward event fired. Interstitials go
 * through the pure `adScheduler` rules and never block: no loaded ad, no interstitial.
 */
import { useStore } from 'zustand';
import { persist } from 'zustand/middleware';
import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  adRetryDelayMs,
  INITIAL_AD_SCHEDULER_STATE,
  interstitialBlock,
  recordInterstitialShown,
  recordLevelWon,
  recordRewardedShown,
  sanitizeAdSchedulerState,
  type AdPlayerStatus,
  type AdSchedulerState,
  type InterstitialContext,
} from '@/game/adScheduler';
import { useProgressStore } from '@/state/progressStore';
import { createPersistStorage } from '@/state/storage';
import { logger } from '@/utils/logger';

import { createMockAdProvider } from './ads.mock';
import { track } from './analytics';
import { gatherConsent, showPrivacyOptionsForm, type ConsentApi } from './consent';

export type { InterstitialContext } from '@/game/adScheduler';

export type RewardedPlacement = 'DOUBLE_COINS' | 'DAILY_GIFT_X2' | 'FREE_COINS' | 'SKIP_LEVEL';

export type AdResult =
  { ok: true } | { ok: false; reason: 'notReady' | 'dismissed' | 'disabled' | 'noConsent' };

/** Ads start once the player reaches the start of this level (the first levels are ad-free). */
export const ADS_START_LEVEL = 5;

/** Google's sample publisher: its app and unit ids must never reach a production build. */
export const GOOGLE_SAMPLE_PUBLISHER = 'ca-app-pub-3940256099942544';

// ─── Provider abstraction ────────────────────────────────────────────────────

/** How a shown ad ended. */
export interface ShowOutcome {
  /** The rewarded ad's earned-reward event fired (always false for interstitials). */
  earned: boolean;
}

/** One preloadable full-screen ad slot. */
export interface FullScreenAd {
  /** Resolves when an ad is loaded; rejects when the load fails. */
  load(): Promise<void>;
  /** Shows the loaded ad; resolves when it closes, rejects when it cannot show. */
  show(): Promise<ShowOutcome>;
}

export interface AdProvider {
  kind: 'mock' | 'google';
  consent: ConsentApi;
  /** Request configuration and SDK start; called only after consent allows ad requests. */
  initialize(): Promise<void>;
  createRewarded(): FullScreenAd;
  createInterstitial(): FullScreenAd;
}

// ─── Mode (pure) ─────────────────────────────────────────────────────────────

export interface AdsEnv {
  dev: boolean;
  useTestIds: boolean;
  appId: string;
  rewardedId: string;
  interstitialId: string;
}

export type AdsMode =
  | { kind: 'mock' }
  | { kind: 'test' }
  | { kind: 'live'; rewardedId: string; interstitialId: string }
  | { kind: 'disabled'; reason: 'missingIds' | 'sampleIds' };

export function resolveAdsMode(env: AdsEnv): AdsMode {
  if (env.dev) return { kind: 'mock' };
  if (env.useTestIds) return { kind: 'test' };
  const appId = env.appId.trim();
  const rewardedId = env.rewardedId.trim();
  const interstitialId = env.interstitialId.trim();
  const ids = [appId, rewardedId, interstitialId];
  if (ids.some((id) => id.length === 0)) return { kind: 'disabled', reason: 'missingIds' };
  if (ids.some((id) => id.startsWith(GOOGLE_SAMPLE_PUBLISHER))) {
    return { kind: 'disabled', reason: 'sampleIds' };
  }
  return { kind: 'live', rewardedId, interstitialId };
}

const readEnv = (): AdsEnv => ({
  dev: typeof __DEV__ !== 'undefined' && __DEV__,
  useTestIds: process.env.EXPO_PUBLIC_ADS_USE_TEST_IDS === 'true',
  appId: process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID ?? '',
  rewardedId: process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID ?? '',
  interstitialId: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID ?? '',
});

// ─── Google provider (loaded lazily) ─────────────────────────────────────────

/** The parts of the library's `RewardedAd` / `InterstitialAd` this service uses. */
interface NativeFullScreenAd {
  load(): void;
  show(): Promise<void>;
  addAdEventsListener(listener: (event: { type: string; payload: unknown }) => void): () => void;
  destroy(): void;
}

/**
 * Wraps the library's one-shot ads: every load creates a fresh native ad, so a closed ad is never
 * shown twice. Event names are passed in so this file never imports the library eagerly.
 */
function nativeSlot(
  create: () => NativeFullScreenAd,
  events: { loaded: readonly string[]; error: string; closed: string; earned: string | null },
): FullScreenAd {
  let ad: NativeFullScreenAd | null = null;
  let unsubscribe: (() => void) | null = null;
  let onLoaded: (() => void) | null = null;
  let onLoadError: ((error: unknown) => void) | null = null;
  let onClosed: (() => void) | null = null;
  let onShowError: ((error: unknown) => void) | null = null;
  let earned = false;

  const dispose = () => {
    unsubscribe?.();
    unsubscribe = null;
    ad?.destroy();
    ad = null;
  };

  return {
    load: () =>
      new Promise<void>((resolve, reject) => {
        dispose();
        const next = create();
        ad = next;
        onLoaded = resolve;
        onLoadError = reject;
        unsubscribe = next.addAdEventsListener(({ type, payload }) => {
          if (events.loaded.includes(type)) {
            onLoaded?.();
            onLoaded = null;
            onLoadError = null;
          } else if (type === events.error) {
            if (onLoadError !== null) {
              onLoadError(payload);
              onLoaded = null;
              onLoadError = null;
            } else {
              onShowError?.(payload);
              onShowError = null;
              onClosed = null;
            }
          } else if (events.earned !== null && type === events.earned) {
            earned = true;
          } else if (type === events.closed) {
            onClosed?.();
            onClosed = null;
            onShowError = null;
          }
        });
        next.load();
      }),
    show: () =>
      new Promise<ShowOutcome>((resolve, reject) => {
        const current = ad;
        if (current === null) {
          reject(new Error('No ad loaded'));
          return;
        }
        earned = false;
        onClosed = () => {
          resolve({ earned });
          dispose();
        };
        onShowError = (error) => {
          reject(error);
          dispose();
        };
        current.show().catch((error: unknown) => {
          onClosed = null;
          onShowError = null;
          reject(error);
          dispose();
        });
      }),
  };
}

async function loadGoogleProvider(mode: Extract<AdsMode, { kind: 'test' | 'live' }>) {
  const lib = await import('react-native-google-mobile-ads');
  const units =
    mode.kind === 'test'
      ? { rewarded: lib.TestIds.REWARDED, interstitial: lib.TestIds.INTERSTITIAL }
      : { rewarded: mode.rewardedId, interstitial: mode.interstitialId };
  const sdk = lib.default();
  const common = {
    error: lib.AdEventType.ERROR as string,
    closed: lib.AdEventType.CLOSED as string,
  };
  const provider: AdProvider = {
    kind: 'google',
    consent: lib.AdsConsent,
    initialize: async () => {
      await sdk.setRequestConfiguration({
        maxAdContentRating: lib.MaxAdContentRating.PG,
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
      });
      await sdk.initialize();
    },
    createRewarded: () =>
      nativeSlot(
        () => lib.RewardedAd.createForAdRequest(units.rewarded) as unknown as NativeFullScreenAd,
        {
          ...common,
          loaded: [lib.RewardedAdEventType.LOADED, lib.AdEventType.LOADED],
          earned: lib.RewardedAdEventType.EARNED_REWARD,
        },
      ),
    createInterstitial: () =>
      nativeSlot(
        () =>
          lib.InterstitialAd.createForAdRequest(
            units.interstitial,
          ) as unknown as NativeFullScreenAd,
        { ...common, loaded: [lib.AdEventType.LOADED], earned: null },
      ),
  };
  return provider;
}

// ─── Controller ──────────────────────────────────────────────────────────────

export type AdsStatus = 'idle' | 'starting' | 'ready' | 'disabled' | 'noConsent';

export interface AdsRuntime {
  status: AdsStatus;
  rewardedReady: boolean;
  interstitialReady: boolean;
  privacyRequired: boolean;
  /** A full-screen ad is up. */
  showing: boolean;
}

export const INITIAL_ADS_RUNTIME: AdsRuntime = {
  status: 'idle',
  rewardedReady: false,
  interstitialReady: false,
  privacyRequired: false,
  showing: false,
};

export interface AdsDeps {
  mode: AdsMode;
  loadProvider: (mode: Exclude<AdsMode, { kind: 'disabled' }>) => Promise<AdProvider>;
  now: () => number;
  suspendAudio: () => Promise<void>;
  resumeAudio: () => Promise<void>;
  player: () => AdPlayerStatus;
  scheduler: { get: () => AdSchedulerState; set: (state: AdSchedulerState) => void };
  /** Runs `start` once the first frame is drawn and the JS thread is idle. */
  afterFirstFrame: (start: () => void) => void;
  /** Logged in release builds too (ads disabled for a configuration reason). */
  warn: (message: string) => void;
}

interface Slot {
  ad: FullScreenAd | null;
  ready: boolean;
  loading: boolean;
  attempts: number;
  retry: ReturnType<typeof setTimeout> | null;
}

const emptySlot = (): Slot => ({
  ad: null,
  ready: false,
  loading: false,
  attempts: 0,
  retry: null,
});

export function createAdsController(deps: AdsDeps) {
  const runtime: StoreApi<AdsRuntime> = createStore<AdsRuntime>(() => INITIAL_ADS_RUNTIME);
  const rewarded = emptySlot();
  const interstitial = emptySlot();
  let provider: AdProvider | null = null;
  let startRequested = false;
  let sdkStarted = false;
  let showing = false;

  const status = () => runtime.getState().status;

  const publish = () =>
    runtime.setState({
      rewardedReady: rewarded.ready,
      interstitialReady: interstitial.ready,
      showing,
    });

  const stopSlot = (slot: Slot) => {
    if (slot.retry !== null) clearTimeout(slot.retry);
    slot.retry = null;
    slot.ready = false;
  };

  const load = (slot: Slot) => {
    const ad = slot.ad;
    if (ad === null || slot.ready || slot.loading || slot.retry !== null) return;
    if (status() !== 'ready') return;
    slot.loading = true;
    ad.load().then(
      () => {
        slot.loading = false;
        if (slot.ad !== ad) return;
        slot.ready = status() === 'ready';
        slot.attempts = 0;
        publish();
      },
      (error: unknown) => {
        slot.loading = false;
        if (slot.ad !== ad) return;
        const delay = adRetryDelayMs(slot.attempts);
        slot.attempts += 1;
        logger.warn(`Ad load failed, retrying in ${delay} ms`, error);
        track('ad_load_failed', { format: slot === rewarded ? 'rewarded' : 'interstitial' });
        slot.retry = setTimeout(() => {
          slot.retry = null;
          load(slot);
        }, delay);
      },
    );
  };

  const startSdk = async (current: AdProvider) => {
    if (!sdkStarted) {
      try {
        await current.initialize();
      } catch (error: unknown) {
        deps.warn(`Ads disabled: the ads SDK did not start (${String(error)})`);
        runtime.setState({ status: 'disabled' });
        return;
      }
      sdkStarted = true;
      rewarded.ad = current.createRewarded();
      interstitial.ad = current.createInterstitial();
    }
    runtime.setState({ status: 'ready' });
    load(rewarded);
    load(interstitial);
  };

  const start = async () => {
    const mode = deps.mode;
    if (mode.kind === 'disabled') return;
    let current: AdProvider;
    try {
      current = await deps.loadProvider(mode);
    } catch (error: unknown) {
      deps.warn(`Ads disabled: the ads module could not load (${String(error)})`);
      runtime.setState({ status: 'disabled' });
      return;
    }
    provider = current;
    const consent = await gatherConsent(current.consent);
    runtime.setState({ privacyRequired: consent.privacyRequired });
    if (!consent.canRequestAds) {
      runtime.setState({ status: 'noConsent' });
      return;
    }
    await startSdk(current);
  };

  /** Shows the slot's ad with audio suspended; null when it could not show. */
  const present = async (slot: Slot): Promise<ShowOutcome | null> => {
    const ad = slot.ad;
    if (ad === null) return null;
    showing = true;
    slot.ready = false;
    publish();
    try {
      await deps.suspendAudio();
    } catch (error: unknown) {
      logger.warn('Audio suspend before an ad failed', error);
    }
    let outcome: ShowOutcome | null;
    try {
      outcome = await ad.show();
    } catch (error: unknown) {
      logger.warn('Ad could not show', error);
      outcome = null;
    }
    showing = false;
    publish();
    deps.resumeAudio().catch((error: unknown) => logger.warn('Audio resume failed', error));
    load(slot);
    return outcome;
  };

  return {
    runtime,

    ensureAdsStarted(levelReached: number): void {
      if (startRequested || !(levelReached >= ADS_START_LEVEL)) return;
      startRequested = true;
      const mode = deps.mode;
      if (mode.kind === 'disabled') {
        deps.warn(
          mode.reason === 'missingIds'
            ? 'Ads disabled: production AdMob ids are missing (EXPO_PUBLIC_ADMOB_*)'
            : "Ads disabled: Google's sample AdMob ids are set in a production build",
        );
        runtime.setState({ status: 'disabled' });
        return;
      }
      runtime.setState({ status: 'starting' });
      deps.afterFirstFrame(() => {
        start().catch((error: unknown) => {
          deps.warn(`Ads disabled: start failed (${String(error)})`);
          runtime.setState({ status: 'disabled' });
        });
      });
    },

    async showRewarded(placement: RewardedPlacement): Promise<AdResult> {
      track('ad_rewarded_requested', { placement });
      const current = status();
      if (current === 'disabled') return { ok: false, reason: 'disabled' };
      if (current === 'noConsent') return { ok: false, reason: 'noConsent' };
      if (current !== 'ready' || showing || !rewarded.ready) {
        load(rewarded);
        return { ok: false, reason: 'notReady' };
      }
      logger.debug(`Rewarded ad: ${placement}`);
      const outcome = await present(rewarded);
      if (outcome === null) return { ok: false, reason: 'notReady' };
      deps.scheduler.set(recordRewardedShown(deps.scheduler.get(), deps.now()));
      if (outcome.earned) track('ad_rewarded_earned', { placement });
      return outcome.earned ? { ok: true } : { ok: false, reason: 'dismissed' };
    },

    async maybeShowInterstitial(ctx: InterstitialContext): Promise<void> {
      if (status() !== 'ready' || showing) return;
      const block = interstitialBlock(ctx, deps.scheduler.get(), deps.player(), deps.now());
      if (block !== null) {
        logger.debug(`Interstitial skipped: ${block}`);
        return;
      }
      if (!interstitial.ready) {
        load(interstitial);
        return;
      }
      const outcome = await present(interstitial);
      if (outcome !== null) {
        deps.scheduler.set(recordInterstitialShown(deps.scheduler.get(), deps.now()));
        track('ad_interstitial_shown');
      }
    },

    /** A numbered level was won (counts toward the interstitial spacing). */
    noteLevelWon(): void {
      deps.scheduler.set(recordLevelWon(deps.scheduler.get()));
    },

    async showAdPrivacyOptions(): Promise<void> {
      const current = provider;
      if (current === null) return;
      const consent = await showPrivacyOptionsForm(current.consent);
      runtime.setState({ privacyRequired: consent.privacyRequired });
      if (consent.canRequestAds && status() === 'noConsent') {
        await startSdk(current);
      } else if (!consent.canRequestAds && status() === 'ready') {
        stopSlot(rewarded);
        stopSlot(interstitial);
        runtime.setState({ status: 'noConsent' });
        publish();
      }
    },
  };
}

export type AdsController = ReturnType<typeof createAdsController>;

// ─── Default instance ────────────────────────────────────────────────────────

/** Per-device interstitial pacing (never in the progress or the cloud save). */
const ADS_STORAGE_KEY = 'foldly.ads';

const useAdSchedulerStore = createStore<AdSchedulerState>()(
  persist(() => INITIAL_AD_SCHEDULER_STATE, {
    name: ADS_STORAGE_KEY,
    version: 1,
    storage: createPersistStorage<AdSchedulerState>(),
    merge: (persisted, current) =>
      persisted === undefined ? current : sanitizeAdSchedulerState(persisted),
  }),
);

const afterFirstFrame = (start: () => void): void => {
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => unknown })
    .requestIdleCallback;
  // Two frames: the screen that asked has drawn, then wait for an idle moment.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => (idle !== undefined ? idle(start) : setTimeout(start, 0))),
  );
};

const controller = createAdsController({
  mode: resolveAdsMode(readEnv()),
  loadProvider: (mode) =>
    mode.kind === 'mock' ? Promise.resolve(createMockAdProvider()) : loadGoogleProvider(mode),
  now: () => Date.now(),
  // Through a lazy import: screens that only read ad state (Settings, Shop) don't pull in the
  // native audio module; the audio service is already loaded by the root layout anyway.
  suspendAudio: async () => (await import('./audio')).suspendAudio(),
  resumeAudio: async () => (await import('./audio')).resumeAudio(),
  player: () => {
    const s = useProgressStore.getState();
    return {
      noAds: s.entitlements.noAds,
      vip: s.entitlements.vip,
      sessionCount: s.sessionCount,
      sessionStartedAt: s.lastOpenAt,
    };
  },
  scheduler: {
    get: () => useAdSchedulerStore.getState(),
    set: (state) => useAdSchedulerStore.setState(state, true),
  },
  afterFirstFrame,
  // Release builds too: a store build without ads must say why in logcat.
  warn: (message) => console.warn(`[foldly] ${message}`),
});

/** Consent, then SDK init, only from the start of level 5 on; safe to call on every screen. */
export const ensureAdsStarted = (levelReached: number): void =>
  controller.ensureAdsStarted(levelReached);

/** Shows a rewarded ad; `ok` only when the reward was earned. Grant the reward only then. */
export const showRewarded = (placement: RewardedPlacement): Promise<AdResult> =>
  controller.showRewarded(placement);

/** On Next after a win: shows an interstitial when the scheduler allows and one is loaded. */
export const maybeShowInterstitial = (ctx: InterstitialContext): Promise<void> =>
  controller.maybeShowInterstitial(ctx);

/** The play screen reports every numbered-level win (interstitial spacing). */
export const noteLevelWonForAds = (): void => controller.noteLevelWon();

/** When the last ad of either format closed on this device, or null (the review prompt waits). */
export const lastAdShownAt = (): number | null => {
  const { lastInterstitialAt, lastRewardedAt } = useAdSchedulerStore.getState();
  if (lastInterstitialAt === null) return lastRewardedAt;
  return lastRewardedAt === null ? lastInterstitialAt : Math.max(lastInterstitialAt, lastRewardedAt);
};

export const showAdPrivacyOptions = (): Promise<void> => controller.showAdPrivacyOptions();

/** Ads started, consented and running: rewarded buttons are offered. */
export const useAdsAvailable = (): boolean =>
  useStore(controller.runtime, (s) => s.status === 'ready');

/** A rewarded ad is loaded and can show now. */
export const useRewardedReady = (): boolean =>
  useStore(controller.runtime, (s) => s.status === 'ready' && s.rewardedReady && !s.showing);

/** Settings shows "Ad privacy options" only when UMP requires it. */
export const useAdPrivacyRequired = (): boolean =>
  useStore(controller.runtime, (s) => s.privacyRequired);
