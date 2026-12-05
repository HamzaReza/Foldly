import { Alert } from 'react-native';

import {
  createRevenueCatBackend,
  entitlementsOf,
  getIapBackend,
  initIap,
  manageSubscriptionsUrlFor,
  orderProducts,
  purchase,
  purchaseFailureReason,
  resetIapForTests,
  resolveIapMode,
  restorePurchases,
  shouldResync,
  toCustomerSnapshot,
  toStoreProduct,
} from '../../src/services/iap';
import { resetMockPurchases } from '../../src/services/iap.mock';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../src/services/firebase', () => ({ getFirebase: () => null }));

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

const entitlement = (isActive: boolean) => ({ isActive });

const info = (opts: { active?: string[]; transactions?: [string, string, string][] } = {}) => ({
  entitlements: {
    all: {},
    active: Object.fromEntries((opts.active ?? []).map((id) => [id, entitlement(true)])),
  },
  nonSubscriptionTransactions: (opts.transactions ?? []).map(([id, productId, date]) => ({
    transactionIdentifier: id,
    productIdentifier: productId,
    purchaseDate: date,
  })),
});

describe('iap: pure helpers', () => {
  test('resolveIapMode: RevenueCat only with a key and the native module', () => {
    const base = { dev: false, apiKey: 'goog_x', nativeModule: true, expoGo: false };
    expect(resolveIapMode(base)).toBe('revenuecat');
    expect(resolveIapMode({ ...base, apiKey: ' ' })).toBe('disabled');
    expect(resolveIapMode({ ...base, apiKey: undefined, dev: true })).toBe('mock');
    expect(resolveIapMode({ ...base, nativeModule: false, dev: true })).toBe('mock');
    expect(resolveIapMode({ ...base, expoGo: true, dev: true })).toBe('mock');
    expect(resolveIapMode({ ...base, nativeModule: false })).toBe('disabled');
  });

  test('entitlements come from active entitlements only', () => {
    expect(entitlementsOf(info({ active: ['no_ads'] }) as never)).toEqual({
      noAds: true,
      vip: false,
    });
    expect(entitlementsOf(info({ active: ['vip', 'no_ads'] }) as never)).toEqual({
      noAds: true,
      vip: true,
    });
  });

  test('customer snapshot: transactions sorted oldest first, empty ids dropped', () => {
    const snap = toCustomerSnapshot(
      info({
        transactions: [
          ['GPA.2', 'coins_500', '2026-12-05T10:00:00Z'],
          ['', 'coins_500', '2026-12-05T09:00:00Z'],
          ['GPA.1', 'starter_pack:buy', '2026-12-04T10:00:00Z'],
        ],
      }) as never,
    );
    expect(snap.transactions.map((t) => t.id)).toEqual(['GPA.1', 'GPA.2']);
    expect(snap.transactions[0]?.purchaseDate).toBe(Date.parse('2026-12-04T10:00:00Z'));
  });

  test('store products: known ids only, base id, period; table order', () => {
    expect(
      toStoreProduct({
        identifier: 'vip_weekly:weekly',
        title: 'VIP',
        priceString: '$1.99',
        subscriptionPeriod: 'P1W',
      }),
    ).toEqual({ id: 'vip_weekly', title: 'VIP', priceString: '$1.99', period: 'P1W' });
    expect(
      toStoreProduct({ identifier: 'x', title: '', priceString: '', subscriptionPeriod: null }),
    ).toBeNull();
    const p = (id: 'coins_500' | 'remove_ads') => ({
      id,
      title: id,
      priceString: '$1',
      period: null,
    });
    expect(
      orderProducts([p('remove_ads'), p('coins_500'), p('coins_500')]).map((x) => x.id),
    ).toEqual(['coins_500', 'remove_ads']);
  });

  test('purchase failure reasons', () => {
    expect(purchaseFailureReason({ code: '1' })).toBe('cancelled');
    expect(purchaseFailureReason({ userCancelled: true, code: '2' })).toBe('cancelled');
    expect(purchaseFailureReason({ code: '20' })).toBe('pending');
    expect(purchaseFailureReason({ code: '6' })).toBe('alreadyOwned');
    expect(purchaseFailureReason({ code: '10' })).toBe('network');
    expect(purchaseFailureReason({ code: '35' })).toBe('network');
    expect(purchaseFailureReason({ code: '2' })).toBe('unknown');
    expect(purchaseFailureReason(null)).toBe('unknown');
  });

  test('foreground re-sync at most once a minute', () => {
    expect(shouldResync(0, 60_000)).toBe(true);
    expect(shouldResync(10_000, 69_999)).toBe(false);
    expect(shouldResync(10_000, 70_000)).toBe(true);
    expect(shouldResync(10_000, 5_000)).toBe(true);
  });

  test('manage subscriptions URL', () => {
    expect(manageSubscriptionsUrlFor('com.foldly.paper.app')).toBe(
      'https://play.google.com/store/account/subscriptions?package=com.foldly.paper.app',
    );
    expect(manageSubscriptionsUrlFor(null)).toBe(
      'https://play.google.com/store/account/subscriptions',
    );
  });
});

