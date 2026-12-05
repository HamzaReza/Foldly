import { NativeModules } from 'react-native';

import {
  fulfilmentPath,
  guestCatchUp,
  parseGrantDoc,
  productGrant,
  purchaseAliases,
  purchaseTransaction,
  startFulfilment,
  startOfDateKey,
} from '../../src/services/fulfilment';
import {
  initIap,
  purchase,
  resetIapForTests,
  setPurchasesSdkLoaderForTests,
  type PurchasesModule,
} from '../../src/services/iap';
import { useAccountStore } from '../../src/state/accountStore';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('../../src/services/firebase', () => ({
  getFirebase: () => ({ db: 'DB', auth: { authStateReady: async () => undefined } }),
}));

type SnapshotDoc = { id: string; data: () => Record<string, unknown> };
const mockFs = {
  listeners: new Map<string, (snap: { docs: SnapshotDoc[] }) => void>(),
  unsubscribed: [] as string[],
  updates: [] as [string, Record<string, unknown>][],
};

jest.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  where: () => 'applied==false',
  query: (path: string) => path,
  onSnapshot: (path: string, next: (snap: { docs: SnapshotDoc[] }) => void) => {
    mockFs.listeners.set(path, next);
    return () => {
      mockFs.unsubscribed.push(path);
      mockFs.listeners.delete(path);
    };
  },
  updateDoc: async (path: string, data: Record<string, unknown>) => {
    mockFs.updates.push([path, data]);
  },
}));

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

const NOW = new Date(2026, 11, 5, 12).getTime();
const t = (id: string, productId: string, purchaseDate: number) => ({
  id,
  productId,
  purchaseDate,
});

const signIn = (uid: string) =>
  useAccountStore.setState({
    status: 'signedIn',
    user: { uid, displayName: null, email: null, photoURL: null },
  });
const signOut = () => useAccountStore.setState({ status: 'guest', user: null });

beforeEach(() => {
  useProgressStore.setState({ ...createDefaultProgress(NOW), coins: 0, hints: 0, extraPunches: 0 });
  signOut();
  mockFs.listeners.clear();
  mockFs.unsubscribed = [];
  mockFs.updates = [];
});

describe('fulfilment: pure rules', () => {
  test('the server fulfils only a signed-in RevenueCat user that is the account', () => {
    const base = {
      useServer: true,
      backend: 'revenuecat' as const,
      accountUid: 'u1',
      appUserId: 'u1',
    };
    expect(fulfilmentPath(base)).toBe('server');
    expect(fulfilmentPath({ ...base, useServer: false })).toBe('device');
    expect(fulfilmentPath({ ...base, backend: 'mock' })).toBe('device');
    expect(fulfilmentPath({ ...base, accountUid: null })).toBe('device');
    expect(fulfilmentPath({ ...base, appUserId: null })).toBe('device');
    expect(fulfilmentPath({ ...base, appUserId: undefined })).toBe('device');
  });

  test('product grants: balances or skins; subscriptions and Remove Ads have none', () => {
    expect(productGrant('coins_4000', 'GPA.1')).toEqual({
      id: 'GPA.1',
      aliases: [],
      productId: 'coins_4000',
      coins: 4000,
      hints: 0,
      extraPunches: 0,
    });
    expect(productGrant('starter_pack', 'GPA.2')).toMatchObject({
      coins: 1500,
      hints: 10,
      extraPunches: 5,
    });
    expect(productGrant('remove_ads', 'GPA.3')).toBeNull();
    expect(productGrant('vip_monthly', 'GPA.4')).toBeNull();
  });

  test('aliases: the same product closest in time, unprocessed, within 5 minutes', () => {
    const bought = t('GPA.9', 'coins_500', NOW);
    const listed = [
      t('RC.a', 'coins_500', NOW - 10 * 60_000),
      t('RC.b', 'coins_500', NOW + 2_000),
      t('RC.c', 'coins_500', NOW + 1_000),
      t('RC.d', 'coins_1500:buy', NOW),
    ];
    expect(purchaseAliases(bought, 'coins_500', listed, [])).toEqual(['RC.c']);
    expect(purchaseAliases(bought, 'coins_500', listed, ['RC.c'])).toEqual(['RC.b']);
    expect(purchaseAliases(bought, 'coins_500', [bought], [])).toEqual([]);
  });

  test('a result without a transaction uses the newest unprocessed listed one', () => {
    const listed = [t('A', 'coins_500', 1), t('B', 'coins_500', 2), t('C', 'coins_1500', 3)];
    expect(purchaseTransaction('coins_500', null, listed, [])?.id).toBe('B');
    expect(purchaseTransaction('coins_500', null, listed, ['B'])?.id).toBe('A');
    expect(purchaseTransaction('coins_500', null, listed, ['A', 'B'])).toBeNull();
  });

  test('guest catch-up: only unprocessed grant products since the install', () => {
    const since = startOfDateKey('2026-12-01');
    expect(since).toBe(new Date(2026, 11, 1).getTime());
    const grants = guestCatchUp(
      {
        entitlements: { noAds: true, vip: false },
        transactions: [
          t('OLD', 'coins_500', since - 1),
          t('DONE', 'coins_500', since + 1),
          t('NEW', 'coins_1500:buy', since + 2),
          t('ADS', 'remove_ads', since + 3),
          t('??', 'mystery', since + 4),
        ],
      },
      ['DONE'],
      since,
    );
    expect(grants.map((g) => [g.id, g.coins])).toEqual([['NEW', 1500]]);
  });

  test('grant documents', () => {
    expect(
      parseGrantDoc('refund_GPA.1', {
        productId: 'coins_500',
        coins: -500,
        hints: 0,
        extraPunches: 0,
        removeAds: false,
        applied: false,
      }),
    ).toEqual({
      id: 'refund_GPA.1',
      productId: 'coins_500',
      coins: -500,
      hints: 0,
      extraPunches: 0,
    });
    expect(
      parseGrantDoc('x', { productId: 'nope', coins: 1, hints: 0, extraPunches: 0 }),
    ).toMatchObject({
      productId: null,
    });
    expect(parseGrantDoc('x', { coins: 1.5, hints: 0, extraPunches: 0 })).toBeNull();
    expect(parseGrantDoc('x', { coins: 1e9, hints: 0, extraPunches: 0 })).toBeNull();
    expect(parseGrantDoc('', { coins: 1, hints: 0, extraPunches: 0 })).toBeNull();
    expect(parseGrantDoc('x', null)).toBeNull();
  });
});

