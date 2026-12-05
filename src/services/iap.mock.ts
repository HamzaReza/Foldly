/**
 * The "TEST PURCHASE" store (spec §14), used in development when there is no RevenueCat key or
 * native module (Expo Go, or a dev build without it). It behaves like the real one: products with
 * prices, a confirmation sheet instead of Google Play (Buy / Fail / Cancel), one-time products
 * and active subscriptions that report `alreadyOwned`, entitlements in customer info, and
 * restore. What was bought is kept in AsyncStorage so Remove Ads and VIP survive a reload.
 * Nothing is ever charged. Development only, so its sheet text is not localized.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';

import { logger } from '@/utils/logger';
import { PRODUCT_IDS, PRODUCTS, type ProductId } from '@shared/products';

import type {
  BackendPurchase,
  CustomerSnapshot,
  IapBackend,
  StoreProduct,
  StoreTransaction,
} from './iap';

export const MOCK_STORAGE_KEY = 'foldly.iapMock';

const DAY_MS = 86_400_000;

/** Mock prices and periods (the real ones come from Google Play). */
export const MOCK_PRODUCTS: Readonly<Record<ProductId, StoreProduct>> = {
  coins_500: { id: 'coins_500', title: '500 coins', priceString: '$0.99', period: null },
  coins_1500: { id: 'coins_1500', title: '1,500 coins', priceString: '$2.99', period: null },
  coins_4000: { id: 'coins_4000', title: '4,000 coins', priceString: '$6.99', period: null },
  remove_ads: { id: 'remove_ads', title: 'Remove Ads', priceString: '$3.99', period: null },
  starter_pack: { id: 'starter_pack', title: 'Starter Pack', priceString: '$1.99', period: null },
  vip_weekly: { id: 'vip_weekly', title: 'VIP weekly', priceString: '$1.99', period: 'P1W' },
  vip_monthly: { id: 'vip_monthly', title: 'VIP monthly', priceString: '$5.99', period: 'P1M' },
};

/** What the mock store remembers. */
export interface MockLedger {
  /** One-time and consumable purchases, oldest first. */
  transactions: StoreTransaction[];
  /** Subscription product id → end of the paid period (ms). */
  subscriptions: Partial<Record<ProductId, number>>;
}

export const EMPTY_LEDGER: MockLedger = { transactions: [], subscriptions: {} };

/** Customer info of a ledger at `now`. Pure. */
export function mockCustomer(ledger: MockLedger, now: number): CustomerSnapshot {
  const owns = (id: ProductId) => ledger.transactions.some((t) => t.productId === id);
  const vip = PRODUCT_IDS.some(
    (id) => PRODUCTS[id].entitlement === 'vip' && (ledger.subscriptions[id] ?? 0) > now,
  );
  return {
    entitlements: { noAds: owns('remove_ads'), vip },
    transactions: [...ledger.transactions],
  };
}

/** Whether buying `id` now would be refused as already owned. Pure. */
export function mockAlreadyOwned(ledger: MockLedger, id: ProductId, now: number): boolean {
  const product = PRODUCTS[id];
  if (product.kind === 'subscription') {
    return PRODUCT_IDS.some(
      (other) =>
        PRODUCTS[other].kind === 'subscription' && (ledger.subscriptions[other] ?? 0) > now,
    );
  }
  if (product.kind === 'consumable') return false;
  return ledger.transactions.some((t) => t.productId === id);
}

/** The ledger after a successful purchase, and its transaction (null for subscriptions). Pure. */
export function mockBuy(
  ledger: MockLedger,
  id: ProductId,
  now: number,
  transactionId: string,
): { ledger: MockLedger; transaction: StoreTransaction | null } {
  const product = PRODUCTS[id];
  if (product.kind === 'subscription') {
    const days = MOCK_PRODUCTS[id].period === 'P1W' ? 7 : 30;
    return {
      transaction: null,
      ledger: { ...ledger, subscriptions: { ...ledger.subscriptions, [id]: now + days * DAY_MS } },
    };
  }
  const transaction: StoreTransaction = { id: transactionId, productId: id, purchaseDate: now };
  return {
    transaction,
    ledger: { ...ledger, transactions: [...ledger.transactions, transaction] },
  };
}