describe('iap: RevenueCat adapter (mocked SDK)', () => {
  const product = (identifier: string, subscriptionPeriod: string | null = null) => ({
    identifier,
    title: identifier,
    priceString: '$0.99',
    subscriptionPeriod,
  });

  const makeSdk = () => {
    const Purchases = {
      configure: jest.fn(),
      getOfferings: jest.fn(async () => ({
        all: {
          default: {
            availablePackages: [
              { identifier: 'p1', product: product('coins_500:buy') },
              { identifier: 'p2', product: product('vip_weekly:weekly', 'P1W') },
              { identifier: 'p3', product: product('unknown_thing') },
            ],
          },
        },
        current: null,
      })),
      getProducts: jest.fn(async (ids: string[]) => ids.map((id) => product(id))),
      purchasePackage: jest.fn(async () => ({
        productIdentifier: 'coins_500:buy',
        customerInfo: info({ transactions: [['GPA.7', 'coins_500', '2026-12-05T10:00:00Z']] }),
        transaction: {
          transactionIdentifier: 'GPA.7',
          productIdentifier: 'coins_500',
          purchaseDate: '2026-12-05T10:00:00Z',
        },
      })),
      purchaseStoreProduct: jest.fn(async () => {
        throw Object.assign(new Error('cancelled'), { code: '1', userCancelled: true });
      }),
      restorePurchases: jest.fn(async () => info({ active: ['no_ads'] })),
      getCustomerInfo: jest.fn(async () => info({ active: ['vip'] })),
      addCustomerInfoUpdateListener: jest.fn(),
      removeCustomerInfoUpdateListener: jest.fn(),
      logIn: jest.fn(async () => ({ customerInfo: info(), created: false })),
      logOut: jest.fn(async () => info()),
      isAnonymous: jest.fn(async () => true),
    };
    const sdk = {
      default: Purchases,
      PRODUCT_CATEGORY: { NON_SUBSCRIPTION: 'NON_SUBSCRIPTION', SUBSCRIPTION: 'SUBSCRIPTION' },
    } as unknown as Parameters<typeof createRevenueCatBackend>[0];
    return { Purchases, sdk };
  };

  test('configures, lists the offering then the missing products by category', async () => {
    const { Purchases, sdk } = makeSdk();
    const backend = createRevenueCatBackend(sdk, 'goog_key');
    expect(Purchases.configure).toHaveBeenCalledWith({ apiKey: 'goog_key' });
    const products = await backend.getProducts();
    expect(products.map((p) => p.id)).toEqual([
      'coins_500',
      'coins_1500',
      'coins_4000',
      'remove_ads',
      'starter_pack',
      'vip_weekly',
      'vip_monthly',
    ]);
    expect(Purchases.getProducts).toHaveBeenCalledWith(
      ['coins_1500', 'coins_4000', 'remove_ads', 'starter_pack'],
      'NON_SUBSCRIPTION',
    );
    expect(Purchases.getProducts).toHaveBeenCalledWith(['vip_monthly'], 'SUBSCRIPTION');
  });

  test('a package purchase returns its transaction and customer info', async () => {
    const { sdk } = makeSdk();
    const backend = createRevenueCatBackend(sdk, 'k');
    const result = await backend.purchase('coins_500');
    expect(result).toEqual({
      ok: true,
      transaction: {
        id: 'GPA.7',
        productId: 'coins_500',
        purchaseDate: Date.parse('2026-12-05T10:00:00Z'),
      },
      customer: expect.objectContaining({ entitlements: { noAds: false, vip: false } }),
    });
  });

  test('a store-product purchase failure maps to its reason', async () => {
    const { sdk } = makeSdk();
    expect(await createRevenueCatBackend(sdk, 'k').purchase('coins_1500')).toEqual({
      ok: false,
      reason: 'cancelled',
    });
  });

  test('restore, customer info, listener and identity', async () => {
    const { Purchases, sdk } = makeSdk();
    const backend = createRevenueCatBackend(sdk, 'k');
    expect((await backend.restore()).entitlements.noAds).toBe(true);
    expect((await backend.getCustomer()).entitlements.vip).toBe(true);
    const listener = jest.fn();
    const off = backend.onCustomerUpdate(listener);
    const wrapped = Purchases.addCustomerInfoUpdateListener.mock.calls[0]![0] as (
      i: unknown,
    ) => void;
    wrapped(info({ active: ['vip'] }));
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ entitlements: { noAds: false, vip: true } }),
    );
    off();
    expect(Purchases.removeCustomerInfoUpdateListener).toHaveBeenCalledWith(wrapped);
    await backend.logIn('uid1');
    expect(Purchases.logIn).toHaveBeenCalledWith('uid1');
    // Already anonymous: no logOut call (RevenueCat would reject it).
    expect(await backend.logOut()).toBeNull();
    expect(Purchases.logOut).not.toHaveBeenCalled();
  });
});

