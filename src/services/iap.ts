/**
 * In-app purchases (spec §14) behind one small API, over RevenueCat (`react-native-purchases`).
 *
 * - Backend: RevenueCat when `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` is set and the native module is
 *   in the build; in development otherwise (no key, Expo Go, or a dev build without the module) the
 *   "TEST PURCHASE" mock (`iap.mock.ts`); in a release build otherwise purchases are `disabled`
 *   (never a crash).
 * - `initIap()` runs once after the first frame: it loads the SDK, follows customer-info updates
 *   (entitlements always come from customer info), re-syncs on foreground at most once a minute,
 *   moves the RevenueCat user with the Firebase account, and starts fulfilment (`fulfilment.ts`).
 * - Nothing here throws: failures come back as a reason the UI turns into a localized message.
 */
import * as Application from 'expo-application';
import { useEffect } from 'react';
import { AppState, NativeModules, type AppStateStatus } from 'react-native';
import type {
  CustomerInfo,
  PurchasesError,
  PurchasesPackage,
  PurchasesStoreProduct,
} from 'react-native-purchases';
import { create } from 'zustand';

import { useAccountStore } from '@/state/accountStore';
import type { Entitlements } from '@/state/progressModel';
import { useProgressStore } from '@/state/progressStore';
import { logger } from '@/utils/logger';
import { findProduct, OFFERING_ID, PRODUCT_IDS, PRODUCTS, type ProductId } from '@shared/products';

import { track } from './analytics';
import { getFirebase } from './firebase';
import { createMockBackend } from './iap.mock';
import { onCustomerInfo, onPurchaseCompleted, startFulfilment } from './fulfilment';

export type IapStatus = 'disabled' | 'mock' | 'ready';

export interface StoreProduct {
  id: ProductId;
  title: string;
  priceString: string;
  period: 'P1W' | 'P1M' | null;
}

export type PurchaseResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'cancelled' | 'pending' | 'network' | 'alreadyOwned' | 'disabled' | 'unknown';
    };

export type PurchaseFailure = Extract<PurchaseResult, { ok: false }>['reason'];

/** One non-subscription store transaction, as customer info lists it. */
export interface StoreTransaction {
  id: string;
  /** Store product id (`coins_500` or `coins_500:buy`). */
  productId: string;
  /** Purchase time (ms). */
  purchaseDate: number;
}

/** The part of RevenueCat's customer info the game uses. */
export interface CustomerSnapshot {
  entitlements: Entitlements;
  /** One-time and consumable purchases, oldest first. */
  transactions: StoreTransaction[];
}

export type BackendPurchase =
  | { ok: true; transaction: StoreTransaction | null; customer: CustomerSnapshot }
  | { ok: false; reason: PurchaseFailure };

/** What the RevenueCat adapter and the mock both provide. */
export interface IapBackend {
  kind: 'revenuecat' | 'mock';
  getProducts(): Promise<StoreProduct[]>;
  purchase(id: ProductId): Promise<BackendPurchase>;
  restore(): Promise<CustomerSnapshot>;
  getCustomer(): Promise<CustomerSnapshot>;
  /** Follows customer-info updates; returns the unsubscribe. */
  onCustomerUpdate(listener: (customer: CustomerSnapshot) => void): () => void;
  /** Moves purchases to the account (guest purchases follow it). */
  logIn(uid: string): Promise<CustomerSnapshot>;
  /** Back to an anonymous user; null when already anonymous. */
  logOut(): Promise<CustomerSnapshot | null>;
}

/** Foreground re-sync of customer info at most this often (spec §14). */
export const RESYNC_INTERVAL_MS = 60_000;

/** Google Play's subscription management page. */
const PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';

// ---------------------------------------------------------------------------------------------
// Pure helpers

export type IapMode = 'revenuecat' | 'mock' | 'disabled';

/**
 * Which backend runs: RevenueCat with a key and the native module; the mock in development
 * otherwise; nothing in a release build otherwise.
 */
export function resolveIapMode(input: {
  dev: boolean;
  apiKey: string | undefined;
  nativeModule: boolean;
  expoGo: boolean;
}): IapMode {
  const hasKey = (input.apiKey ?? '').trim() !== '';
  if (hasKey && input.nativeModule && !input.expoGo) return 'revenuecat';
  return input.dev ? 'mock' : 'disabled';
}

