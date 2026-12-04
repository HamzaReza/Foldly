/**
 * Player progress (spec §19), pure. Every function takes a state and returns the next one, so a
 * spend and its grant always land in one store update. Fields of §19 that belong to later phases
 * (VIP daily claim, Starter Pack timer, ads, notifications, review) are added by a version bump in
 * `migrations.ts` when their phase lands.
 */
import {
  coinUnlockCheck,
  dailyCoins,
  ECONOMY,
  extraPunchSource,
  giftReward,
  hintSource,
  nextGiftIndex,
  normaliseGiftIndex,
  streakChest,
  winReward,
  type PowerUpSource,
  type Reward,
  type UnlockRefusal,
} from '@/config/economy';
import { albumChapterReward, pendingAlbumChapters, type AlbumChapterReward } from '@/game/chapters';
import { isDailyScorable, nextStreak, pruneDailyHistory, type DailyRecord } from '@/game/dailySeed';
import {
  DEFAULT_HOLE_SHAPE_ID,
  holeShapeCoinPrice,
  isHoleShapeUsable,
  type HoleShapeId,
} from '@/render/holeShapes';
import {
  DEFAULT_SKIN_ID,
  isSkinId,
  isSkinUsable,
  SKINS,
  skinCoinPrice,
  type SkinId,
} from '@/render/skins';
import { localDateKey } from '@/utils/date';
import type { Stars } from '@shared/fold';

export const PROGRESS_VERSION = 3;

export interface Entitlements {
  noAds: boolean;
  vip: boolean;
}

export interface ProgressState {
  schemaVersion: number;
  /** Local date of the first launch, YYYY-MM-DD. */
  installDate: string;
  lastOpenAt: number;
  lastSeenAt: number;
  sessionCount: number;
  /** Next level to play. */
  level: number;
  stars: Record<number, Stars>;
  /** Solved levels with an album card. */
  album: Record<number, true>;
  /** Chapters whose completed album has paid its reward (each pays once). */
  albumRewards: number[];
  coins: number;
  hints: number;
  extraPunches: number;
  /** Consecutive local days with a scored daily, as of `lastDailyDate`. */
  streak: number;
  bestStreak: number;
  /** Date key of the last scored daily. */
  lastDailyDate: string | null;
  /** Scored dailies by date key (newest 400 days). */
  dailyHistory: Record<string, DailyRecord>;
  /** Position in the 7-day gift cycle of the next gift (0 = day 1). */
  giftDayIndex: number;
  /** Date key of the last claimed gift. */
  lastGiftDate: string | null;
  ownedSkins: string[];
  activeSkin: string;
  ownedShapes: string[];
  activeShape: string;
  /** From the store's customer info (Phase 4); VIP makes the Gold skin usable. */
  entitlements: Entitlements;
  /** Guided levels 1–5 completed. */
  tutorialDone: boolean;
  /** Store transactions already granted on this account (Phase 4 fills it; synced, spec §20.3). */
  processedTransactions: string[];
}

export function createDefaultProgress(now: number): ProgressState {
  return {
    schemaVersion: PROGRESS_VERSION,
    installDate: localDateKey(now),
    lastOpenAt: now,
    lastSeenAt: now,
    sessionCount: 0,
    level: 1,
    stars: {},
    album: {},
    albumRewards: [],
    coins: ECONOMY.startCoins,
    hints: ECONOMY.startHints,
    extraPunches: ECONOMY.startExtraPunches,
    streak: 0,
    bestStreak: 0,
    lastDailyDate: null,
    dailyHistory: {},
    giftDayIndex: 0,
    lastGiftDate: null,
    ownedSkins: [DEFAULT_SKIN_ID],
    activeSkin: DEFAULT_SKIN_ID,
    ownedShapes: [DEFAULT_HOLE_SHAPE_ID],
    activeShape: DEFAULT_HOLE_SHAPE_ID,
    entitlements: { noAds: false, vip: false },
    tutorialDone: false,
    processedTransactions: [],
  };
}

export const touchOpen = (state: ProgressState, now: number): ProgressState => ({
  ...state,
  sessionCount: state.sessionCount + 1,
  lastOpenAt: now,
  lastSeenAt: now,
});

/** Adds a bundle of consumables. */
export const grantReward = (state: ProgressState, reward: Reward): ProgressState => ({
  ...state,
  coins: state.coins + reward.coins,
  hints: state.hints + reward.hints,
  extraPunches: state.extraPunches + reward.extraPunches,
});

