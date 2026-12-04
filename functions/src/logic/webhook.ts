/**
 * Pure rules of the RevenueCat webhook (spec §14, §20.4): authorization, event parsing and what an
 * event writes. revenuecatWebhook.ts only wires them to Firestore.
 *
 * - INITIAL_PURCHASE, NON_RENEWING_PURCHASE, RENEWAL: grant the product's contents once per store
 *   transaction at users/{uid}/grants/{transactionId}.
 * - REFUND, and CANCELLATION with cancel_reason CUSTOMER_SUPPORT (how RevenueCat reports a store
 *   refund): a negative grant at users/{uid}/grants/refund_{transactionId}. Balances are clamped
 *   at 0 by the app when it applies it.
 * - PRODUCT_CHANGE, CANCELLATION (other reasons), EXPIRATION: entitlement changes only; the app reads
 *   entitlements from customer info, so nothing is written.
 * - TRANSFER: never re-grants (the purchases were already fulfilled for their first owner).
 * - Anything else (TEST, BILLING_ISSUE, ...): acknowledged and ignored.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

import { findProduct, hasGrant, type ProductId } from '../shared/products';

export const HANDLED_EVENT_TYPES = [
  'INITIAL_PURCHASE',
  'NON_RENEWING_PURCHASE',
  'RENEWAL',
  'PRODUCT_CHANGE',
  'CANCELLATION',
  'EXPIRATION',
  'REFUND',
  'TRANSFER',
] as const;

/** RevenueCat's prefix for a guest (not logged in) app user id. */
export const ANONYMOUS_PREFIX = '$RCAnonymousID:';

/** Refund grants live next to the purchase grant under this id prefix. */
export const REFUND_PREFIX = 'refund_';

const sha256 = (s: string): Buffer => createHash('sha256').update(s, 'utf8').digest();

/**
 * Whether the request's Authorization header is exactly the configured secret (constant time).
 * An empty secret authorizes nothing.
 */
export function isAuthorized(header: string | undefined, secret: string): boolean {
  if (secret.length === 0 || typeof header !== 'string') return false;
  return timingSafeEqual(sha256(header), sha256(secret));
}

/** A Firebase Auth uid usable as a document id. */
export const isFirebaseUid = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);

/** A store transaction id usable as a document id (Play order ids look like GPA.1234-...). */
export const isTransactionId = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length >= 1 &&
  v.length <= 200 &&
  !v.includes('/') &&
  v !== '.' &&
  v !== '..' &&
  !/^__.*__$/.test(v);

export interface WebhookEvent {
  type: string;
  appUserId: string | null;
  productId: string | null;
  transactionId: string | null;
  cancelReason: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/** The `event` of a RevenueCat webhook body, or null when the body has no event type. */
export function parseWebhookBody(body: unknown): WebhookEvent | null {
  if (typeof body !== 'object' || body === null) return null;
  const event = (body as { event?: unknown }).event;
  if (typeof event !== 'object' || event === null) return null;
  const e = event as Record<string, unknown>;
  const type = str(e.type);
  if (type === null) return null;
  return {
    type,
    appUserId: str(e.app_user_id),
    productId: str(e.product_id),
    transactionId: str(e.transaction_id),
    cancelReason: str(e.cancel_reason),
  };
}

export interface GrantData {
  productId: ProductId;
  coins: number;
  hints: number;
  extraPunches: number;
  removeAds: boolean;
}

export type WebhookPlan =
  | { kind: 'grant'; uid: string; docId: string; grant: GrantData; refund: boolean }
  | { kind: 'ignore'; reason: string };

const ignore = (reason: string): WebhookPlan => ({ kind: 'ignore', reason });

/** Negates without producing -0 (Firestore would store -0 as a double). */
const neg = (n: number): number => (n === 0 ? 0 : -n);

const isRefund = (e: WebhookEvent): boolean =>
  e.type === 'REFUND' || (e.type === 'CANCELLATION' && e.cancelReason === 'CUSTOMER_SUPPORT');

/** What one webhook event writes, if anything. */
export function planWebhook(e: WebhookEvent): WebhookPlan {
  const purchase =
    e.type === 'INITIAL_PURCHASE' || e.type === 'NON_RENEWING_PURCHASE' || e.type === 'RENEWAL';
  const refund = isRefund(e);
  if (e.type === 'TRANSFER') return ignore('transfer_never_regrants');
  if (!purchase && !refund) return ignore(`no_grant_for_${e.type}`);

  if (e.appUserId === null || e.appUserId.startsWith(ANONYMOUS_PREFIX)) {
    return ignore('guest_fulfilled_on_device');
  }
  if (!isFirebaseUid(e.appUserId)) return ignore('bad_app_user_id');
  if (!isTransactionId(e.transactionId)) return ignore('bad_transaction_id');
  const product = e.productId === null ? null : findProduct(e.productId);
  if (product === null) return ignore('unknown_product');
  if (!hasGrant(product)) return ignore('entitlement_only_product');

  const g = product.grant;
  if (!refund) {
    return {
      kind: 'grant',
      uid: e.appUserId,
      docId: e.transactionId,
      grant: { productId: product.id, ...g },
      refund: false,
    };
  }
  if (g.coins === 0 && g.hints === 0 && g.extraPunches === 0) {
    return ignore('entitlement_only_refund');
  }
  return {
    kind: 'grant',
    uid: e.appUserId,
    docId: `${REFUND_PREFIX}${e.transactionId}`,
    grant: {
      productId: product.id,
      coins: neg(g.coins),
      hints: neg(g.hints),
      extraPunches: neg(g.extraPunches),
      removeAds: false,
    },
    refund: true,
  };
}
