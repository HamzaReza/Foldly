import {
  createAdsController,
  resolveAdsMode,
  type AdProvider,
  type AdsDeps,
  type FullScreenAd,
  type ShowOutcome,
} from '../../src/services/ads';
import {
  INITIAL_AD_SCHEDULER_STATE,
  type AdSchedulerState,
  type InterstitialContext,
} from '../../src/game/adScheduler';
import type { ConsentApi, ConsentInfo } from '../../src/services/consent';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../src/services/audio', () => ({
  suspendAudio: jest.fn(() => Promise.resolve()),
  resumeAudio: jest.fn(() => Promise.resolve()),
}));

const NOW = 1_800_000_000_000;

/** A fake ad slot: each load takes the next scripted result (default success). */
class FakeAd implements FullScreenAd {
  loads = 0;
  shows = 0;
  loadResults: ('ok' | 'fail')[] = [];
  showResult: ShowOutcome | 'fail' = { earned: true };
  constructor(
    private readonly log: string[],
    private readonly name: string,
  ) {}
  load() {
    this.loads += 1;
    const result = this.loadResults.shift() ?? 'ok';
    return result === 'ok' ? Promise.resolve() : Promise.reject(new Error('no fill'));
  }
  show() {
    this.shows += 1;
    this.log.push(`show:${this.name}`);
    const result = this.showResult;
    return result === 'fail' ? Promise.reject(new Error('show failed')) : Promise.resolve(result);
  }
}

const info = (canRequestAds: boolean, required = false): ConsentInfo => ({
  canRequestAds,
  privacyOptionsRequirementStatus: required ? 'REQUIRED' : 'NOT_REQUIRED',
});

function setup(options: { consent?: ConsentInfo; privacyForm?: ConsentInfo } = {}) {
  const log: string[] = [];
  const rewarded = new FakeAd(log, 'rewarded');
  const interstitial = new FakeAd(log, 'interstitial');
  const consentInfo = options.consent ?? info(true);
  const consent: ConsentApi = {
    requestInfoUpdate: jest.fn(() => Promise.resolve(consentInfo)),
    loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(consentInfo)),
    showPrivacyOptionsForm: jest.fn(() => Promise.resolve(options.privacyForm ?? consentInfo)),
    getConsentInfo: jest.fn(() => Promise.resolve(consentInfo)),
  };
  const initialize = jest.fn(() => {
    log.push('initialize');
    return Promise.resolve();
  });
  const provider: AdProvider = {
    kind: 'mock',
    consent,
    initialize,
    createRewarded: () => rewarded,
    createInterstitial: () => interstitial,
  };
  let scheduler: AdSchedulerState = { ...INITIAL_AD_SCHEDULER_STATE, levelsSinceInterstitial: 3 };
  const pending: (() => void)[] = [];
  const deps: AdsDeps = {
    mode: { kind: 'mock' },
    loadProvider: jest.fn(() => Promise.resolve(provider)),
    now: () => NOW,
    suspendAudio: jest.fn(() => {
      log.push('suspend');
      return Promise.resolve();
    }),
    resumeAudio: jest.fn(() => {
      log.push('resume');
      return Promise.resolve();
    }),
    player: () => ({ noAds: false, vip: false, sessionCount: 3, sessionStartedAt: NOW - 60_000 }),
    scheduler: { get: () => scheduler, set: (s) => (scheduler = s) },
    afterFirstFrame: (start) => pending.push(start),
    warn: jest.fn(),
  };
  const ads = createAdsController(deps);
  const firstFrame = async () => {
    pending.splice(0).forEach((run) => run());
    await jest.advanceTimersByTimeAsync(0);
  };
  return {
    ads,
    deps,
    log,
    rewarded,
    interstitial,
    consent,
    initialize,
    firstFrame,
    scheduler: () => scheduler,
    setScheduler: (s: AdSchedulerState) => (scheduler = s),
  };
}