/** A stored ledger, keeping only well-formed entries. Pure. */
export function parseLedger(raw: string | null): MockLedger {
  if (raw === null) return EMPTY_LEDGER;
  try {
    const data = JSON.parse(raw) as Partial<MockLedger>;
    const transactions = Array.isArray(data.transactions)
      ? data.transactions.filter(
          (t): t is StoreTransaction =>
            typeof t?.id === 'string' &&
            typeof t.productId === 'string' &&
            typeof t.purchaseDate === 'number',
        )
      : [];
    const subscriptions: Partial<Record<ProductId, number>> = {};
    for (const id of PRODUCT_IDS) {
      const end = (data.subscriptions as Record<string, unknown> | undefined)?.[id];
      if (typeof end === 'number' && Number.isFinite(end)) subscriptions[id] = end;
    }
    return { transactions, subscriptions };
  } catch {
    return EMPTY_LEDGER;
  }
}

export type MockChoice = 'buy' | 'fail' | 'cancel';

/** The "TEST PURCHASE" sheet: Buy, Fail (as a network error) or Cancel. */
export function askTestPurchase(product: StoreProduct): Promise<MockChoice> {
  return new Promise((resolve) => {
    Alert.alert(
      'TEST PURCHASE',
      `${product.title} (${product.id})\n${product.priceString} · mock store, nothing is charged`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve('cancel') },
        { text: 'Fail', onPress: () => resolve('fail') },
        { text: 'Buy', onPress: () => resolve('buy') },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') },
    );
  });
}

let sequence = 0;
const newTransactionId = (now: number): string => {
  sequence += 1;
  return `MOCK.${now.toString(36)}-${sequence}-${Math.floor(Math.random() * 1e6).toString(36)}`;
};

export interface MockOptions {
  /** Defaults to the Alert sheet; tests answer directly. */
  ask?: (product: StoreProduct) => Promise<MockChoice>;
  now?: () => number;
}

/** The mock store behind `IapBackend`. */
export function createMockBackend(options: MockOptions = {}): IapBackend {
  const ask = options.ask ?? askTestPurchase;
  const now = options.now ?? Date.now;
  const listeners = new Set<(customer: CustomerSnapshot) => void>();
  let ledger: MockLedger | null = null;

  const load = async (): Promise<MockLedger> => {
    if (ledger !== null) return ledger;
    try {
      ledger = parseLedger(await AsyncStorage.getItem(MOCK_STORAGE_KEY));
    } catch (error: unknown) {
      logger.warn('Mock store unreadable', error);
      ledger = EMPTY_LEDGER;
    }
    return ledger;
  };

  const save = async (next: MockLedger): Promise<void> => {
    ledger = next;
    try {
      await AsyncStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(next));
    } catch (error: unknown) {
      logger.warn('Mock store not saved', error);
    }
  };

  const customer = async () => mockCustomer(await load(), now());

  return {
    kind: 'mock',
    getProducts: async () => PRODUCT_IDS.map((id) => MOCK_PRODUCTS[id]),
    async purchase(id): Promise<BackendPurchase> {
      const current = await load();
      if (mockAlreadyOwned(current, id, now())) return { ok: false, reason: 'alreadyOwned' };
      const choice = await ask(MOCK_PRODUCTS[id]);
      if (choice === 'cancel') return { ok: false, reason: 'cancelled' };
      if (choice === 'fail') return { ok: false, reason: 'network' };
      const at = now();
      const bought = mockBuy(await load(), id, at, newTransactionId(at));
      await save(bought.ledger);
      const info = mockCustomer(bought.ledger, at);
      for (const listener of listeners) listener(info);
      return { ok: true, transaction: bought.transaction, customer: info };
    },
    restore: customer,
    getCustomer: customer,
    onCustomerUpdate(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    // The mock has one customer: purchases stay with the device whoever signs in.
    logIn: async () => customer(),
    logOut: async () => customer(),
  };
}

/** Development helper: forgets every mock purchase (Remove Ads, VIP, the Starter Pack). */
export async function resetMockPurchases(): Promise<void> {
  await AsyncStorage.removeItem(MOCK_STORAGE_KEY);
}