describe('iap: runtime with the TEST PURCHASE mock (dev, no key)', () => {
  let answer: 'Buy' | 'Cancel' | 'Fail' = 'Buy';

  beforeEach(async () => {
    resetIapForTests();
    useProgressStore.setState({ ...createDefaultProgress(Date.now()), coins: 0 });
    answer = 'Buy';
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === answer)?.onPress?.();
    });
    await resetMockPurchases();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetIapForTests();
  });

  test('purchase before init is disabled', async () => {
    expect(await purchase('coins_500')).toEqual({ ok: false, reason: 'disabled' });
  });

  test('a guest coin pack is fulfilled once on the device and nudges sign-in', async () => {
    initIap();
    await flush();
    expect(getIapBackend()?.kind).toBe('mock');
    expect(await purchase('coins_500')).toEqual({ ok: true });
    const state = useProgressStore.getState();
    expect(state.coins).toBe(500);
    expect(state.signInNudge).toBe(true);
    expect(state.processedTransactions).toHaveLength(1);
    // Customer info re-sent later never grants again.
    await restorePurchases();
    expect(useProgressStore.getState().coins).toBe(500);
  });

  test('cancel and fail change nothing', async () => {
    initIap();
    await flush();
    answer = 'Cancel';
    expect(await purchase('coins_500')).toEqual({ ok: false, reason: 'cancelled' });
    answer = 'Fail';
    expect(await purchase('coins_500')).toEqual({ ok: false, reason: 'network' });
    expect(useProgressStore.getState().coins).toBe(0);
  });

  test('Remove Ads sets the entitlement, a second buy is already owned', async () => {
    initIap();
    await flush();
    expect(await purchase('remove_ads')).toEqual({ ok: true });
    expect(useProgressStore.getState().entitlements.noAds).toBe(true);
    expect(useProgressStore.getState().signInNudge).toBe(false);
    expect(await purchase('remove_ads')).toEqual({ ok: false, reason: 'alreadyOwned' });
  });

  test('the Starter Pack grants its contents and the Aurora skin', async () => {
    initIap();
    await flush();
    expect(await purchase('starter_pack')).toEqual({ ok: true });
    const s = useProgressStore.getState();
    expect(s).toMatchObject({ coins: 1500, starterPackPurchased: true });
    expect(s.ownedSkins).toContain('aurora');
  });

  test('VIP from customer info', async () => {
    initIap();
    await flush();
    expect(await purchase('vip_monthly')).toEqual({ ok: true });
    expect(useProgressStore.getState().entitlements.vip).toBe(true);
    expect(await purchase('vip_weekly')).toEqual({ ok: false, reason: 'alreadyOwned' });
  });
});
