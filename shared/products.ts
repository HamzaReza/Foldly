/**
 * The store product table (spec §14), shared by the app and Cloud Functions (copied into
 * functions/src/shared by scripts/sync-shared.mjs). Pure data plus lookups; no imports.
 *
 * - Consumables: coin packs. Non-consumable: Remove Ads. One-time: the Starter Pack.
 *   Subscriptions: VIP weekly and monthly.
 * - `grant` is what one purchase adds to the player's balances. Entitlements (`no_ads`, `vip`)
 *   always come from RevenueCat customer info; `grant.removeAds` only records that the purchase
 *   carries the Remove Ads entitlement.
 * - `skins` are cosmetics the purchase unlocks (the Starter Pack's Aurora skin).
 */

export type ProductId =
  | 'coins_500'
  | 'coins_1500'
  | 'coins_4000'
  | 'remove_ads'
  | 'starter_pack'
  | 'vip_weekly'
  | 'vip_monthly';

export type ProductKind = 'consumable' | 'nonConsumable' | 'oneTime' | 'subscription';

export type EntitlementId = 'no_ads' | 'vip';

export interface ProductGrant {
  coins: number;
  hints: number;
  extraPunches: number;
  removeAds: boolean;
}

export interface Product {
  id: ProductId;
  kind: ProductKind;
  entitlement: EntitlementId | null;
  grant: ProductGrant;
  skins: readonly string[];
}

/** RevenueCat offering that lists every product. */
export const OFFERING_ID = 'default';

/** Play one-time products need a purchase option ID; Foldly uses this one everywhere. */
export const PURCHASE_OPTION_ID = 'buy';

const NO_GRANT: ProductGrant = { coins: 0, hints: 0, extraPunches: 0, removeAds: false };

export const PRODUCTS: Readonly<Record<ProductId, Product>> = {
  coins_500: {
    id: 'coins_500',
    kind: 'consumable',
    entitlement: null,
    grant: { ...NO_GRANT, coins: 500 },
    skins: [],
  },
  coins_1500: {
    id: 'coins_1500',
    kind: 'consumable',
    entitlement: null,
    grant: { ...NO_GRANT, coins: 1500 },
    skins: [],
  },
  coins_4000: {
    id: 'coins_4000',
    kind: 'consumable',
    entitlement: null,
    grant: { ...NO_GRANT, coins: 4000 },
    skins: [],
  },
  remove_ads: {
    id: 'remove_ads',
    kind: 'nonConsumable',
    entitlement: 'no_ads',
    grant: { ...NO_GRANT, removeAds: true },
    skins: [],
  },
  starter_pack: {
    id: 'starter_pack',
    kind: 'oneTime',
    entitlement: null,
    grant: { coins: 1500, hints: 10, extraPunches: 5, removeAds: false },
    skins: ['aurora'],
  },
  vip_weekly: {
    id: 'vip_weekly',
    kind: 'subscription',
    entitlement: 'vip',
    grant: NO_GRANT,
    skins: [],
  },
  vip_monthly: {
    id: 'vip_monthly',
    kind: 'subscription',
    entitlement: 'vip',
    grant: NO_GRANT,
    skins: [],
  },
};

export const PRODUCT_IDS = Object.keys(PRODUCTS) as ProductId[];

/** RevenueCat's base product id: everything after `:` (Play purchase option or base plan) is dropped. */
export const baseProductId = (storeProductId: string): string => storeProductId.split(':')[0] ?? '';

export const isProductId = (value: unknown): value is ProductId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(PRODUCTS, value);

/** The product for a store product id such as `coins_500:buy`, or null when unknown. */
export function findProduct(storeProductId: string): Product | null {
  const id = baseProductId(storeProductId);
  return isProductId(id) ? PRODUCTS[id] : null;
}

/** Whether a purchase of the product changes balances or flags (subscriptions do not). */
export const hasGrant = (p: Product): boolean =>
  p.grant.coins > 0 || p.grant.hints > 0 || p.grant.extraPunches > 0 || p.grant.removeAds;
