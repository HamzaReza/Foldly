/**
 * Player progress (spec §19), pure. Every function takes a state and returns the next one, so a
 * spend and its grant always land in one store update. Fields of §19 that belong to later phases
 * (notifications, review) are added by a version bump in `migrations.ts` when their phase lands.
 *
 * Phase 4 (monetization) fields — VIP daily claim, Starter Pack offer, free-coins ad counters and
 * the sign-in nudge — stay on this device: the cloud save (`toCloudSave`) picks its fields one by
 * one and never carries them.
 */
import {
  addClamped,
  BUNDLES,
  coinUnlockCheck,
  dailyCoins,
  ECONOMY,
  freeCoinsReward,
  vipDailyReward,
  type BundleId,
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
import { localDateKey, msUntilNextLocalMidnight } from '@/utils/date';
import type { Stars } from '@shared/fold';
import { PRODUCTS, type ProductId } from '@shared/products';

export const PROGRESS_VERSION = 4;

/** Store transactions remembered on the device (spec §14). */
export const PROCESSED_TRANSACTIONS_KEPT = 200;

/** How long the Starter Pack offer stays up once it started (spec §12.1). */
export const STARTER_PACK_OFFER_MS = 72 * 3_600_000;

/** The offer starts once this level has been won. */
export const STARTER_PACK_AFTER_LEVEL = 8;

/** The "Free coins" rewarded ad's counters (device-local). */
export interface FreeCoinsState {
  /** Claims on `date`. */
  claimsToday: number;
  /** Local date key of the counted claims. */
  date: string | null;
  /** When the last claim was made (ms, 0 = never). */
  lastAt: number;
}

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
  /** Store transactions and grant ids already applied (newest last, last 200; synced, spec §20.3). */
  processedTransactions: string[];
  /** Date key of the last VIP daily claim (device-local). */
  lastVipClaimDate: string | null;
  /** The 72-hour Starter Pack offer; `startedAt` is set once, after level 8 (device-local). */
  starterPackOffer: { startedAt: number | null };
  /** The Starter Pack was bought (device-local; owning the Aurora skin implies it too). */
  starterPackPurchased: boolean;
  /** Free-coins ad counters: 5 per local day, 300 s apart (device-local). */
  freeCoins: FreeCoinsState;
  /** A guest bought something consumable: the Shop shows the sign-in prompt (device-local). */
  signInNudge: boolean;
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
    lastVipClaimDate: null,
    starterPackOffer: { startedAt: null },
    starterPackPurchased: false,
    freeCoins: { claimsToday: 0, date: null, lastAt: 0 },
    signInNudge: false,
  };
}

/** A cold launch; also starts the Starter Pack offer for a player already past level 8. */
export const touchOpen = (state: ProgressState, now: number): ProgressState =>
  startStarterPackOffer(
    { ...state, sessionCount: state.sessionCount + 1, lastOpenAt: now, lastSeenAt: now },
    now,
  );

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
  /** The clock at the win; starts the Starter Pack offer (the store fills it in). */
  now?: number;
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
  const next = win.now === undefined ? album.state : startStarterPackOffer(album.state, win.now);
  return { previousStars, coins, state: next, albumRewards: album.rewards };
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
    // Purchases and once-only claims survive a reset, so nothing is granted or offered twice.
    processedTransactions: state.processedTransactions,
    lastVipClaimDate: state.lastVipClaimDate,
    starterPackOffer: state.starterPackOffer,
    starterPackPurchased: state.starterPackPurchased,
    freeCoins: state.freeCoins,
    signInNudge: state.signInNudge,
  };
}

