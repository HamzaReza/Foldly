import type { Stars } from '@shared/fold';

/** Every economy value (spec §13). All economy math below is pure. */
export const ECONOMY = {
  startCoins: 100,
  startHints: 3,
  startExtraPunches: 1,
  hintCost: 25,
  extraPunchCost: 40,
  extraPunchesPerLevelMax: 2,
  bundles: { hints3: 60, extraPunches3: 100 },
  winBase: 10,
  winBonus2Star: 3,
  winBonus3Star: 6,
  hardLevelMultiplier: 2,
  dailyCoins: 40,
  streakBonusPerDay: 2,
  streakBonusCap: 20,
  albumChapterReward: { coins: 100 },
  dailyGiftCycle: [
    { coins: 20 },
    { hints: 1 },
    { coins: 30 },
    { extraPunches: 1 },
    { coins: 50 },
    { hints: 2 },
    { coins: 150, hints: 3, extraPunches: 3 },
  ],
  vipDailyCoins: 100,
  vipDailyHints: 3,
  vipFreeExtraPunchPerLevel: 1,
  freeCoinsAdReward: 50,
  freeCoinsAdCooldownSec: 300,
  freeCoinsAdDailyMax: 5,
  skinPrices: { kraft: 300, washi: 400, blueprint: 500, pastel: 700, sunset: 1000 },
  holeShapePrices: { star: 200, heart: 300, flower: 400, diamond: 500 },
} as const;

/** Coins for winning a level with `stars` (hard levels pay double). */
export function winCoins(stars: Stars, hard: boolean): number {
  const bonus = stars === 3 ? ECONOMY.winBonus3Star : stars === 2 ? ECONOMY.winBonus2Star : 0;
  return (ECONOMY.winBase + bonus) * (hard ? ECONOMY.hardLevelMultiplier : 1);
}

/**
 * Coins for a win given the best stars already earned on that level. The first win pays in full;
 * a replay pays only the difference when it improves the stars, so replays cannot farm coins.
 */
export function winReward(previous: Stars | undefined, stars: Stars, hard: boolean): number {
  if (previous === undefined) return winCoins(stars, hard);
  return Math.max(0, winCoins(stars, hard) - winCoins(previous, hard));
}

export interface Wallet {
  coins: number;
  /** Owned stock of the item being bought. */
  stock: number;
}

/** Where a power-up comes from: owned stock first, then coins. */
export type PowerUpSource = 'stock' | 'coins' | 'insufficient';

export function powerUpSource(wallet: Wallet, price: number): PowerUpSource {
  if (wallet.stock > 0) return 'stock';
  if (wallet.coins >= price) return 'coins';
  return 'insufficient';
}

/** Extra Punch: at most `extraPunchesPerLevelMax` per level, then stock, then 40 coins. */
export function extraPunchSource(wallet: Wallet, usedThisLevel: number): PowerUpSource | 'limit' {
  if (usedThisLevel >= ECONOMY.extraPunchesPerLevelMax) return 'limit';
  return powerUpSource(wallet, ECONOMY.extraPunchCost);
}

/** Hint: one from stock, otherwise 25 coins. */
export const hintSource = (wallet: Wallet): PowerUpSource =>
  powerUpSource(wallet, ECONOMY.hintCost);
