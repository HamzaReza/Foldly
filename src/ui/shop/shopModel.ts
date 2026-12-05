/**
 * Pure decisions behind the Shop (spec §12.6, §14), so they are unit-tested: which message a
 * purchase, restore or rewarded-ad result shows, what each store product's button reads, the
 * Free coins state and the countdown text. No React and no services here.
 */
import { ECONOMY } from '@/config/economy';
import type { AdResult } from '@/services/ads';
import type { IapStatus, PurchaseResult, StoreProduct } from '@/services/iap';
import { PRODUCTS, type ProductId } from '@shared/products';

/** The coin packs, smallest first. */
export const COIN_PACKS = [
  'coins_500',
  'coins_1500',
  'coins_4000',
] as const satisfies readonly ProductId[];

/** VIP plans in display order. */
export const VIP_PLANS = ['vip_weekly', 'vip_monthly'] as const satisfies readonly ProductId[];

export type BundleId = keyof typeof ECONOMY.bundles;

/** Power-up bundles for coins (spec §13): each holds 3 of its item. */
export const BUNDLES: readonly BundleId[] = ['hints3', 'extraPunches3'];
export const BUNDLE_SIZE = 3;

export const bundlePrice = (bundle: BundleId): number => ECONOMY.bundles[bundle];

/** Consumables are the purchases a guest can lose by deleting the app (spec §14). */
export const isConsumable = (id: ProductId): boolean => PRODUCTS[id].kind === 'consumable';

export type PurchaseMessageKey =
  | 'shop.result.success'
  | 'shop.result.cancelled'
  | 'shop.result.pending'
  | 'shop.result.network'
  | 'shop.result.alreadyOwned'
  | 'shop.result.disabled'
  | 'shop.result.unknown';

/** One localized toast per PurchaseResult reason. */
export const purchaseMessageKey = (result: PurchaseResult): PurchaseMessageKey =>
  result.ok ? 'shop.result.success' : `shop.result.${result.reason}`;

export type AdMessageKey =
  'shop.ad.notReady' | 'shop.ad.dismissed' | 'shop.ad.disabled' | 'shop.ad.noConsent';

/** The toast for a rewarded ad that paid nothing; null when the reward was earned. */
export const adMessageKey = (result: AdResult): AdMessageKey | null =>
  result.ok ? null : `shop.ad.${result.reason}`;

export const restoreMessageKey = (result: {
  ok: boolean;
}): 'shop.restoreDone' | 'shop.restoreFailed' =>
  result.ok ? 'shop.restoreDone' : 'shop.restoreFailed';

/** What a store product's buy button shows. */
export type ProductButton =
  | { kind: 'loading' }
  | { kind: 'owned' }
  | { kind: 'unavailable' }
  | { kind: 'price'; price: string; period: StoreProduct['period'] };

export interface ProductButtonInput {
  iapStatus: IapStatus;
  productsStatus: 'loading' | 'ready' | 'error';
  product: StoreProduct | undefined;
  owned: boolean;
}

/**
 * Owned beats everything (an entitlement from customer info, or the bought Starter Pack). With
 * purchases disabled, a failed load or a product the store didn't return, the button reads
 * "Unavailable"; while prices load it shows a spinner. Prices are always the store's priceString.
 */
export function productButton({
  iapStatus,
  productsStatus,
  product,
  owned,
}: ProductButtonInput): ProductButton {
  if (owned) return { kind: 'owned' };
  if (iapStatus === 'disabled' || productsStatus === 'error') return { kind: 'unavailable' };
  if (productsStatus === 'loading') return { kind: 'loading' };
  if (product === undefined || product.priceString.trim() === '') return { kind: 'unavailable' };
  return { kind: 'price', price: product.priceString, period: product.period };
}

export const findStoreProduct = (
  products: readonly StoreProduct[],
  id: ProductId,
): StoreProduct | undefined => products.find((p) => p.id === id);

export type PeriodKey = 'shop.pricePerWeek' | 'shop.pricePerMonth';

/** "{price} / week" or "/ month" for a subscription; null for one-time products. */
export const periodKey = (period: StoreProduct['period']): PeriodKey | null =>
  period === 'P1W' ? 'shop.pricePerWeek' : period === 'P1M' ? 'shop.pricePerMonth' : null;

export interface FreeCoinsAvailability {
  ready: boolean;
  nextAt: number | null;
  leftToday: number;
}

export type FreeCoinsView =
  | { kind: 'ready'; leftToday: number }
  | { kind: 'adLoading'; leftToday: number }
  | { kind: 'cooldown'; leftToday: number; remainingMs: number }
  | { kind: 'limit' }
  | { kind: 'busy' };

/**
 * The Free coins row: over the daily limit, then a running cooldown, then whether an ad is
 * loaded. While an ad is showing (or its reward is being claimed) the row is busy.
 */
export function freeCoinsView(
  availability: FreeCoinsAvailability,
  rewardedReady: boolean,
  busy: boolean,
  now: number,
): FreeCoinsView {
  if (busy) return { kind: 'busy' };
  if (availability.leftToday <= 0) return { kind: 'limit' };
  if (!availability.ready) {
    const remainingMs = Math.max(0, (availability.nextAt ?? now) - now);
    if (remainingMs > 0) {
      return { kind: 'cooldown', leftToday: availability.leftToday, remainingMs };
    }
    return { kind: 'limit' };
  }
  return rewardedReady
    ? { kind: 'ready', leftToday: availability.leftToday }
    : { kind: 'adLoading', leftToday: availability.leftToday };
}

const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

/**
 * A countdown as "M:SS" under an hour and "H:MM:SS" from an hour on (the 72-hour Starter Pack
 * offer reads "71:59:59"), rounded up to the next second so it never shows 0:00 early. Latin
 * digits, like the other times in the app (DECISIONS 94).
 */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${pad2(minutes)}:${pad2(seconds)}` : `${minutes}:${pad2(seconds)}`;
}

/**
 * Whether the sign-in prompt shows: a guest who just bought a consumable and can sign in (it
 * stays up, busy, while that sign-in runs). Without Firebase (`disabled`) there is nothing to
 * offer.
 */
export const showSignInPrompt = (nudge: boolean, accountStatus: string): boolean =>
  nudge && (accountStatus === 'guest' || accountStatus === 'signingIn');
