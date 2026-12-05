import {
  createMockBackend,
  EMPTY_LEDGER,
  mockAlreadyOwned,
  mockBuy,
  mockCustomer,
  MOCK_PRODUCTS,
  parseLedger,
  resetMockPurchases,
} from '../../src/services/iap.mock';
import { PRODUCT_IDS } from '../../shared/products';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = Date.UTC(2026, 11, 5, 12);
const DAY = 86_400_000;

describe('TEST PURCHASE mock: ledger rules', () => {
  test('every product has a mock price; VIP has its period', () => {
    for (const id of PRODUCT_IDS) expect(MOCK_PRODUCTS[id].priceString).toMatch(/^\$/);
    expect(MOCK_PRODUCTS.vip_weekly.period).toBe('P1W');
    expect(MOCK_PRODUCTS.vip_monthly.period).toBe('P1M');
  });

  test('consumables repeat; one-time products and active subscriptions are owned', () => {
    let ledger = mockBuy(EMPTY_LEDGER, 'coins_500', NOW, 'T1').ledger;
    expect(mockAlreadyOwned(ledger, 'coins_500', NOW)).toBe(false);
    ledger = mockBuy(ledger, 'remove_ads', NOW, 'T2').ledger;
    expect(mockAlreadyOwned(ledger, 'remove_ads', NOW)).toBe(true);
    const sub = mockBuy(ledger, 'vip_weekly', NOW, 'T3');
    expect(sub.transaction).toBeNull();
    expect(mockAlreadyOwned(sub.ledger, 'vip_monthly', NOW + 6 * DAY)).toBe(true);
    expect(mockAlreadyOwned(sub.ledger, 'vip_monthly', NOW + 7 * DAY)).toBe(false);
  });

  test('customer info: Remove Ads and VIP until the period ends', () => {
    const ledger = mockBuy(
      mockBuy(EMPTY_LEDGER, 'remove_ads', NOW, 'T').ledger,
      'vip_monthly',
      NOW,
      'V',
    ).ledger;
    expect(mockCustomer(ledger, NOW).entitlements).toEqual({ noAds: true, vip: true });
    expect(mockCustomer(ledger, NOW + 30 * DAY).entitlements).toEqual({ noAds: true, vip: false });
    expect(mockCustomer(ledger, NOW).transactions.map((t) => t.id)).toEqual(['T']);
  });

  test('a stored ledger is read defensively', () => {
    expect(parseLedger(null)).toEqual(EMPTY_LEDGER);
    expect(parseLedger('not json')).toEqual(EMPTY_LEDGER);
    expect(
      parseLedger(
        JSON.stringify({
          transactions: [{ id: 'A', productId: 'coins_500', purchaseDate: 1 }, { id: 2 }],
          subscriptions: { vip_weekly: 9, nope: 3, vip_monthly: 'x' },
        }),
      ),
    ).toEqual({
      transactions: [{ id: 'A', productId: 'coins_500', purchaseDate: 1 }],
      subscriptions: { vip_weekly: 9 },
    });
  });
});

describe('TEST PURCHASE mock: backend', () => {
  beforeEach(() => resetMockPurchases());

  test('buy, cancel and fail; listeners get customer info; purchases persist', async () => {
    const answers: ('buy' | 'cancel' | 'fail')[] = ['cancel', 'fail', 'buy'];
    const ask = jest.fn(async () => answers.shift() ?? 'buy');
    const backend = createMockBackend({ ask, now: () => NOW });
    const listener = jest.fn();
    const off = backend.onCustomerUpdate(listener);
    expect(await backend.purchase('remove_ads')).toEqual({ ok: false, reason: 'cancelled' });
    expect(await backend.purchase('remove_ads')).toEqual({ ok: false, reason: 'network' });
    const bought = await backend.purchase('remove_ads');
    expect(bought).toMatchObject({ ok: true, customer: { entitlements: { noAds: true } } });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith(MOCK_PRODUCTS.remove_ads);
    off();

    // A new backend (an app reload) still owns it and refuses a second purchase.
    const reloaded = createMockBackend({ ask, now: () => NOW });
    expect((await reloaded.restore()).entitlements.noAds).toBe(true);
    expect(await reloaded.purchase('remove_ads')).toEqual({ ok: false, reason: 'alreadyOwned' });
    expect((await reloaded.getProducts()).map((p) => p.id)).toEqual(PRODUCT_IDS);
  });

  test('every consumable purchase has its own transaction id', async () => {
    const backend = createMockBackend({ ask: async () => 'buy', now: () => NOW });
    const a = await backend.purchase('coins_500');
    const b = await backend.purchase('coins_500');
    if (!a.ok || !b.ok) throw new Error('expected purchases');
    expect(a.transaction?.id).not.toBe(b.transaction?.id);
  });
});
