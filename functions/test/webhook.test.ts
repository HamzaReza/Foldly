import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  isAuthorized,
  isFirebaseUid,
  isTransactionId,
  parseWebhookBody,
  planWebhook,
  type WebhookEvent,
} from '../src/logic/webhook';
import { baseProductId, findProduct, hasGrant, PRODUCTS } from '../src/shared/products';

const UID = 'kq3W8xYzAbCdEfGhIjKlMnOpQr12';
const ev = (over: Partial<WebhookEvent>): WebhookEvent => ({
  type: 'INITIAL_PURCHASE',
  appUserId: UID,
  productId: 'coins_500',
  transactionId: 'GPA.1234-5678-9012-34567',
  cancelReason: null,
  ...over,
});

describe('isAuthorized', () => {
  test('only the exact secret passes', () => {
    assert.equal(isAuthorized('s3cret-value', 's3cret-value'), true);
    assert.equal(isAuthorized('Bearer s3cret-value', 's3cret-value'), false);
    assert.equal(isAuthorized('s3cret-valu', 's3cret-value'), false);
    assert.equal(isAuthorized(undefined, 's3cret-value'), false);
  });
  test('an empty secret authorizes nothing', () => {
    assert.equal(isAuthorized('', ''), false);
  });
});

describe('parseWebhookBody', () => {
  test('reads the event fields', () => {
    assert.deepEqual(
      parseWebhookBody({
        api_version: '1.0',
        event: {
          type: 'CANCELLATION',
          app_user_id: UID,
          product_id: 'coins_500:buy',
          transaction_id: 'T1',
          cancel_reason: 'CUSTOMER_SUPPORT',
        },
      }),
      {
        type: 'CANCELLATION',
        appUserId: UID,
        productId: 'coins_500:buy',
        transactionId: 'T1',
        cancelReason: 'CUSTOMER_SUPPORT',
      },
    );
  });
  test('rejects a body without an event type', () => {
    for (const b of [null, 'x', {}, { event: null }, { event: {} }, { event: { type: '' } }]) {
      assert.equal(parseWebhookBody(b), null);
    }
  });
});

describe('planWebhook', () => {
  test('purchases grant the product contents under the transaction id', () => {
    for (const type of ['INITIAL_PURCHASE', 'NON_RENEWING_PURCHASE', 'RENEWAL']) {
      assert.deepEqual(planWebhook(ev({ type })), {
        kind: 'grant',
        uid: UID,
        docId: 'GPA.1234-5678-9012-34567',
        grant: { productId: 'coins_500', coins: 500, hints: 0, extraPunches: 0, removeAds: false },
        refund: false,
      });
    }
  });
  test('the store suffix after ":" is dropped', () => {
    const plan = planWebhook(ev({ productId: 'starter_pack:buy' }));
    assert.equal(plan.kind, 'grant');
    if (plan.kind === 'grant') {
      assert.deepEqual(plan.grant, {
        productId: 'starter_pack',
        coins: 1500,
        hints: 10,
        extraPunches: 5,
        removeAds: false,
      });
    }
  });
  test('Remove Ads grants the flag', () => {
    const plan = planWebhook(ev({ productId: 'remove_ads' }));
    assert.equal(plan.kind === 'grant' && plan.grant.removeAds, true);
  });
  test('refunds write a negative grant beside the purchase', () => {
    const expected = {
      kind: 'grant',
      uid: UID,
      docId: 'refund_GPA.1234-5678-9012-34567',
      grant: { productId: 'coins_1500', coins: -1500, hints: 0, extraPunches: 0, removeAds: false },
      refund: true,
    };
    assert.deepEqual(planWebhook(ev({ type: 'REFUND', productId: 'coins_1500' })), expected);
    assert.deepEqual(
      planWebhook(
        ev({ type: 'CANCELLATION', cancelReason: 'CUSTOMER_SUPPORT', productId: 'coins_1500' }),
      ),
      expected,
    );
  });
  test('a refund of an entitlement-only product writes nothing', () => {
    assert.equal(planWebhook(ev({ type: 'REFUND', productId: 'remove_ads' })).kind, 'ignore');
  });
  test('TRANSFER never re-grants', () => {
    assert.deepEqual(planWebhook(ev({ type: 'TRANSFER' })), {
      kind: 'ignore',
      reason: 'transfer_never_regrants',
    });
  });
  test('entitlement events write nothing', () => {
    for (const type of ['PRODUCT_CHANGE', 'EXPIRATION', 'TEST', 'BILLING_ISSUE']) {
      assert.equal(planWebhook(ev({ type })).kind, 'ignore', type);
    }
    assert.equal(
      planWebhook(ev({ type: 'CANCELLATION', cancelReason: 'UNSUBSCRIBE' })).kind,
      'ignore',
    );
  });
  test('subscriptions carry no grant', () => {
    assert.deepEqual(planWebhook(ev({ productId: 'vip_monthly:monthly' })), {
      kind: 'ignore',
      reason: 'entitlement_only_product',
    });
  });
  test('guests, bad ids and unknown products are ignored', () => {
    assert.equal(planWebhook(ev({ appUserId: '$RCAnonymousID:abc' })).kind, 'ignore');
    assert.equal(planWebhook(ev({ appUserId: null })).kind, 'ignore');
    assert.equal(planWebhook(ev({ appUserId: 'a/b' })).kind, 'ignore');
    assert.equal(planWebhook(ev({ transactionId: null })).kind, 'ignore');
    assert.equal(planWebhook(ev({ transactionId: 'a/b' })).kind, 'ignore');
    assert.equal(planWebhook(ev({ productId: 'coins_999' })).kind, 'ignore');
  });
});

describe('ids and products', () => {
  test('document id checks', () => {
    assert.equal(isFirebaseUid(UID), true);
    assert.equal(isFirebaseUid(''), false);
    assert.equal(isTransactionId('__x__'), false);
    assert.equal(isTransactionId('..'), false);
    assert.equal(isTransactionId('x'.repeat(201)), false);
  });
  test('product table', () => {
    assert.equal(baseProductId('vip_weekly:weekly'), 'vip_weekly');
    assert.equal(findProduct('coins_4000')?.grant.coins, 4000);
    assert.equal(findProduct('nope'), null);
    assert.equal(findProduct('toString'), null);
    assert.equal(hasGrant(PRODUCTS.vip_weekly), false);
    assert.equal(hasGrant(PRODUCTS.coins_500), true);
    assert.deepEqual(PRODUCTS.starter_pack.skins, ['aurora']);
  });
});