export interface SpendOutcome {
  state: ProgressState;
  /** `vip`: VIP's free Extra Punch of the level (nothing was charged). */
  source: Exclude<PowerUpSource, 'insufficient'> | 'vip';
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

/** Extra Punch: the per-level limit, then VIP's free one, then stock, then coins (spec §6, §13). */
export function spendExtraPunch(state: ProgressState, usedThisLevel: number): ExtraPunchSpend {
  const source = extraPunchSource(
    { coins: state.coins, stock: state.extraPunches },
    usedThisLevel,
    state.entitlements.vip,
  );
  if (source === 'limit' || source === 'insufficient') return source;
  if (source === 'vip') return { source, state };
  if (source === 'stock')
    return { source, state: { ...state, extraPunches: state.extraPunches - 1 } };
  return { source, state: { ...state, coins: state.coins - ECONOMY.extraPunchCost } };
}

// ---------------------------------------------------------------------------------------------
// Phase 4: monetization (spec §12.6, §13, §14)

/** Buys a coins-only bundle (3 hints for 60, 3 Extra Punches for 100); null when unaffordable. */
export function buyBundle(state: ProgressState, bundle: BundleId): SpendOutcome | null {
  const { price, reward } = BUNDLES[bundle];
  if (state.coins < price) return null;
  return { source: 'coins', state: grantReward({ ...state, coins: state.coins - price }, reward) };
}

/** Free-coins ad claims counted today (0 once the local date changed). */
const claimsOn = (free: FreeCoinsState, today: string): number =>
  free.date === today ? free.claimsToday : 0;

export interface FreeCoinsAvailability {
  ready: boolean;
  /** When it becomes ready (cooldown end, or the next local midnight), null when ready. */
  nextAt: number | null;
  leftToday: number;
}

/** Whether the "Free coins" ad may be claimed now: 300 s apart, at most 5 per local day. */
export function freeCoinsAvailability(
  state: Pick<ProgressState, 'freeCoins'>,
  now: number,
): FreeCoinsAvailability {
  const free = state.freeCoins;
  const leftToday = Math.max(0, ECONOMY.freeCoinsAdDailyMax - claimsOn(free, localDateKey(now)));
  const cooldownMs = ECONOMY.freeCoinsAdCooldownSec * 1000;
  // A clock set back never locks the button for longer than one cooldown.
  const cooldownEnd = free.lastAt > 0 ? Math.min(free.lastAt, now) + cooldownMs : 0;
  if (leftToday === 0) {
    return {
      ready: false,
      leftToday,
      nextAt: Math.max(now + msUntilNextLocalMidnight(now), cooldownEnd),
    };
  }
  if (now < cooldownEnd) return { ready: false, leftToday, nextAt: cooldownEnd };
  return { ready: true, leftToday, nextAt: null };
}

/** Grants the free-coins ad reward and counts it; null on cooldown or over the daily cap. */
export function claimFreeCoinsAd(
  state: ProgressState,
  now: number,
): { state: ProgressState; reward: Reward } | null {
  if (!freeCoinsAvailability(state, now).ready) return null;
  const today = localDateKey(now);
  const reward = freeCoinsReward();
  return {
    reward,
    state: {
      ...grantReward(state, reward),
      freeCoins: { claimsToday: claimsOn(state.freeCoins, today) + 1, date: today, lastAt: now },
    },
  };
}

/**
 * Skips a stuck level (rewarded ad): the next level opens, with no stars, no coins and no album
 * card. Unchanged when the level is not the frontier or earlier (never skips ahead).
 */
export function skipLevel(state: ProgressState, level: number): ProgressState {
  if (!Number.isInteger(level) || level < 1 || level > state.level) return state;
  return {
    ...state,
    level: Math.max(state.level, level + 1),
    tutorialDone: state.tutorialDone || level >= 5,
  };
}

/** VIP's daily coins and hints are claimable once per local date while VIP is active. */
export const canClaimVipDaily = (
  state: Pick<ProgressState, 'entitlements' | 'lastVipClaimDate'>,
  today: string,
): boolean =>
  state.entitlements.vip && (state.lastVipClaimDate === null || today > state.lastVipClaimDate);

export function claimVipDaily(
  state: ProgressState,
  today: string,
): { state: ProgressState; reward: Reward } | null {
  if (!canClaimVipDaily(state, today)) return null;
  const reward = vipDailyReward();
  return { reward, state: { ...grantReward(state, reward), lastVipClaimDate: today } };
}

/** What the Starter Pack offer reads (`ownedSkins` optional: owning Aurora means it was bought). */
export type StarterPackFields = Pick<ProgressState, 'starterPackOffer' | 'starterPackPurchased'> & {
  level?: number;
  ownedSkins?: readonly string[];
};

const starterPackBought = (state: StarterPackFields): boolean =>
  state.starterPackPurchased ||
  (state.ownedSkins ?? []).some((id) => PRODUCTS.starter_pack.skins.includes(id));

/** Starts the 72-hour offer once level 8 is won (once ever; never after a purchase). */
export function startStarterPackOffer(state: ProgressState, now: number): ProgressState {
  if (state.starterPackOffer.startedAt !== null) return state;
  if (state.level <= STARTER_PACK_AFTER_LEVEL || starterPackBought(state)) return state;
  return { ...state, starterPackOffer: { startedAt: now } };
}

/** When the offer ends (ms), or null when it never started. */
export const starterPackExpiresAt = (
  state: Pick<ProgressState, 'starterPackOffer'>,
): number | null =>
  state.starterPackOffer.startedAt === null
    ? null
    : state.starterPackOffer.startedAt + STARTER_PACK_OFFER_MS;

/** The Home banner and Shop card: started, within 72 h, and not bought. */
export function starterPackOfferVisible(state: StarterPackFields, now: number): boolean {
  const expiresAt = starterPackExpiresAt(state);
  return expiresAt !== null && now < expiresAt && !starterPackBought(state);
}

/** Entitlements from customer info; the same state (reference) when unchanged. */
export const setEntitlements = (state: ProgressState, e: Entitlements): ProgressState =>
  state.entitlements.noAds === e.noAds && state.entitlements.vip === e.vip
    ? state
    : { ...state, entitlements: { noAds: e.noAds, vip: e.vip } };

/** One purchase grant: a store transaction (guest) or a `users/{uid}/grants` document. */
export interface PurchaseGrant {
  /** Transaction id or grant document id (`refund_…` for refunds); the dedupe key. */
  id: string;
  /** Other ids of the same purchase (the same transaction as another API reports it). */
  aliases?: readonly string[];
  productId: ProductId | null;
  coins: number;
  hints: number;
  extraPunches: number;
}

/** Whether a transaction or grant id was already applied. */
export const isProcessed = (state: Pick<ProgressState, 'processedTransactions'>, id: string) =>
  state.processedTransactions.includes(id);

/** Appends ids (deduplicated), keeping the newest `PROCESSED_TRANSACTIONS_KEPT`. */
export function recordTransactions(list: readonly string[], ids: readonly string[]): string[] {
  const out = [...list];
  for (const id of ids) if (id.length > 0 && !out.includes(id)) out.push(id);
  return out.slice(-PROCESSED_TRANSACTIONS_KEPT);
}

export interface GrantOutcome {
  state: ProgressState;
  /** False when the grant was already applied (the state then only records its aliases). */
  applied: boolean;
}

/**
 * Applies a purchase grant once (spec §14): balances change by the grant, never below 0 (refunds
 * are negative); a positive Starter Pack grant also unlocks its skin (by product id) and ends the
 * offer. `nudge` (a guest's purchase with balances) raises the sign-in prompt.
 */
export function applyPurchaseGrant(
  state: ProgressState,
  grant: PurchaseGrant,
  options: { nudge: boolean } = { nudge: false },
): GrantOutcome {
  const ids = [grant.id, ...(grant.aliases ?? [])];
  if (ids.some((id) => isProcessed(state, id))) {
    const recorded = recordTransactions(state.processedTransactions, ids);
    const changed =
      recorded.length !== state.processedTransactions.length ||
      recorded.some((id, i) => id !== state.processedTransactions[i]);
    return {
      applied: false,
      state: changed ? { ...state, processedTransactions: recorded } : state,
    };
  }
  const positive = grant.coins > 0 || grant.hints > 0 || grant.extraPunches > 0;
  const refund = grant.coins < 0 || grant.hints < 0 || grant.extraPunches < 0;
  const product = grant.productId === null ? null : PRODUCTS[grant.productId];
  const skins = product !== null && !refund ? product.skins : [];
  let ownedSkins = state.ownedSkins;
  for (const skin of skins) if (!ownedSkins.includes(skin)) ownedSkins = [...ownedSkins, skin];
  const starterPack = grant.productId === 'starter_pack' && !refund;
  return {
    applied: true,
    state: {
      ...state,
      coins: addClamped(state.coins, grant.coins),
      hints: addClamped(state.hints, grant.hints),
      extraPunches: addClamped(state.extraPunches, grant.extraPunches),
      ownedSkins,
      starterPackPurchased: state.starterPackPurchased || starterPack,
      signInNudge: state.signInNudge || (options.nudge && positive),
      processedTransactions: recordTransactions(state.processedTransactions, ids),
    },
  };
}
