import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import SettingsScreen from '../../app/settings';
import ShopScreen from '../../app/shop';
import { initI18n } from '../../src/i18n';
import type { IapStatus, PurchaseResult, StoreProduct } from '../../src/services/iap';
import { useAccountStore } from '../../src/state/accountStore';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

const mockIap = {
  status: 'mock' as IapStatus,
  products: { status: 'ready', products: [] as StoreProduct[] } as {
    status: 'loading' | 'ready' | 'error';
    products: StoreProduct[];
  },
  purchase: jest.fn<Promise<PurchaseResult>, [string]>(),
  restore: jest.fn<Promise<{ ok: boolean }>, []>(),
};
const mockAds = {
  ready: true,
  showRewarded: jest.fn(),
  ensureAdsStarted: jest.fn(),
  privacyRequired: false,
  showAdPrivacyOptions: jest.fn(),
};

jest.mock('../../src/services/iap', () => ({
  useIapStatus: () => mockIap.status,
  useProducts: () => mockIap.products,
  purchase: (id: string) => mockIap.purchase(id),
  restorePurchases: () => mockIap.restore(),
  manageSubscriptionsUrl: () => 'https://play.google.com/store/account/subscriptions',
}));
jest.mock('../../src/services/ads', () => ({
  useRewardedReady: () => mockAds.ready,
  showRewarded: (placement: string) => mockAds.showRewarded(placement),
  ensureAdsStarted: (level: number) => mockAds.ensureAdsStarted(level),
  useAdPrivacyRequired: () => mockAds.privacyRequired,
  showAdPrivacyOptions: () => mockAds.showAdPrivacyOptions(),
}));
jest.mock('../../src/services/leaderboard', () => ({
  useDailyLeaderboard: () => ({ status: 'disabled', board: null, refresh: () => undefined }),
}));
jest.mock('../../src/services/account', () => ({
  signIn: jest.fn(),
  signOut: jest.fn(),
  deleteAccount: jest.fn(),
}));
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
    useReducedMotion: () => false,
  };
});
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}));