/** Entitlements from customer info: only active ones count. */
export const entitlementsOf = (info: Pick<CustomerInfo, 'entitlements'>): Entitlements => ({
  noAds: info.entitlements.active.no_ads?.isActive === true,
  vip: info.entitlements.active.vip?.isActive === true,
});

const parseDate = (value: string | null | undefined): number => {
  const t = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(t) ? t : 0;
};

export function toCustomerSnapshot(
  info: Pick<CustomerInfo, 'entitlements' | 'nonSubscriptionTransactions'>,
): CustomerSnapshot {
  const transactions = info.nonSubscriptionTransactions
    .filter((t) => typeof t.transactionIdentifier === 'string' && t.transactionIdentifier !== '')
    .map((t) => ({
      id: t.transactionIdentifier,
      productId: t.productIdentifier,
      purchaseDate: parseDate(t.purchaseDate),
    }))
    .sort((a, b) => a.purchaseDate - b.purchaseDate);
  return { entitlements: entitlementsOf(info), transactions };
}

/** The store product as the Shop shows it, or null for a product the game doesn't sell. */
export function toStoreProduct(
  p: Pick<PurchasesStoreProduct, 'identifier' | 'title' | 'priceString' | 'subscriptionPeriod'>,
): StoreProduct | null {
  const product = findProduct(p.identifier);
  if (product === null) return null;
  const period =
    p.subscriptionPeriod === 'P1W' || p.subscriptionPeriod === 'P7D'
      ? 'P1W'
      : p.subscriptionPeriod === 'P1M'
        ? 'P1M'
        : null;
  return { id: product.id, title: p.title, priceString: p.priceString, period };
}

/** Products in table order, one per id (the first seen wins). */
export function orderProducts(list: readonly StoreProduct[]): StoreProduct[] {
  const byId = new Map<ProductId, StoreProduct>();
  for (const p of list) if (!byId.has(p.id)) byId.set(p.id, p);
  return PRODUCT_IDS.flatMap((id) => {
    const p = byId.get(id);
    return p === undefined ? [] : [p];
  });
}

/** RevenueCat's error codes the game tells apart (`PURCHASES_ERROR_CODE`). */
const ERROR_CODES = {
  cancelled: '1',
  alreadyOwned: '6',
  network: '10',
  pending: '20',
  offline: '35',
} as const;

/** Why a purchase failed, from a RevenueCat error. */
export function purchaseFailureReason(error: unknown): PurchaseFailure {
  if (typeof error !== 'object' || error === null) return 'unknown';
  const e = error as Partial<PurchasesError>;
  const code = e.code === undefined ? null : String(e.code);
  if (e.userCancelled === true || code === ERROR_CODES.cancelled) return 'cancelled';
  if (code === ERROR_CODES.pending) return 'pending';
  if (code === ERROR_CODES.alreadyOwned) return 'alreadyOwned';
  if (code === ERROR_CODES.network || code === ERROR_CODES.offline) return 'network';
  return 'unknown';
}

/** Whether a foreground return should re-read customer info (at most once a minute). */
export const shouldResync = (lastSyncAt: number, now: number): boolean =>
  now - lastSyncAt >= RESYNC_INTERVAL_MS || now < lastSyncAt;

// ---------------------------------------------------------------------------------------------
// RevenueCat adapter

export type PurchasesModule = typeof import('react-native-purchases');

type Purchasable =
  { kind: 'package'; value: PurchasesPackage } | { kind: 'product'; value: PurchasesStoreProduct };

