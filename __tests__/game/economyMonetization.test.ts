import {
  addClamped,
  BUNDLES,
  ECONOMY,
  extraPunchSource,
  freeCoinsReward,
  vipDailyReward,
} from '@/config/economy';

describe('economy: Phase 4 values (spec §13)', () => {
  test('bundles: 3 hints for 60, 3 Extra Punches for 100', () => {
    expect(BUNDLES.hints3).toEqual({ price: 60, reward: { coins: 0, hints: 3, extraPunches: 0 } });
    expect(BUNDLES.extraPunches3).toEqual({
      price: 100,
      reward: { coins: 0, hints: 0, extraPunches: 3 },
    });
  });

  test('ad and VIP rewards', () => {
    expect(freeCoinsReward()).toEqual({ coins: 50, hints: 0, extraPunches: 0 });
    expect(vipDailyReward()).toEqual({ coins: 100, hints: 3, extraPunches: 0 });
    expect(ECONOMY.freeCoinsAdCooldownSec).toBe(300);
    expect(ECONOMY.freeCoinsAdDailyMax).toBe(5);
  });

  test('VIP Extra Punch: free first, the per-level limit still wins', () => {
    const broke = { coins: 0, stock: 0 };
    expect(extraPunchSource(broke, 0, true)).toBe('vip');
    expect(extraPunchSource(broke, 1, true)).toBe('insufficient');
    expect(extraPunchSource({ coins: 40, stock: 0 }, 1, true)).toBe('coins');
    expect(extraPunchSource(broke, 2, true)).toBe('limit');
    expect(extraPunchSource(broke, 0)).toBe('insufficient');
  });

  test('balances never go below 0', () => {
    expect(addClamped(100, -1500)).toBe(0);
    expect(addClamped(100, 500)).toBe(600);
  });
});
