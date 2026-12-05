import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { canOfferSkip } from '../../src/game/adScheduler';
import { initI18n } from '../../src/i18n';
import { showRewarded, type AdResult } from '../../src/services/ads';
import { createMockAdProvider, MOCK_AD_SECONDS, MOCK_LOAD_MS } from '../../src/services/ads.mock';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';
import { AdOverlayHost } from '../../src/ui/ads/AdOverlayHost';
import { SkipLevelDialog } from '../../src/ui/ads/SkipLevelDialog';
import { WinOverlay } from '../../src/ui/game/WinOverlay';
import { GiftDialog } from '../../src/ui/home/GiftDialog';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const animation = { duration: () => animation };
  return {
    __esModule: true,
    default: { View },
    FadeIn: animation,
    FadeOut: animation,
    ZoomIn: animation,
    BounceIn: animation,
    useReducedMotion: () => false,
  };
});
jest.mock('../../src/services/audio', () => ({
  playSound: jest.fn(),
  suspendAudio: jest.fn(() => Promise.resolve()),
  resumeAudio: jest.fn(() => Promise.resolve()),
  STAR_RATES: [1, 1, 1],
}));
// The service's provider, consent and scheduler are covered in adsController.test.ts; here the
// screens only see a rewarded ad that ends with the scripted result.
jest.mock('../../src/services/ads', () => ({
  showRewarded: jest.fn(),
  ensureAdsStarted: jest.fn(),
  useAdsAvailable: () => true,
}));

const mockShow = showRewarded as jest.MockedFunction<typeof showRewarded>;
const adEnds = (result: AdResult) => mockShow.mockResolvedValueOnce(result);

const TODAY = '2026-12-05';

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useFakeTimers();
  mockShow.mockReset();
  await act(() => useProgressStore.setState({ ...createDefaultProgress(Date.now()), coins: 100 }));
});

afterEach(() => jest.useRealTimers());

const renderWin = (onEarned: jest.Mock, onUnavailable: jest.Mock) =>
  render(
    <WinOverlay
      stars={3}
      coins={16}
      actions={4}
      albumRewards={[]}
      reducedMotion
      doubleCoins={{ onEarned, onUnavailable }}
      onNext={jest.fn()}
      onReplay={jest.fn()}
      onHome={jest.fn()}
    />,
  );

