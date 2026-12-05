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

/** Where an Extra Punch comes from: VIP's free one per level first, then stock, then coins. */
export type ExtraPunchSource = PowerUpSource | 'vip' | 'limit';

export function powerUpSource(wallet: Wallet, price: number): PowerUpSource {
  if (wallet.stock > 0) return 'stock';
  if (wallet.coins >= price) return 'coins';
  return 'insufficient';
}

/**
 * Extra Punch: at most `extraPunchesPerLevelMax` per level; a VIP's first
 * `vipFreeExtraPunchPerLevel` of a level are free; then stock, then 40 coins.
 */
export function extraPunchSource(
  wallet: Wallet,
  usedThisLevel: number,
  vip = false,
): ExtraPunchSource {
  if (usedThisLevel >= ECONOMY.extraPunchesPerLevelMax) return 'limit';
  if (vip && usedThisLevel < ECONOMY.vipFreeExtraPunchPerLevel) return 'vip';
  return powerUpSource(wallet, ECONOMY.extraPunchCost);
}

/** Hint: one from stock, otherwise 25 coins. */
export const hintSource = (wallet: Wallet): PowerUpSource =>
  powerUpSource(wallet, ECONOMY.hintCost);

/** A bundle of consumables granted at once (gifts, chests, chapter rewards). */
export interface Reward {
  coins: number;
  hints: number;
  extraPunches: number;
}

export const EMPTY_REWARD: Reward = { coins: 0, hints: 0, extraPunches: 0 };

const toReward = (r: Partial<Reward>): Reward => ({ ...EMPTY_REWARD, ...r });

/** Streak bonus on top of the daily puzzle's coins: 2 per streak day, capped at 20. */
export const streakBonus = (streak: number): number =>
  Math.min(Math.max(0, Math.floor(streak)) * ECONOMY.streakBonusPerDay, ECONOMY.streakBonusCap);

/** Coins for the scored daily puzzle, given the streak including today. */
export const dailyCoins = (streak: number): number => ECONOMY.dailyCoins + streakBonus(streak);

/** Every this-many consecutive daily days the daily puzzle also opens a chest. */
export const STREAK_CHEST_EVERY = 7;
export const STREAK_CHEST: Reward = { coins: 100, hints: 2, extraPunches: 1 };

/** The chest earned by reaching `streak` (days 7, 14, 21, …), otherwise null. */
export const streakChest = (streak: number): Reward | null =>
  streak > 0 && streak % STREAK_CHEST_EVERY === 0 ? STREAK_CHEST : null;

/** Days of daily puzzles still needed for the next chest (7 right after a chest or at 0). */
export const daysToNextChest = (streak: number): number =>
  STREAK_CHEST_EVERY - (Math.max(0, Math.floor(streak)) % STREAK_CHEST_EVERY);

export const GIFT_CYCLE_LENGTH = ECONOMY.dailyGiftCycle.length;

/** Wraps any stored index onto the 7-day gift cycle. */
export const normaliseGiftIndex = (index: number): number =>
  ((Math.floor(index) % GIFT_CYCLE_LENGTH) + GIFT_CYCLE_LENGTH) % GIFT_CYCLE_LENGTH;

/** The daily gift for cycle position `index` (0 = day 1 … 6 = day 7). */
export const giftReward = (index: number): Reward =>
  toReward(ECONOMY.dailyGiftCycle[normaliseGiftIndex(index)] ?? {});

/** The cycle position after claiming `index` (day 7 wraps to day 1). */
export const nextGiftIndex = (index: number): number => normaliseGiftIndex(index + 1);

/** Coins for completing a chapter's album (the chapter skin comes with it, see chapters.ts). */
export const albumChapterCoins = (): number => ECONOMY.albumChapterReward.coins;

/** Why a coin unlock was refused. */
export type UnlockRefusal = 'owned' | 'notForSale' | 'insufficient';

export type UnlockCheck = { ok: true; price: number } | { ok: false; reason: UnlockRefusal };

/**
 * Whether an item can be bought with coins right now. Pass `price: null` for items that are not
 * sold for coins (Starter Pack or VIP items). Owned items are never charged again.
 */
export function coinUnlockCheck(input: {
  price: number | null;
  owned: boolean;
  coins: number;
}): UnlockCheck {
  if (input.owned) return { ok: false, reason: 'owned' };
  if (input.price === null) return { ok: false, reason: 'notForSale' };
  if (input.coins < input.price) return { ok: false, reason: 'insufficient' };
  return { ok: true, price: input.price };
}

/** A coins-only power-up bundle of the Shop (spec §12.6). */
export type BundleId = keyof typeof ECONOMY.bundles;

/** What one bundle costs and adds (3 of the item each). */
export const BUNDLES: Readonly<Record<BundleId, { price: number; reward: Reward }>> = {
  hints3: { price: ECONOMY.bundles.hints3, reward: toReward({ hints: 3 }) },
  extraPunches3: { price: ECONOMY.bundles.extraPunches3, reward: toReward({ extraPunches: 3 }) },
};

/** The rewarded "Free coins" ad's reward. */
export const freeCoinsReward = (): Reward => toReward({ coins: ECONOMY.freeCoinsAdReward });

/** VIP's daily claim: coins and hints, once per local date. */
export const vipDailyReward = (): Reward =>
  toReward({ coins: ECONOMY.vipDailyCoins, hints: ECONOMY.vipDailyHints });

/** Adds a (possibly negative, for refunds) change to a balance; never below 0. */
export const addClamped = (balance: number, delta: number): number =>
  Math.max(0, Math.floor(balance + delta));