const win = (patch: Partial<InterstitialContext> = {}): InterstitialContext => ({
  level: 10,
  daily: false,
  skipped: false,
  ...patch,
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('start', () => {
  test('nothing before the start of level 5, and only after the first frame', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(4);
    await t.firstFrame();
    expect(t.deps.loadProvider).not.toHaveBeenCalled();
    expect(t.ads.runtime.getState().status).toBe('idle');

    t.ads.ensureAdsStarted(5);
    expect(t.ads.runtime.getState().status).toBe('starting');
    expect(t.deps.loadProvider).not.toHaveBeenCalled();
    await t.firstFrame();
    expect(t.consent.requestInfoUpdate).toHaveBeenCalled();
    expect(t.consent.loadAndShowConsentFormIfRequired).toHaveBeenCalled();
    expect(t.initialize).toHaveBeenCalledTimes(1);
    expect(t.ads.runtime.getState()).toMatchObject({
      status: 'ready',
      rewardedReady: true,
      interstitialReady: true,
    });
  });

  test('starts once however often it is asked', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(7);
    t.ads.ensureAdsStarted(8);
    await t.firstFrame();
    expect(t.deps.loadProvider).toHaveBeenCalledTimes(1);
  });

  test('without consent the SDK never starts and no ad shows', async () => {
    const t = setup({ consent: info(false, true) });
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    expect(t.initialize).not.toHaveBeenCalled();
    expect(t.ads.runtime.getState()).toMatchObject({ status: 'noConsent', privacyRequired: true });
    await expect(t.ads.showRewarded('DOUBLE_COINS')).resolves.toEqual({
      ok: false,
      reason: 'noConsent',
    });
  });

  test('consent given later in the privacy options starts the SDK', async () => {
    const t = setup({ consent: info(false, true), privacyForm: info(true, true) });
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    await t.ads.showAdPrivacyOptions();
    await jest.advanceTimersByTimeAsync(0);
    expect(t.initialize).toHaveBeenCalledTimes(1);
    expect(t.ads.runtime.getState().status).toBe('ready');
  });

  test('consent withdrawn in the privacy options stops ads', async () => {
    const t = setup({ consent: info(true, true), privacyForm: info(false, true) });
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    await t.ads.showAdPrivacyOptions();
    expect(t.ads.runtime.getState()).toMatchObject({ status: 'noConsent', rewardedReady: false });
  });

  test('a disabled configuration warns and never loads the SDK', async () => {
    const t = setup();
    const ads = createAdsController({
      ...t.deps,
      mode: { kind: 'disabled', reason: 'missingIds' },
    });
    ads.ensureAdsStarted(9);
    await t.firstFrame();
    expect(t.deps.warn).toHaveBeenCalledWith(expect.stringContaining('missing'));
    expect(t.deps.loadProvider).not.toHaveBeenCalled();
    await expect(ads.showRewarded('FREE_COINS')).resolves.toEqual({
      ok: false,
      reason: 'disabled',
    });
  });
});

describe('rewarded', () => {
  test('ok only on the earned reward; audio paused around the ad; reloaded after', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    const result = await t.ads.showRewarded('DOUBLE_COINS');
    expect(result).toEqual({ ok: true });
    expect(t.log.filter((e) => e !== 'initialize')).toEqual(['suspend', 'show:rewarded', 'resume']);
    await jest.advanceTimersByTimeAsync(0);
    expect(t.rewarded.loads).toBe(2);
    expect(t.ads.runtime.getState().rewardedReady).toBe(true);
    expect(t.scheduler().lastRewardedAt).toBe(NOW);
  });

  test('closing early is a dismissal, not a reward', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    t.rewarded.showResult = { earned: false };
    await expect(t.ads.showRewarded('SKIP_LEVEL')).resolves.toEqual({
      ok: false,
      reason: 'dismissed',
    });
  });

  test('no ad loaded → notReady (and no audio change)', async () => {
    const t = setup();
    t.rewarded.loadResults = ['fail'];
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    await expect(t.ads.showRewarded('DAILY_GIFT_X2')).resolves.toEqual({
      ok: false,
      reason: 'notReady',
    });
    expect(t.deps.suspendAudio).not.toHaveBeenCalled();
    // Not started yet is not ready either.
    const idle = setup();
    await expect(idle.ads.showRewarded('FREE_COINS')).resolves.toEqual({
      ok: false,
      reason: 'notReady',
    });
  });

  test('a failed show resumes audio and reports notReady', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    t.rewarded.showResult = 'fail';
    await expect(t.ads.showRewarded('DOUBLE_COINS')).resolves.toEqual({
      ok: false,
      reason: 'notReady',
    });
    expect(t.deps.resumeAudio).toHaveBeenCalledTimes(1);
  });

  test('failed loads retry with backoff: 2 s, 4 s, 8 s', async () => {
    const t = setup();
    t.rewarded.loadResults = ['fail', 'fail', 'fail'];
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    expect(t.rewarded.loads).toBe(1);
    await jest.advanceTimersByTimeAsync(1_999);
    expect(t.rewarded.loads).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(t.rewarded.loads).toBe(2);
    await jest.advanceTimersByTimeAsync(4_000);
    expect(t.rewarded.loads).toBe(3);
    await jest.advanceTimersByTimeAsync(8_000);
    expect(t.rewarded.loads).toBe(4);
    expect(t.ads.runtime.getState().rewardedReady).toBe(true);
  });
});