describe('fulfilment: users/{uid}/grants listener', () => {
  const grantDoc = (id: string, data: Record<string, unknown>): SnapshotDoc => ({
    id,
    data: () => ({ hints: 0, extraPunches: 0, removeAds: false, applied: false, ...data }),
  });

  test('applies each unseen grant once, marks it applied, follows the account', async () => {
    const stop = startFulfilment();
    expect(mockFs.listeners.size).toBe(0);
    signIn('u1');
    const emit = mockFs.listeners.get('users/u1/grants');
    expect(emit).toBeDefined();

    const purchaseDoc = grantDoc('GPA.1', { productId: 'starter_pack', coins: 1500, hints: 10 });
    emit!({ docs: [purchaseDoc] });
    await flush();
    expect(useProgressStore.getState()).toMatchObject({ coins: 1500, hints: 10 });
    expect(useProgressStore.getState().ownedSkins).toContain('aurora');
    expect(useProgressStore.getState().signInNudge).toBe(false);
    expect(mockFs.updates).toEqual([['users/u1/grants/GPA.1', { applied: true }]]);

    // The same grant again (its mark not seen yet): never granted twice.
    emit!({ docs: [purchaseDoc] });
    await flush();
    expect(useProgressStore.getState().coins).toBe(1500);

    // A refund larger than the balance stops at 0; a malformed grant is skipped.
    useProgressStore.setState({ coins: 300 });
    emit!({
      docs: [
        grantDoc('refund_GPA.1', { productId: 'starter_pack', coins: -1500, hints: -10 }),
        grantDoc('bad', { coins: 'lots' }),
      ],
    });
    await flush();
    expect(useProgressStore.getState()).toMatchObject({ coins: 0, hints: 0 });
    expect(mockFs.updates.map(([path]) => path)).not.toContain('users/u1/grants/bad');

    signOut();
    expect(mockFs.unsubscribed).toEqual(['users/u1/grants']);
    stop();
  });
});