const PRODUCTS: StoreProduct[] = [
  { id: 'coins_500', title: '500', priceString: '$0.99', period: null },
  { id: 'coins_1500', title: '1500', priceString: '$2.49', period: null },
  { id: 'coins_4000', title: '4000', priceString: '$4.99', period: null },
  { id: 'remove_ads', title: 'Remove Ads', priceString: '$2.99', period: null },
  { id: 'starter_pack', title: 'Starter', priceString: '$1.99', period: null },
  { id: 'vip_weekly', title: 'VIP weekly', priceString: '$1.49', period: 'P1W' },
  { id: 'vip_monthly', title: 'VIP monthly', priceString: '$3.99', period: 'P1M' },
];

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useFakeTimers();
  mockIap.status = 'mock';
  mockIap.products = { status: 'ready', products: PRODUCTS };
  mockIap.purchase.mockReset();
  mockIap.restore.mockReset();
  mockAds.ready = true;
  mockAds.showRewarded.mockReset();
  mockAds.ensureAdsStarted.mockReset();
  mockAds.privacyRequired = false;
  mockAds.showAdPrivacyOptions.mockReset();
  await act(() => {
    useProgressStore.setState({ ...createDefaultProgress(Date.now()), level: 12, coins: 200 });
    useAccountStore.setState({ status: 'guest', user: null });
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Shop screen', () => {
  test('store prices, the TEST PURCHASE badge in mock mode and the VIP details', async () => {
    await render(<ShopScreen />);
    expect(screen.getByText('TEST PURCHASE')).toBeTruthy();
    expect(screen.getByLabelText('Buy 500 coins for $0.99')).toBeTruthy();
    expect(screen.getByLabelText('Buy 4,000 coins for $4.99')).toBeTruthy();
    expect(screen.getByLabelText('Buy Remove Ads for $2.99')).toBeTruthy();
    expect(screen.getByLabelText('Buy Starter Pack for $1.99')).toBeTruthy();
    expect(screen.getByText('$1.49 / week')).toBeTruthy();
    expect(screen.getByText('$3.99 / month')).toBeTruthy();
    expect(screen.getByText(/renew automatically/)).toBeTruthy();
    expect(screen.getByText('Terms of Service')).toBeTruthy();
    expect(screen.getByText('Privacy Policy')).toBeTruthy();
    expect(screen.getByText(/can't be restored/)).toBeTruthy();
    expect(mockAds.ensureAdsStarted).toHaveBeenCalledWith(12);
  });

  test('a purchase ends in its localized toast', async () => {
    mockIap.purchase.mockResolvedValue({ ok: false, reason: 'pending' });
    await render(<ShopScreen />);
    await fireEvent.press(screen.getByLabelText('Buy 500 coins for $0.99'));
    expect(mockIap.purchase).toHaveBeenCalledWith('coins_500');
    expect(screen.getByText(/Payment pending/)).toBeTruthy();
  });

  test('disabled purchases: notice and Unavailable buttons, bundles still work', async () => {
    mockIap.status = 'disabled';
    await render(<ShopScreen />);
    expect(screen.queryByText('TEST PURCHASE')).toBeNull();
    expect(screen.getByText(/Purchases aren't available right now/)).toBeTruthy();
    const pack = screen.getByLabelText('Buy 500 coins for Unavailable');
    expect(pack.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(pack);
    expect(mockIap.purchase).not.toHaveBeenCalled();
  });

  test('a load error shows its note', async () => {
    mockIap.status = 'ready';
    mockIap.products = { status: 'error', products: [] };
    await render(<ShopScreen />);
    expect(screen.getByText(/Couldn't load prices/)).toBeTruthy();
  });

  test('a bundle needs a confirmation, then spends and grants at once', async () => {
    await render(<ShopScreen />);
    const hints = useProgressStore.getState().hints;
    await fireEvent.press(screen.getByLabelText('Buy 3 hints for 60 coins'));
    expect(screen.getByText('Buy 3 hints?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Pay 60 coins'));
    expect(useProgressStore.getState().coins).toBe(140);
    expect(useProgressStore.getState().hints).toBe(hints + 3);
    expect(screen.getByText('Added: 3 hints.')).toBeTruthy();
  });

  test('"Not enough coins" inside the Shop has Close only', async () => {
    await act(() => useProgressStore.setState({ coins: 50 }));
    await render(<ShopScreen />);
    await fireEvent.press(screen.getByLabelText('Buy 3 Extra Punches for 100 coins'));
    expect(screen.getByText('Not enough coins')).toBeTruthy();
    expect(screen.getByText('You need 100 coins for 3 Extra Punches. You have 50.')).toBeTruthy();
    expect(screen.getByText('Close')).toBeTruthy();
    expect(useProgressStore.getState().coins).toBe(50);
  });

  test('Free coins: a watched ad grants the reward; a failed one explains why', async () => {
    mockAds.showRewarded.mockResolvedValueOnce({ ok: true });
    await render(<ShopScreen />);
    await fireEvent.press(screen.getByLabelText('Watch an ad for 50 free coins'));
    expect(mockAds.showRewarded).toHaveBeenCalledWith('FREE_COINS');
    expect(useProgressStore.getState().coins).toBe(250);
    expect(screen.getByText('+50 coins!')).toBeTruthy();
    // The cooldown now runs.
    expect(screen.getByLabelText(/next ad in 5:00/)).toBeTruthy();
  });

  test('Free coins: a dismissed ad pays nothing', async () => {
    mockAds.showRewarded.mockResolvedValueOnce({ ok: false, reason: 'dismissed' });
    await render(<ShopScreen />);
    await fireEvent.press(screen.getByLabelText('Watch an ad for 50 free coins'));
    expect(useProgressStore.getState().coins).toBe(200);
    expect(screen.getByText('Watch the whole ad to get the coins.')).toBeTruthy();
  });

  test('restore and manage subscription', async () => {
    mockIap.restore.mockResolvedValue({ ok: true });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<ShopScreen />);
    await fireEvent.press(screen.getByTestId('shop-restore'));
    expect(screen.getByText("Purchases restored. Coins can't be restored.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('shop-manage'));
    expect(openURL).toHaveBeenCalledWith('https://play.google.com/store/account/subscriptions');
  });

  test('owned items: VIP shows Manage, Remove Ads reads Owned, a bought Starter Pack hides', async () => {
    await act(() =>
      useProgressStore.setState({
        entitlements: { noAds: true, vip: true },
        starterPackPurchased: true,
      }),
    );
    await render(<ShopScreen />);
    expect(screen.getByTestId('vip-active')).toBeTruthy();
    expect(screen.getByTestId('vip-manage')).toBeTruthy();
    expect(screen.getByLabelText('Remove Ads, Owned')).toBeTruthy();
    expect(screen.queryByTestId('starter-pack-card')).toBeNull();
  });

  test('after a guest consumable purchase the sign-in prompt shows; Later clears it', async () => {
    await act(() => useProgressStore.setState({ signInNudge: true }));
    await render(<ShopScreen />);
    expect(screen.getByText('Keep your coins safe')).toBeTruthy();
    await fireEvent.press(screen.getByText('Later'));
    expect(useProgressStore.getState().signInNudge).toBe(false);
    expect(screen.queryByText('Keep your coins safe')).toBeNull();
  });

  test('no sign-in prompt when signing in is unavailable', async () => {
    await act(() => {
      useProgressStore.setState({ signInNudge: true });
      useAccountStore.setState({ status: 'disabled' });
    });
    await render(<ShopScreen />);
    expect(screen.queryByText('Keep your coins safe')).toBeNull();
  });
});

describe('Settings purchases section', () => {
  test('Restore purchases and Manage subscription; Ad privacy options only when required', async () => {
    mockIap.restore.mockResolvedValue({ ok: false });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const view = await render(<SettingsScreen />);
    expect(mockAds.ensureAdsStarted).toHaveBeenCalledWith(12);
    expect(screen.queryByTestId('settings-ad-privacy')).toBeNull();
    await fireEvent.press(screen.getByTestId('settings-restore'));
    expect(mockIap.restore).toHaveBeenCalled();
    expect(screen.getByText("Couldn't restore purchases. Try again later.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-manage-subscription'));
    expect(openURL).toHaveBeenCalledWith('https://play.google.com/store/account/subscriptions');

    mockAds.privacyRequired = true;
    mockAds.showAdPrivacyOptions.mockResolvedValue(undefined);
    await view.rerender(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-ad-privacy'));
    expect(mockAds.showAdPrivacyOptions).toHaveBeenCalled();
  });
});