/**
 * Pays every completed-but-unrewarded chapter album: coins, plus the chapter skin when not owned.
 * Idempotent (each chapter is recorded in `albumRewards`), so it is safe after any album change.
 */
export function grantAlbumRewards(state: ProgressState): {
  state: ProgressState;
  rewards: AlbumChapterReward[];
} {
  const chapters = pendingAlbumChapters(state.album, state.albumRewards);
  if (chapters.length === 0) return { state, rewards: [] };
  let next = state;
  const rewards: AlbumChapterReward[] = [];
  for (const chapter of chapters) {
    const reward = albumChapterReward(chapter, next.ownedSkins);
    rewards.push(reward);
    next = {
      ...next,
      coins: next.coins + reward.coins,
      ownedSkins: reward.skin === null ? next.ownedSkins : [...next.ownedSkins, reward.skin],
      albumRewards: [...next.albumRewards, chapter],
    };
  }
  return { state: next, rewards };
}

export interface WinInput {
  level: number;
  stars: Stars;
  hard: boolean;
}

export interface WinOutcome {
  state: ProgressState;
  /** Coins for the win itself (album rewards are listed separately). */
  coins: number;
  /** Best stars before this win (undefined on the first win). */
  previousStars: Stars | undefined;
  /** Chapter albums this win completed (usually none). */
  albumRewards: AlbumChapterReward[];
}

/** Stars (best kept), album card, coins, album rewards and the next level, in one update. */
export function applyWin(state: ProgressState, win: WinInput): WinOutcome {
  const previousStars = state.stars[win.level];
  const coins = winReward(previousStars, win.stars, win.hard);
  const best = (
    previousStars === undefined ? win.stars : Math.max(previousStars, win.stars)
  ) as Stars;
  const won: ProgressState = {
    ...state,
    stars: { ...state.stars, [win.level]: best },
    album: { ...state.album, [win.level]: true },
    coins: state.coins + coins,
    level: Math.max(state.level, win.level + 1),
    tutorialDone: state.tutorialDone || win.level >= 5,
  };
  const album = grantAlbumRewards(won);
  return { previousStars, coins, state: album.state, albumRewards: album.rewards };
}

export interface DailyWinInput {
  /** The date the daily level was built for (not the clock at the win). */
  dateKey: string;
  actions: number;
  stars: Stars;
  /**
   * The attempt's replay is longer than the leaderboard accepts (`MAX_REPLAY_ACTIONS`): it is
   * played out as unscored practice instead of a local score the server would reject.
   */
  overLimit?: boolean;
}

export interface DailyOutcome {
  state: ProgressState;
  /** False for practice (already scored that date, or an earlier date than the last scored). */
  scored: boolean;
  coins: number;
  /** The streak after this win (unchanged for practice). */
  streak: number;
  /** The day-7 chest, when this win reached a multiple of 7. */
  chest: Reward | null;
}

/** Scores the first daily win of a date: history, streak, coins and the chest, in one update. */
export function applyDailyWin(state: ProgressState, win: DailyWinInput): DailyOutcome {
  if (win.overLimit === true || !isDailyScorable(state, win.dateKey)) {
    return { state, scored: false, coins: 0, streak: state.streak, chest: null };
  }
  const streak = nextStreak(state, win.dateKey);
  const coins = dailyCoins(streak);
  const chest = streakChest(streak);
  let next: ProgressState = {
    ...state,
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    lastDailyDate: win.dateKey,
    dailyHistory: pruneDailyHistory({
      ...state.dailyHistory,
      [win.dateKey]: { actions: win.actions, stars: win.stars, verified: false },
    }),
    coins: state.coins + coins,
  };
  if (chest !== null) next = grantReward(next, chest);
  return { state: next, scored: true, coins, streak, chest };
}

/**
 * The server accepted the daily of `dateKey` (spec §20.5): its history entry becomes verified.
 * Unchanged (same reference) when there is no entry or it is already verified.
 */
export function markDailyVerified(state: ProgressState, dateKey: string): ProgressState {
  const record = state.dailyHistory[dateKey];
  if (record === undefined || record.verified) return state;
  return {
    ...state,
    dailyHistory: { ...state.dailyHistory, [dateKey]: { ...record, verified: true } },
  };
}

/** The daily gift can be claimed once per local date, and never on a date before the last claim. */
export const canClaimGift = (state: ProgressState, today: string): boolean =>
  state.lastGiftDate === null || today > state.lastGiftDate;

