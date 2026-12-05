import {
  adMessageKey,
  bundlePrice,
  findStoreProduct,
  formatCountdown,
  freeCoinsView,
  isConsumable,
  periodKey,
  productButton,
  purchaseMessageKey,
  restoreMessageKey,
  showSignInPrompt,
} from '../../src/ui/shop/shopModel';
import type { StoreProduct } from '../../src/services/iap';

jest.mock('../../src/services/iap', () => ({}));
jest.mock('../../src/services/ads', () => ({}));

const coins500: StoreProduct = {
  id: 'coins_500',
  title: '500 coins',
  priceString: '$0.99',
  period: null,
};
const weekly: StoreProduct = {
  id: 'vip_weekly',
  title: 'VIP',
  priceString: '$1.99',
  period: 'P1W',
};

describe('result messages', () => {
  test('one toast per PurchaseResult reason', () => {
    expect(purchaseMessageKey({ ok: true })).toBe('shop.result.success');
    for (const reason of [
      'cancelled',
      'pending',
      'network',
      'alreadyOwned',
      'disabled',
      'unknown',
    ] as const) {
      expect(purchaseMessageKey({ ok: false, reason })).toBe(`shop.result.${reason}`);
    }
  });

  test('rewarded ads: no message on the reward, one per failure reason', () => {
    expect(adMessageKey({ ok: true })).toBeNull();
    expect(adMessageKey({ ok: false, reason: 'notReady' })).toBe('shop.ad.notReady');
    expect(adMessageKey({ ok: false, reason: 'noConsent' })).toBe('shop.ad.noConsent');
  });

  test('restore', () => {
    expect(restoreMessageKey({ ok: true })).toBe('shop.restoreDone');
    expect(restoreMessageKey({ ok: false })).toBe('shop.restoreFailed');
  });
});

describe('productButton', () => {
  const base = { iapStatus: 'ready' as const, productsStatus: 'ready' as const, owned: false };

  test('shows the store priceString and period', () => {
    expect(productButton({ ...base, product: coins500 })).toEqual({
      kind: 'price',
      price: '$0.99',
      period: null,
    });
    expect(productButton({ ...base, product: weekly })).toMatchObject({ period: 'P1W' });
  });

  test('owned wins over every other state', () => {
    expect(
      productButton({ ...base, iapStatus: 'disabled', product: undefined, owned: true }),
    ).toEqual({ kind: 'owned' });
  });

  test('disabled, load error and a missing product are unavailable; loading spins', () => {
    expect(productButton({ ...base, iapStatus: 'disabled', product: coins500 }).kind).toBe(
      'unavailable',
    );
    expect(productButton({ ...base, productsStatus: 'error', product: coins500 }).kind).toBe(
      'unavailable',
    );
    expect(productButton({ ...base, product: undefined }).kind).toBe('unavailable');
    expect(productButton({ ...base, product: { ...coins500, priceString: ' ' } }).kind).toBe(
      'unavailable',
    );
    expect(productButton({ ...base, productsStatus: 'loading', product: undefined }).kind).toBe(
      'loading',
    );
  });

  test('mock mode sells like ready', () => {
    expect(productButton({ ...base, iapStatus: 'mock', product: coins500 }).kind).toBe('price');
  });

  test('findStoreProduct and periodKey', () => {
    expect(findStoreProduct([coins500, weekly], 'vip_weekly')).toBe(weekly);
    expect(findStoreProduct([coins500], 'vip_monthly')).toBeUndefined();
    expect(periodKey('P1W')).toBe('shop.pricePerWeek');
    expect(periodKey('P1M')).toBe('shop.pricePerMonth');
    expect(periodKey(null)).toBeNull();
  });
});

describe('freeCoinsView', () => {
  const now = 1_000_000;

  test('ready only with an ad loaded', () => {
    const availability = { ready: true, nextAt: null, leftToday: 5 };
    expect(freeCoinsView(availability, true, false, now)).toEqual({ kind: 'ready', leftToday: 5 });
    expect(freeCoinsView(availability, false, false, now)).toEqual({
      kind: 'adLoading',
      leftToday: 5,
    });
  });

  test('cooldown counts down to nextAt', () => {
    expect(
      freeCoinsView({ ready: false, nextAt: now + 90_000, leftToday: 3 }, true, false, now),
    ).toEqual({ kind: 'cooldown', leftToday: 3, remainingMs: 90_000 });
  });

  test('the daily limit wins over a cooldown; busy wins over everything', () => {
    expect(
      freeCoinsView({ ready: false, nextAt: now + 90_000, leftToday: 0 }, true, false, now),
    ).toEqual({ kind: 'limit' });
    expect(freeCoinsView({ ready: true, nextAt: null, leftToday: 5 }, true, true, now)).toEqual({
      kind: 'busy',
    });
  });
});

describe('formatCountdown', () => {
  test('M:SS under an hour, H:MM:SS from an hour, rounded up, never negative', () => {
    expect(formatCountdown(300_000)).toBe('5:00');
    expect(formatCountdown(61_001)).toBe('1:02');
    expect(formatCountdown(72 * 3600 * 1000 - 1)).toBe('72:00:00');
    expect(formatCountdown(72 * 3600 * 1000 - 1000)).toBe('71:59:59');
    expect(formatCountdown(3_600_000)).toBe('1:00:00');
    expect(formatCountdown(-5)).toBe('0:00');
  });
});

describe('misc', () => {
  test('bundle prices come from the economy', () => {
    expect(bundlePrice('hints3')).toBe(60);
    expect(bundlePrice('extraPunches3')).toBe(100);
  });

  test('only coin packs are consumables', () => {
    expect(isConsumable('coins_1500')).toBe(true);
    expect(isConsumable('starter_pack')).toBe(false);
    expect(isConsumable('vip_monthly')).toBe(false);
  });

  test('the sign-in prompt is for guests with a nudge (and stays while signing in)', () => {
    expect(showSignInPrompt(true, 'guest')).toBe(true);
    expect(showSignInPrompt(true, 'signingIn')).toBe(true);
    expect(showSignInPrompt(true, 'signedIn')).toBe(false);
    expect(showSignInPrompt(true, 'disabled')).toBe(false);
    expect(showSignInPrompt(false, 'guest')).toBe(false);
  });
});