describe('iap runtime over RevenueCat (mocked SDK)', () => {
  const customer = (transactions: [string, string, string][] = [], active: string[] = []) => ({
    entitlements: {
      all: {},
      active: Object.fromEntries(active.map((a) => [a, { isActive: true }])),
    },
    nonSubscriptionTransactions: transactions.map(([id, productIdentifier, purchaseDate]) => ({
      transactionIdentifier: id,
      productIdentifier,
      purchaseDate,
    })),
  });

  const Purchases = {
    configure: jest.fn(),
    getOfferings: jest.fn(async () => ({
      all: {},
      current: {
        availablePackages: [
          'coins_500:buy',
          'coins_1500:buy',
          'coins_4000:buy',
          'remove_ads:buy',
          'starter_pack:buy',
          'vip_weekly',
          'vip_monthly',
        ].map((identifier) => ({
          identifier,
          product: { identifier, title: identifier, priceString: '$1', subscriptionPeriod: null },
        })),
      },
    })),
    getProducts: jest.fn(async () => []),
    purchasePackage: jest.fn(),
    purchaseStoreProduct: jest.fn(),
    restorePurchases: jest.fn(async () => customer()),
    getCustomerInfo: jest.fn(async () => customer()),
    addCustomerInfoUpdateListener: jest.fn(),
    removeCustomerInfoUpdateListener: jest.fn(),
    logIn: jest.fn(async () => ({ customerInfo: customer([], ['vip']), created: false })),
    logOut: jest.fn(async () => customer()),
    isAnonymous: jest.fn(async () => true),
  };

  const iso = new Date(NOW).toISOString();

  beforeEach(() => {
    resetIapForTests();
    jest.clearAllMocks();
    NativeModules.RNPurchases = {};
    process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'goog_test';
    setPurchasesSdkLoaderForTests(
      async () =>
        ({
          default: Purchases,
          PRODUCT_CATEGORY: { NON_SUBSCRIPTION: 'NON_SUBSCRIPTION', SUBSCRIPTION: 'SUBSCRIPTION' },
        }) as unknown as PurchasesModule,
    );
  });

  afterEach(() => {
    resetIapForTests();
    delete NativeModules.RNPurchases;
    delete process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
  });

  test('guest: fulfilled on the device; signed in: logIn(uid), then only the server grants', async () => {
    initIap();
    await flush();
    expect(Purchases.configure).toHaveBeenCalledWith({ apiKey: 'goog_test' });

    Purchases.purchasePackage.mockResolvedValueOnce({
      productIdentifier: 'coins_500:buy',
      customerInfo: customer([['GPA.1', 'coins_500:buy', iso]]),
      transaction: {
        transactionIdentifier: 'GPA.1',
        productIdentifier: 'coins_500:buy',
        purchaseDate: iso,
      },
    });
    expect(await purchase('coins_500')).toEqual({ ok: true });
    expect(useProgressStore.getState()).toMatchObject({ coins: 500, signInNudge: true });

    signIn('u1');
    await flush();
    expect(Purchases.logIn).toHaveBeenCalledWith('u1');
    expect(useProgressStore.getState().entitlements.vip).toBe(true);

    Purchases.purchasePackage.mockResolvedValueOnce({
      productIdentifier: 'coins_1500:buy',
      customerInfo: customer([['GPA.2', 'coins_1500:buy', iso]], ['vip']),
      transaction: {
        transactionIdentifier: 'GPA.2',
        productIdentifier: 'coins_1500:buy',
        purchaseDate: iso,
      },
    });
    expect(await purchase('coins_1500')).toEqual({ ok: true });
    expect(useProgressStore.getState().coins).toBe(500);

    mockFs.listeners.get('users/u1/grants')!({
      docs: [
        {
          id: 'GPA.2',
          data: () => ({
            productId: 'coins_1500',
            coins: 1500,
            hints: 0,
            extraPunches: 0,
            applied: false,
          }),
        },
      ],
    });
    await flush();
    expect(useProgressStore.getState().coins).toBe(2000);

    Purchases.isAnonymous.mockResolvedValueOnce(false);
    signOut();
    await flush();
    expect(Purchases.logOut).toHaveBeenCalled();
  });

  test('a guest purchase that completes later is caught up from customer info once', async () => {
    initIap();
    await flush();
    const listener = Purchases.addCustomerInfoUpdateListener.mock.calls[0]![0] as (
      info: unknown,
    ) => void;
    listener(customer([['GPA.5', 'coins_4000:buy', iso]]));
    listener(customer([['GPA.5', 'coins_4000:buy', iso]]));
    expect(useProgressStore.getState().coins).toBe(4000);
  });

  test('pending and failed purchases grant nothing', async () => {
    initIap();
    await flush();
    Purchases.purchasePackage.mockRejectedValueOnce({ code: '20' });
    expect(await purchase('coins_500')).toEqual({ ok: false, reason: 'pending' });
    Purchases.purchasePackage.mockRejectedValueOnce({ code: '10' });
    expect(await purchase('coins_500')).toEqual({ ok: false, reason: 'network' });
    expect(useProgressStore.getState().coins).toBe(0);
  });
});
