/** revenuecatWebhook: the handler against the Firestore emulator, and the deployed 401 path. */
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import { handleRevenueCatWebhook } from '../../src/revenuecatWebhook';
import { clearFirestore, db, functionUrl } from './helpers';

const SECRET = 'test-webhook-secret-value';
const UID = 'rcBuyer';

const postWith = (authorization: string | undefined, event: Record<string, unknown>) =>
  handleRevenueCatWebhook(db, SECRET, {
    method: 'POST',
    authorization,
    body: { api_version: '1.0', event },
  });
const post = (event: Record<string, unknown>) => postWith(SECRET, event);

const purchase = (over: Record<string, unknown> = {}) => ({
  type: 'INITIAL_PURCHASE',
  app_user_id: UID,
  product_id: 'coins_1500:buy',
  transaction_id: 'GPA.3333-4444',
  ...over,
});

before(clearFirestore);

describe('revenuecatWebhook handler', () => {
  test('401 without the exact secret, 405 for other methods', async () => {
    assert.equal((await postWith(undefined, purchase())).status, 401);
    assert.equal((await postWith(`Bearer ${SECRET}`, purchase())).status, 401);
    assert.equal((await postWith('', purchase())).status, 401);
    const get = await handleRevenueCatWebhook(db, SECRET, {
      method: 'GET',
      authorization: SECRET,
      body: undefined,
    });
    assert.equal(get.status, 405);
    assert.equal((await db.collection(`users/${UID}/grants`).get()).size, 0);
  });

  test('a purchase grants once, however often it is delivered', async () => {
    const first = await post(purchase());
    assert.deepEqual(first, { status: 200, body: { ok: true, result: 'granted' } });
    const ref = db.doc(`users/${UID}/grants/GPA.3333-4444`);
    const grant = (await ref.get()).data();
    assert.equal(grant?.productId, 'coins_1500');
    assert.equal(grant?.coins, 1500);
    assert.equal(grant?.hints, 0);
    assert.equal(grant?.extraPunches, 0);
    assert.equal(grant?.removeAds, false);
    assert.equal(grant?.applied, false);
    assert.ok(grant?.createdAt);

    await ref.update({ applied: true });
    const retry = await post(purchase());
    assert.deepEqual(retry, { status: 200, body: { ok: true, result: 'duplicate' } });
    assert.equal((await ref.get()).data()?.applied, true);
  });

  test('a refund writes one negative grant', async () => {
    const r = await post(purchase({ type: 'REFUND' }));
    assert.equal(r.body.result, 'granted');
    const refund = (await db.doc(`users/${UID}/grants/refund_GPA.3333-4444`).get()).data();
    assert.equal(refund?.coins, -1500);
    assert.equal(refund?.applied, false);
    const cancel = await post(
      purchase({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' }),
    );
    assert.equal(cancel.body.result, 'duplicate');
  });

  test('TRANSFER, guests and subscriptions write nothing', async () => {
    const before = (await db.collection(`users/${UID}/grants`).get()).size;
    for (const event of [
      purchase({ type: 'TRANSFER', transaction_id: 'GPA.9' }),
      purchase({ app_user_id: '$RCAnonymousID:abc', transaction_id: 'GPA.10' }),
      purchase({ product_id: 'vip_weekly:weekly', type: 'RENEWAL', transaction_id: 'GPA.11' }),
      purchase({ type: 'EXPIRATION', transaction_id: 'GPA.12' }),
    ]) {
      const r = await post(event);
      assert.equal(r.status, 200);
      assert.equal(r.body.result, 'ignored');
    }
    assert.equal((await db.collection(`users/${UID}/grants`).get()).size, before);
  });

  test('a body without an event is a 400', async () => {
    const r = await handleRevenueCatWebhook(db, SECRET, {
      method: 'POST',
      authorization: SECRET,
      body: { nope: true },
    });
    assert.equal(r.status, 400);
  });
});

describe('revenuecatWebhook over HTTP (functions emulator)', () => {
  test('rejects a request without the secret', async () => {
    const res = await fetch(functionUrl('revenuecatWebhook'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'wrong' },
      body: JSON.stringify({ event: purchase() }),
    });
    assert.equal(res.status, 401);
  });
});