describe('interstitial', () => {
  test('shows when the scheduler allows, then resets the pacing', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    await t.ads.maybeShowInterstitial(win());
    expect(t.interstitial.shows).toBe(1);
    expect(t.scheduler()).toMatchObject({ lastInterstitialAt: NOW, levelsSinceInterstitial: 0 });
    expect(t.deps.suspendAudio).toHaveBeenCalled();
    expect(t.deps.resumeAudio).toHaveBeenCalled();
  });

  test('skipped when a rule holds it back', async () => {
    const t = setup();
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    await t.ads.maybeShowInterstitial(win({ daily: true }));
    await t.ads.maybeShowInterstitial(win({ skipped: true }));
    await t.ads.maybeShowInterstitial(win({ level: 5 }));
    t.setScheduler({ ...t.scheduler(), levelsSinceInterstitial: 2 });
    await t.ads.maybeShowInterstitial(win());
    expect(t.interstitial.shows).toBe(0);
  });

  test('never blocks: no loaded ad means no interstitial', async () => {
    const t = setup();
    t.interstitial.loadResults = ['fail'];
    t.ads.ensureAdsStarted(5);
    await t.firstFrame();
    await t.ads.maybeShowInterstitial(win());
    expect(t.interstitial.shows).toBe(0);
    expect(t.deps.suspendAudio).not.toHaveBeenCalled();
  });

  test('level wins count toward the spacing', () => {
    const t = setup();
    t.setScheduler(INITIAL_AD_SCHEDULER_STATE);
    t.ads.noteLevelWon();
    t.ads.noteLevelWon();
    expect(t.scheduler().levelsSinceInterstitial).toBe(2);
  });
});

describe('mode', () => {
  const env = {
    dev: false,
    useTestIds: false,
    appId: 'ca-app-pub-1111111111111111~2222222222',
    rewardedId: 'ca-app-pub-1111111111111111/3333333333',
    interstitialId: 'ca-app-pub-1111111111111111/4444444444',
  };

  test('debug → mock; preview flag → test ids; production → real units', () => {
    expect(resolveAdsMode({ ...env, dev: true, useTestIds: true })).toEqual({ kind: 'mock' });
    expect(resolveAdsMode({ ...env, useTestIds: true })).toEqual({ kind: 'test' });
    expect(resolveAdsMode(env)).toEqual({
      kind: 'live',
      rewardedId: env.rewardedId,
      interstitialId: env.interstitialId,
    });
  });

  test('a release without real ids has ads disabled', () => {
    expect(resolveAdsMode({ ...env, rewardedId: ' ' })).toEqual({
      kind: 'disabled',
      reason: 'missingIds',
    });
    expect(resolveAdsMode({ ...env, appId: 'ca-app-pub-3940256099942544~3347511713' })).toEqual({
      kind: 'disabled',
      reason: 'sampleIds',
    });
  });
});
