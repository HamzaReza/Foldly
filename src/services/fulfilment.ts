/**
 * Purchase fulfilment (spec §14): what a bought product adds to the player's balances and skins,
 * applied exactly once per store transaction.
 *
 * - Server path: a signed-in player whose RevenueCat user is the Firebase account (and
 *   `USE_SERVER_FUNCTIONS`) is fulfilled only through `users/{uid}/grants/{transactionId}`, which
 *   the webhook writes. The app listens to the unapplied grants, applies each one it has not seen,
 *   then sets `applied: true` (the only change the rules allow). Refunds are negative grants.
 * - Device path: everyone else (guests, the mock, or `USE_SERVER_FUNCTIONS = false`) is fulfilled
 *   from the purchase result. A guest's pending purchase that completes later is caught up from
 *   customer info (only purchases made since this install, never while a purchase is running).
 * - Both paths deduplicate by id in `processedTransactions` (the newest 200, synced with the cloud
 *   save). Balances never go below 0. The Starter Pack's Aurora skin comes from its product id.
 * - A guest's purchase with balances raises `signInNudge`: coins bought as a guest are lost if the
 *   app is deleted before signing in.
 */
import {
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';

import { USE_SERVER_FUNCTIONS } from '@/config/constants';
import { useAccountStore } from '@/state/accountStore';
import type { ProgressState, PurchaseGrant } from '@/state/progressModel';
import { useProgressStore } from '@/state/progressStore';
import { logger } from '@/utils/logger';
import { findProduct, isProductId, PRODUCTS, type ProductId } from '@shared/products';

import { getFirebase } from './firebase';
import type { CustomerSnapshot, IapBackend, StoreTransaction } from './iap';

export type FulfilmentPath = 'server' | 'device';

/** Two reports of one purchase (purchase result and customer info) are this close in time. */
export const ALIAS_WINDOW_MS = 5 * 60_000;

/** The largest balance change one grant document may carry (the cloud save's balance cap). */
const MAX_GRANT = 10_000_000;

// ---------------------------------------------------------------------------------------------
// Pure rules

/**
 * Who fulfils a purchase: the server only when it can (Functions on, RevenueCat, and the
 * RevenueCat user is the signed-in account, so the webhook knows the uid); the device otherwise.
 */
export function fulfilmentPath(input: {
  useServer: boolean;
  backend: IapBackend['kind'];
  accountUid: string | null;
  appUserId: string | null | undefined;
}): FulfilmentPath {
  return input.useServer &&
    input.backend === 'revenuecat' &&
    input.accountUid !== null &&
    input.appUserId === input.accountUid
    ? 'server'
    : 'device';
}

/** The grant of one purchase of a product (null when it changes no balance or skin). */
export function productGrant(
  productId: ProductId,
  id: string,
  aliases: readonly string[] = [],
): PurchaseGrant | null {
  const product = PRODUCTS[productId];
  const g = product.grant;
  if (g.coins === 0 && g.hints === 0 && g.extraPunches === 0 && product.skins.length === 0) {
    return null;
  }
  return {
    id,
    aliases,
    productId,
    coins: g.coins,
    hints: g.hints,
    extraPunches: g.extraPunches,
  };
}

/**
 * Other ids customer info lists for the same purchase: the transaction of the same product
 * closest in time (within `ALIAS_WINDOW_MS`), when it is not already processed.
 */
export function purchaseAliases(
  transaction: StoreTransaction,
  productId: ProductId,
  listed: readonly StoreTransaction[],
  processed: readonly string[],
): string[] {
  let best: StoreTransaction | null = null;
  for (const t of listed) {
    if (t.id === transaction.id || processed.includes(t.id)) continue;
    if (findProduct(t.productId)?.id !== productId) continue;
    const gap = Math.abs(t.purchaseDate - transaction.purchaseDate);
    if (gap > ALIAS_WINDOW_MS) continue;
    if (best === null || gap < Math.abs(best.purchaseDate - transaction.purchaseDate)) best = t;
  }
  return best === null ? [] : [best.id];
}

/**
 * The transaction a finished purchase is fulfilled under: the store's own, or (when the result
 * has none) the newest unprocessed listed transaction of that product.
 */
export function purchaseTransaction(
  productId: ProductId,
  transaction: StoreTransaction | null,
  listed: readonly StoreTransaction[],
  processed: readonly string[],
): StoreTransaction | null {
  if (transaction !== null) return transaction;
  for (let i = listed.length - 1; i >= 0; i -= 1) {
    const t = listed[i]!;
    if (findProduct(t.productId)?.id === productId && !processed.includes(t.id)) return t;
  }
  return null;
}

/** Local midnight of a `YYYY-MM-DD` key (ms). */
export const startOfDateKey = (dateKey: string): number => {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
};

/**
 * Guest purchases customer info lists that were never applied (a pending purchase completed later,
 * or the app closed mid-purchase). Only purchases since `since` (this install), oldest first.
 */
export function guestCatchUp(
  customer: CustomerSnapshot,
  processed: readonly string[],
  since: number,
): PurchaseGrant[] {
  const out: PurchaseGrant[] = [];
  for (const t of customer.transactions) {
    if (t.purchaseDate < since || processed.includes(t.id)) continue;
    const product = findProduct(t.productId);
    if (product === null) continue;
    const grant = productGrant(product.id, t.id);
    if (grant !== null) out.push(grant);
  }
  return out;
}

const isGrantAmount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= MAX_GRANT;

/** A `users/{uid}/grants` document as a grant, or null when malformed. */
export function parseGrantDoc(id: string, data: unknown): PurchaseGrant | null {
  if (id === '' || typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (!isGrantAmount(d.coins) || !isGrantAmount(d.hints) || !isGrantAmount(d.extraPunches)) {
    return null;
  }
  return {
    id,
    productId: isProductId(d.productId) ? d.productId : null,
    coins: d.coins,
    hints: d.hints,
    extraPunches: d.extraPunches,
  };
}

// ---------------------------------------------------------------------------------------------
// Runtime

interface FulfilmentContext {
  backend: IapBackend['kind'];
  /** The RevenueCat user (null: anonymous, undefined: not known yet). */
  appUserId: string | null | undefined;
}

const accountUid = (): string | null => {
  const account = useAccountStore.getState();
  return account.status === 'signedIn' ? (account.user?.uid ?? null) : null;
};

const applyGrant = (grant: PurchaseGrant, nudge: boolean): boolean =>
  useProgressStore.getState().applyPurchaseGrant(grant, { nudge }).applied;

const processedIds = (): readonly string[] => useProgressStore.getState().processedTransactions;

/** A purchase finished: fulfil it on the device unless the server does. */
export function onPurchaseCompleted(
  productId: ProductId,
  transaction: StoreTransaction | null,
  customer: CustomerSnapshot,
  context: FulfilmentContext,
): void {
  const uid = accountUid();
  const path = fulfilmentPath({
    useServer: USE_SERVER_FUNCTIONS,
    backend: context.backend,
    accountUid: uid,
    appUserId: context.appUserId,
  });
  if (path === 'server') return;
  const processed = processedIds();
  const t = purchaseTransaction(productId, transaction, customer.transactions, processed);
  if (t === null) {
    logger.warn(`Purchase of ${productId} has no transaction id; not granted`);
    return;
  }
  const grant = productGrant(
    productId,
    t.id,
    purchaseAliases(t, productId, customer.transactions, processed),
  );
  if (grant !== null) applyGrant(grant, uid === null);
}

/** Whether customer info lists a Starter Pack purchase. */
export const listsStarterPack = (customer: CustomerSnapshot): boolean =>
  customer.transactions.some((t) => findProduct(t.productId)?.id === 'starter_pack');

/**
 * Customer info arrived: a listed Starter Pack ends the offer on this device too; a guest's
 * unapplied purchases are caught up (never mid-purchase).
 */
export function onCustomerInfo(
  customer: CustomerSnapshot,
  context: FulfilmentContext & { purchaseInFlight: boolean },
): void {
  if (listsStarterPack(customer)) useProgressStore.getState().markStarterPackPurchased();
  if (context.purchaseInFlight || context.appUserId !== null || accountUid() !== null) return;
  const state: Pick<ProgressState, 'installDate' | 'processedTransactions'> =
    useProgressStore.getState();
  for (const grant of guestCatchUp(
    customer,
    state.processedTransactions,
    startOfDateKey(state.installDate),
  )) {
    applyGrant(grant, true);
  }
}

/** Grant ids whose `applied: true` write is under way (so a snapshot never repeats it). */
const marking = new Set<string>();

function applyGrantDocs(uid: string, docs: readonly { id: string; data: () => DocumentData }[]) {
  const fb = getFirebase();
  if (fb === null) return;
  for (const snap of docs) {
    const grant = parseGrantDoc(snap.id, snap.data());
    if (grant === null) {
      logger.warn(`Grant ${snap.id} is malformed; skipped`);
      continue;
    }
    // Applied once (deduplicated by id), then marked; a failed mark retries on the next snapshot
    // without granting again.
    applyGrant(grant, false);
    if (marking.has(grant.id)) continue;
    marking.add(grant.id);
    updateDoc(doc(fb.db, 'users', uid, 'grants', grant.id), { applied: true })
      .catch((error: unknown) => logger.warn(`Grant ${grant.id} not marked applied`, error))
      .finally(() => marking.delete(grant.id));
  }
}

/** Listens to the account's unapplied grants while signed in (Functions on). */
function listenToGrants(uid: string): () => void {
  const fb = getFirebase();
  if (fb === null || !USE_SERVER_FUNCTIONS) return () => undefined;
  return onSnapshot(
    query(collection(fb.db, 'users', uid, 'grants'), where('applied', '==', false)),
    (snapshot) => applyGrantDocs(uid, snapshot.docs),
    (error) => logger.warn('Grants listener failed', error),
  );
}

/**
 * Follows the account: the grants listener runs while a player is signed in. Returns the stop.
 * Called by `initIap` (also when purchases are disabled on this device: grants bought elsewhere
 * still arrive).
 */
export function startFulfilment(): () => void {
  let uid: string | null = null;
  let stop: () => void = () => undefined;
  const follow = () => {
    const next = accountUid();
    if (next === uid) return;
    stop();
    uid = next;
    stop = uid === null ? () => undefined : listenToGrants(uid);
  };
  follow();
  const off = useAccountStore.subscribe(follow);
  return () => {
    off();
    stop();
    uid = null;
  };
}