describe('Double coins on the win overlay', () => {
  test('grants once, only on the earned reward', async () => {
    const onEarned = jest.fn();
    const onUnavailable = jest.fn();
    await renderWin(onEarned, onUnavailable);
    adEnds({ ok: true });
    await act(async () => fireEvent.press(screen.getByTestId('double-coins')));
    expect(mockShow).toHaveBeenCalledWith('DOUBLE_COINS');
    expect(onEarned).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Doubled! +16 coins')).toBeTruthy();
    // Offered once per win.
    expect(screen.queryByTestId('double-coins')).toBeNull();
  });

  test('a dismissed ad grants nothing and stays quiet', async () => {
    const onEarned = jest.fn();
    const onUnavailable = jest.fn();
    await renderWin(onEarned, onUnavailable);
    adEnds({ ok: false, reason: 'dismissed' });
    await act(async () => fireEvent.press(screen.getByTestId('double-coins')));
    expect(onEarned).not.toHaveBeenCalled();
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(screen.getByTestId('double-coins')).toBeTruthy();
  });

  test('no ad ready → the toast callback', async () => {
    const onEarned = jest.fn();
    const onUnavailable = jest.fn();
    await renderWin(onEarned, onUnavailable);
    adEnds({ ok: false, reason: 'notReady' });
    await act(async () => fireEvent.press(screen.getByTestId('double-coins')));
    expect(onEarned).not.toHaveBeenCalled();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  test('not offered without ads or when the win paid nothing', async () => {
    await render(
      <WinOverlay
        stars={1}
        coins={0}
        actions={9}
        albumRewards={[]}
        reducedMotion
        doubleCoins={{ onEarned: jest.fn(), onUnavailable: jest.fn() }}
        onNext={jest.fn()}
        onReplay={jest.fn()}
        onHome={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('double-coins')).toBeNull();
  });
});

describe('Daily gift x2', () => {
  test('the same gift again on the earned reward, once', async () => {
    await render(
      <GiftDialog today={TODAY} claimable dayIndex={0} reducedMotion onClose={jest.fn()} />,
    );
    await act(async () => fireEvent.press(screen.getByTestId('gift-collect')));
    expect(useProgressStore.getState().coins).toBe(120);
    adEnds({ ok: true });
    await act(async () => fireEvent.press(screen.getByTestId('gift-double')));
    expect(mockShow).toHaveBeenCalledWith('DAILY_GIFT_X2');
    expect(useProgressStore.getState().coins).toBe(140);
    expect(screen.getByText('Gift doubled!')).toBeTruthy();
    expect(screen.queryByTestId('gift-double')).toBeNull();
  });

  test('no ad ready shows the localized toast and grants nothing', async () => {
    await render(
      <GiftDialog today={TODAY} claimable dayIndex={0} reducedMotion onClose={jest.fn()} />,
    );
    await act(async () => fireEvent.press(screen.getByTestId('gift-collect')));
    adEnds({ ok: false, reason: 'notReady' });
    await act(async () => fireEvent.press(screen.getByTestId('gift-double')));
    expect(useProgressStore.getState().coins).toBe(120);
    // The toast sits beside the modal dialog (announced through its live region).
    expect(
      screen.getByText('No ad is ready right now. Try again in a moment.', {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
  });
});

describe('Skip level', () => {
  test('offered only on the frontier level, never in the Daily or on a won board', () => {
    const game = { levelNumber: 7, won: false };
    expect(canOfferSkip(game, false, 7)).toBe(true);
    expect(canOfferSkip(game, true, 7)).toBe(false);
    expect(canOfferSkip(game, false, 9)).toBe(false);
    expect(canOfferSkip({ ...game, won: true }, false, 7)).toBe(false);
  });

  test('skips only on the earned reward', async () => {
    const onSkip = jest.fn();
    const onCancel = jest.fn();
    await render(
      <SkipLevelDialog
        level={7}
        reducedMotion
        onSkip={onSkip}
        onUnavailable={jest.fn()}
        onCancel={onCancel}
      />,
    );
    adEnds({ ok: false, reason: 'dismissed' });
    await act(async () => fireEvent.press(screen.getByTestId('skip-watch')));
    expect(onSkip).not.toHaveBeenCalled();
    adEnds({ ok: true });
    await act(async () => fireEvent.press(screen.getByTestId('skip-watch')));
    expect(mockShow).toHaveBeenLastCalledWith('SKIP_LEVEL');
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});

describe('mock ads (debug builds)', () => {
  const loadedMock = async (format: 'rewarded' | 'interstitial') => {
    const provider = createMockAdProvider();
    const ad = format === 'rewarded' ? provider.createRewarded() : provider.createInterstitial();
    const loading = ad.load();
    await act(async () => jest.advanceTimersByTime(MOCK_LOAD_MS));
    await loading;
    return ad;
  };

  test('"TEST AD (mock)" pays a rewarded ad only after its 3 s countdown', async () => {
    await render(<AdOverlayHost />);
    const ad = await loadedMock('rewarded');
    let early: { earned: boolean } | null = null;
    await act(async () => {
      void ad.show().then((r) => (early = r));
    });
    expect(screen.getByText('TEST AD (mock)')).toBeTruthy();
    expect(screen.getByText('Reward in 3 seconds')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('mock-ad-close')));
    expect(early).toEqual({ earned: false });
    expect(screen.queryByTestId('mock-ad')).toBeNull();

    const again = await loadedMock('rewarded');
    let full: { earned: boolean } | null = null;
    await act(async () => {
      void again.show().then((r) => (full = r));
    });
    for (let i = 0; i < MOCK_AD_SECONDS; i++) {
      await act(async () => jest.advanceTimersByTime(1000));
    }
    expect(screen.getByText('Reward earned')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('mock-ad-close')));
    expect(full).toEqual({ earned: true });
  });

  test('a mock interstitial can close only after its countdown', async () => {
    await render(<AdOverlayHost />);
    const ad = await loadedMock('interstitial');
    let closed: { earned: boolean } | null = null;
    await act(async () => {
      void ad.show().then((r) => (closed = r));
    });
    await act(async () => fireEvent.press(screen.getByTestId('mock-ad-close')));
    expect(screen.getByTestId('mock-ad')).toBeTruthy();
    for (let i = 0; i < MOCK_AD_SECONDS; i++) {
      await act(async () => jest.advanceTimersByTime(1000));
    }
    await act(async () => fireEvent.press(screen.getByTestId('mock-ad-close')));
    expect(closed).toEqual({ earned: false });
  });
});