/** RevenueCat behind `IapBackend`. Exported for tests (with a mocked SDK). */
export function createRevenueCatBackend(sdk: PurchasesModule, apiKey: string): IapBackend {
  const Purchases = sdk.default;
  Purchases.configure({ apiKey });
  const purchasables = new Map<ProductId, Purchasable>();

  async function loadProducts(): Promise<StoreProduct[]> {
    const offerings = await Purchases.getOfferings();
    const offering = offerings.all[OFFERING_ID] ?? offerings.current;
    for (const pkg of offering?.availablePackages ?? []) {
      const product = findProduct(pkg.product.identifier);
      if (product !== null && !purchasables.has(product.id)) {
        purchasables.set(product.id, { kind: 'package', value: pkg });
      }
    }
    const missing = PRODUCT_IDS.filter((id) => !purchasables.has(id));
    if (missing.length > 0) {
      const inapp = missing.filter((id) => PRODUCTS[id].kind !== 'subscription');
      const subs = missing.filter((id) => PRODUCTS[id].kind === 'subscription');
      const found = [
        ...(inapp.length > 0
          ? await Purchases.getProducts(inapp, sdk.PRODUCT_CATEGORY.NON_SUBSCRIPTION)
          : []),
        ...(subs.length > 0
          ? await Purchases.getProducts(subs, sdk.PRODUCT_CATEGORY.SUBSCRIPTION)
          : []),
      ];
      for (const p of found) {
        const product = findProduct(p.identifier);
        if (product !== null && !purchasables.has(product.id)) {
          purchasables.set(product.id, { kind: 'product', value: p });
        }
      }
    }
    return orderProducts(
      [...purchasables.values()].flatMap((entry) => {
        const p = toStoreProduct(entry.kind === 'package' ? entry.value.product : entry.value);
        return p === null ? [] : [p];
      }),
    );
  }

  return {
    kind: 'revenuecat',
    getProducts: loadProducts,
    async purchase(id) {
      try {
        if (!purchasables.has(id)) await loadProducts();
        const entry = purchasables.get(id);
        if (entry === undefined) return { ok: false, reason: 'unknown' };
        const result =
          entry.kind === 'package'
            ? await Purchases.purchasePackage(entry.value)
            : await Purchases.purchaseStoreProduct(entry.value);
        const t = result.transaction;
        return {
          ok: true,
          customer: toCustomerSnapshot(result.customerInfo),
          transaction:
            t !== null && t !== undefined && t.transactionIdentifier !== ''
              ? {
                  id: t.transactionIdentifier,
                  productId: t.productIdentifier,
                  purchaseDate: parseDate(t.purchaseDate),
                }
              : null,
        };
      } catch (error: unknown) {
        const reason = purchaseFailureReason(error);
        if (reason === 'unknown') logger.warn('Purchase failed', error);
        return { ok: false, reason };
      }
    },
    restore: async () => toCustomerSnapshot(await Purchases.restorePurchases()),
    getCustomer: async () => toCustomerSnapshot(await Purchases.getCustomerInfo()),
    onCustomerUpdate(listener) {
      const wrapped = (info: CustomerInfo) => listener(toCustomerSnapshot(info));
      Purchases.addCustomerInfoUpdateListener(wrapped);
      return () => {
        Purchases.removeCustomerInfoUpdateListener(wrapped);
      };
    },
    logIn: async (uid) => toCustomerSnapshot((await Purchases.logIn(uid)).customerInfo),
    async logOut() {
      if (await Purchases.isAnonymous()) return null;
      return toCustomerSnapshot(await Purchases.logOut());
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Runtime state

interface IapRuntime {
  status: IapStatus;
  productsStatus: 'loading' | 'ready' | 'error';
  products: StoreProduct[];
}

const useIapRuntime = create<IapRuntime>()(() => ({
  status: 'disabled',
  productsStatus: 'loading',
  products: [],
}));

/** Survives Fast Refresh, so the SDK is configured and listened to once per JS context. */
const holder = globalThis as typeof globalThis & {
  __foldlyIap?: {
    backend: IapBackend | null;
    started: boolean;
    lastSyncAt: number;
    /** The RevenueCat user this device is logged in as (null: anonymous, undefined: unknown). */
    appUserId: string | null | undefined;
    identity: Promise<void>;
    stop: (() => void) | null;
  };
};

const runtime = () => {
  holder.__foldlyIap ??= {
    backend: null,
    started: false,
    lastSyncAt: 0,
    appUserId: undefined,
    identity: Promise.resolve(),
    stop: null,
  };
  return holder.__foldlyIap;
};

/** The active backend (null before init or when disabled). For fulfilment and tests. */
export const getIapBackend = (): IapBackend | null => runtime().backend;

const isExpoGo = (): boolean => {
  const g = globalThis as { expo?: { modules?: { ExpoGo?: unknown } } };
  return g.expo?.modules?.ExpoGo !== undefined;
};

const isDev = (): boolean => typeof __DEV__ !== 'undefined' && __DEV__;

/** A purchase is under way (fulfilment holds back its customer-info catch-up meanwhile). */
let purchaseInFlight = false;

const fulfilmentContext = () => {
  const rt = runtime();
  return { backend: rt.backend?.kind ?? 'mock', appUserId: rt.appUserId } as const;
};

/** Applies customer info: entitlements to the progress store, then fulfilment checks. */
function applyCustomer(customer: CustomerSnapshot): void {
  runtime().lastSyncAt = Date.now();
  useProgressStore.getState().setEntitlements(customer.entitlements);
  onCustomerInfo(customer, { ...fulfilmentContext(), purchaseInFlight });
}

async function loadProductList(backend: IapBackend): Promise<void> {
  useIapRuntime.setState({ productsStatus: 'loading' });
  try {
    const products = await backend.getProducts();
    useIapRuntime.setState({ productsStatus: 'ready', products });
  } catch (error: unknown) {
    logger.warn('Store products unavailable', error);
    useIapRuntime.setState({ productsStatus: 'error' });
  }
}

async function resync(): Promise<void> {
  const backend = runtime().backend;
  if (backend === null) return;
  runtime().lastSyncAt = Date.now();
  try {
    applyCustomer(await backend.getCustomer());
  } catch (error: unknown) {
    logger.warn('Customer info refresh failed', error);
  }
}

/**
 * Moves the RevenueCat user with the Firebase account (spec §14): `logIn(uid)` on sign-in (guest
 * purchases follow), `logOut()` on sign-out. Calls are queued and repeated ones are skipped.
 */
export function syncPurchaserIdentity(uid: string | null): Promise<void> {
  const rt = runtime();
  rt.identity = rt.identity.then(async () => {
    const backend = rt.backend;
    if (backend === null || rt.appUserId === uid) return;
    try {
      const customer = uid === null ? await backend.logOut() : await backend.logIn(uid);
      rt.appUserId = uid;
      if (customer !== null) applyCustomer(customer);
    } catch (error: unknown) {
      logger.warn(uid === null ? 'Purchases logOut failed' : 'Purchases logIn failed', error);
    }
  });
  return rt.identity;
}

const accountUid = (): string | null => {
  const account = useAccountStore.getState();
  return account.status === 'signedIn' ? (account.user?.uid ?? null) : null;
};

/** Loads the SDK only when purchases start (never at startup). Replaceable in tests. */
let loadPurchasesSdk = (): Promise<PurchasesModule> => import('react-native-purchases');

/** Test hook: serves a mocked SDK (Jest runs no dynamic `import()`). */
export function setPurchasesSdkLoaderForTests(loader: () => Promise<PurchasesModule>): void {
  loadPurchasesSdk = loader;
}

async function createBackend(mode: IapMode, apiKey: string): Promise<IapBackend | null> {
  if (mode === 'disabled') return null;
  if (mode === 'mock') return createMockBackend();
  return createRevenueCatBackend(await loadPurchasesSdk(), apiKey);
}

async function start(): Promise<void> {
  const rt = runtime();
  const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '';
  const mode = resolveIapMode({
    dev: isDev(),
    apiKey,
    nativeModule: NativeModules.RNPurchases != null,
    expoGo: isExpoGo(),
  });
  // Grants bought on another device still arrive while purchases are off here.
  const offFulfilment = startFulfilment();
  rt.stop = offFulfilment;
  if (mode === 'disabled') {
    logger.warn('Purchases disabled: no RevenueCat key or native module');
    return;
  }
  if (mode === 'mock') logger.info('Purchases: TEST PURCHASE mock');
  let backend: IapBackend | null = null;
  try {
    backend = await createBackend(mode, apiKey.trim());
  } catch (error: unknown) {
    logger.error('Purchases disabled: setup failed', error);
  }
  if (backend === null) return;
  rt.backend = backend;
  useIapRuntime.setState({ status: mode === 'mock' ? 'mock' : 'ready' });

  const offCustomer = backend.onCustomerUpdate(applyCustomer);
  const offAccount = useAccountStore.subscribe((next, prev) => {
    const uid = next.status === 'signedIn' ? (next.user?.uid ?? null) : null;
    const prevUid = prev.status === 'signedIn' ? (prev.user?.uid ?? null) : null;
    // A restored session (signedIn on launch) or a sign-out from any path.
    if (uid !== prevUid && next.status !== 'signingIn') void syncPurchaserIdentity(uid);
  });
  const appState = AppState.addEventListener('change', (state: AppStateStatus) => {
    if (state === 'active' && shouldResync(rt.lastSyncAt, Date.now())) void resync();
  });
  rt.stop = () => {
    offCustomer();
    offFulfilment();
    offAccount();
    appState.remove();
  };

  void loadProductList(backend);
  // Firebase restores a saved session from storage first, so a signed-in player is never logged
  // out of RevenueCat on launch.
  try {
    await getFirebase()?.auth.authStateReady();
  } catch (error: unknown) {
    logger.warn('Auth state unavailable for purchases', error);
  }
  await syncPurchaserIdentity(accountUid());
  await resync();
}

/**
 * Starts purchases once (lazy, after the first frame; `app/_layout.tsx` calls it from an idle
 * callback). Never throws and never blocks.
 */
export function initIap(): void {
  const rt = runtime();
  if (rt.started) return;
  rt.started = true;
  start().catch((error: unknown) => logger.error('Purchases start failed', error));
}

export const useIapStatus = (): IapStatus => useIapRuntime((s) => s.status);

/** The store products (prices from `priceString`); retries a failed load when mounted again. */
export function useProducts(): { status: 'loading' | 'ready' | 'error'; products: StoreProduct[] } {
  const status = useIapRuntime((s) => s.productsStatus);
  const products = useIapRuntime((s) => s.products);
  const iapStatus = useIapRuntime((s) => s.status);
  useEffect(() => {
    const backend = runtime().backend;
    if (backend !== null && useIapRuntime.getState().productsStatus === 'error') {
      void loadProductList(backend);
    }
  }, [iapStatus]);
  if (iapStatus === 'disabled') return { status: 'error', products: [] };
  return { status, products };
}

/** Buys a product. Fulfilment (balances, skins) follows on its own; entitlements too. */
export async function purchase(id: ProductId): Promise<PurchaseResult> {
  track('iap_started', { product: id });
  const result = await purchaseOnce(id);
  if (result.ok) track('iap_success', { product: id });
  else track('iap_failed', { product: id, reason: result.reason });
  return result;
}

async function purchaseOnce(id: ProductId): Promise<PurchaseResult> {
  const backend = runtime().backend;
  if (backend === null) return { ok: false, reason: 'disabled' };
  if (purchaseInFlight) return { ok: false, reason: 'pending' };
  purchaseInFlight = true;
  try {
    // Never buy as the wrong RevenueCat user (a sign-in may still be moving it).
    await runtime().identity;
    const result = await backend.purchase(id);
    if (!result.ok) return result;
    runtime().lastSyncAt = Date.now();
    useProgressStore.getState().setEntitlements(result.customer.entitlements);
    onPurchaseCompleted(id, result.transaction, result.customer, fulfilmentContext());
    return { ok: true };
  } catch (error: unknown) {
    logger.warn('Purchase failed', error);
    return { ok: false, reason: purchaseFailureReason(error) };
  } finally {
    purchaseInFlight = false;
  }
}

/** Restore purchases: re-syncs entitlements (Remove Ads, VIP); consumables are not restorable. */
export async function restorePurchases(): Promise<{ ok: boolean }> {
  const backend = runtime().backend;
  if (backend === null) return { ok: false };
  try {
    applyCustomer(await backend.restore());
    return { ok: true };
  } catch (error: unknown) {
    logger.warn('Restore purchases failed', error);
    return { ok: false };
  }
}

/** The Play subscriptions page, filtered to this app when its package is known. Pure. */
export const manageSubscriptionsUrlFor = (packageName: string | null): string =>
  packageName === null || packageName === ''
    ? PLAY_SUBSCRIPTIONS_URL
    : `${PLAY_SUBSCRIPTIONS_URL}?package=${encodeURIComponent(packageName)}`;

/** The Play subscriptions page (VIP is cancelled or changed there). */
export const manageSubscriptionsUrl = (): string =>
  manageSubscriptionsUrlFor(Application.applicationId);

/** Test hook: forgets the backend and listeners. */
export function resetIapForTests(): void {
  const rt = runtime();
  rt.stop?.();
  holder.__foldlyIap = undefined;
  purchaseInFlight = false;
  useIapRuntime.setState({ status: 'disabled', productsStatus: 'loading', products: [] });
}