export interface GiftOutcome {
  state: ProgressState;
  reward: Reward;
  /** Cycle position that was claimed (0 = day 1 … 6 = day 7). */
  dayIndex: number;
}

/** Claims today's gift and moves the cycle on (day 7 wraps to day 1); null when not claimable. */
export function claimGift(state: ProgressState, today: string): GiftOutcome | null {
  if (!canClaimGift(state, today)) return null;
  const dayIndex = normaliseGiftIndex(state.giftDayIndex);
  const reward = giftReward(dayIndex);
  return {
    dayIndex,
    reward,
    state: {
      ...grantReward(state, reward),
      giftDayIndex: nextGiftIndex(dayIndex),
      lastGiftDate: today,
    },
  };
}

export type UnlockOutcome =
  { ok: true; state: ProgressState; price: number } | { ok: false; reason: UnlockRefusal };

/**
 * Buys a skin with coins. It checks eligibility itself (never only the button): refused when
 * already owned (or free), not sold for coins (Starter Pack, VIP), or unaffordable.
 */
export function unlockSkin(state: ProgressState, id: SkinId): UnlockOutcome {
  const check = coinUnlockCheck({
    price: skinCoinPrice(id),
    owned: SKINS[id].unlock.kind === 'free' || state.ownedSkins.includes(id),
    coins: state.coins,
  });
  if (!check.ok) return check;
  return {
    ok: true,
    price: check.price,
    state: { ...state, coins: state.coins - check.price, ownedSkins: [...state.ownedSkins, id] },
  };
}

/** Buys a hole shape with coins; same rules as `unlockSkin`. */
export function unlockShape(state: ProgressState, id: HoleShapeId): UnlockOutcome {
  const check = coinUnlockCheck({
    price: holeShapeCoinPrice(id),
    owned: isHoleShapeUsable(id, state.ownedShapes),
    coins: state.coins,
  });
  if (!check.ok) return check;
  return {
    ok: true,
    price: check.price,
    state: { ...state, coins: state.coins - check.price, ownedShapes: [...state.ownedShapes, id] },
  };
}

/** Makes a usable skin active; null (no change) when the player may not use it. */
export const activateSkin = (state: ProgressState, id: SkinId): ProgressState | null =>
  isSkinUsable(id, state.ownedSkins, state.entitlements.vip) ? { ...state, activeSkin: id } : null;

/** Makes an owned hole shape active; null when not owned. */
export const activateShape = (state: ProgressState, id: HoleShapeId): ProgressState | null =>
  isHoleShapeUsable(id, state.ownedShapes) ? { ...state, activeShape: id } : null;

/**
 * Reset progress (Settings, double confirmed): back to a new player's state, keeping the install
 * date, session count, entitlements and anything bought with money (the Starter Pack skin).
 */
export function resetProgress(state: ProgressState, now: number): ProgressState {
  const fresh = createDefaultProgress(now);
  const purchased = state.ownedSkins.filter(
    (id) => isSkinId(id) && SKINS[id].unlock.kind === 'starterPack',
  );
  return {
    ...fresh,
    installDate: state.installDate,
    sessionCount: state.sessionCount,
    lastOpenAt: state.lastOpenAt,
    entitlements: state.entitlements,
    ownedSkins: [...fresh.ownedSkins, ...purchased],
  };
}

export interface SpendOutcome {
  state: ProgressState;
  source: Exclude<PowerUpSource, 'insufficient'>;
}

/** Takes one hint from stock, otherwise its coin price; null when neither is available. */
export function spendHint(state: ProgressState): SpendOutcome | null {
  const source = hintSource({ coins: state.coins, stock: state.hints });
  if (source === 'stock') return { source, state: { ...state, hints: state.hints - 1 } };
  if (source === 'coins')
    return { source, state: { ...state, coins: state.coins - ECONOMY.hintCost } };
  return null;
}

export type ExtraPunchSpend = SpendOutcome | 'limit' | 'insufficient';

/** Extra Punch: the per-level limit, then stock, then coins (spec §6). */
export function spendExtraPunch(state: ProgressState, usedThisLevel: number): ExtraPunchSpend {
  const source = extraPunchSource({ coins: state.coins, stock: state.extraPunches }, usedThisLevel);
  if (source === 'limit' || source === 'insufficient') return source;
  if (source === 'stock')
    return { source, state: { ...state, extraPunches: state.extraPunches - 1 } };
  return { source, state: { ...state, coins: state.coins - ECONOMY.extraPunchCost } };
}
