/**
 * The persisted player progress (spec §19). Actions wrap the pure functions in `progressModel.ts`,
 * so every spend and its grant (unlocks, gifts, daily rewards) is one atomic `set`. Read it with
 * the narrow selectors below; derive lists and summaries with the pure helpers in `useMemo`, never
 * in a selector (a selector that builds a new object or array re-renders on every store change).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/config/constants';
import type { BundleId, Reward } from '@/config/economy';
import { isChapterOpen } from '@/game/chapters';
import { displayStreak, type DailyRecord } from '@/game/dailySeed';
import type { HoleShapeId } from '@/render/holeShapes';
import type { SkinId } from '@/render/skins';
import type { Stars } from '@shared/fold';

import { migrateProgress } from './migrations';
import {
  activateShape,
  activateSkin,
  applyDailyWin,
  applyPurchaseGrant,
  applyWin,
  buyBundle,
  canClaimGift,
  canClaimVipDaily,
  claimFreeCoinsAd,
  claimGift,
  claimVipDaily,
  createDefaultProgress,
  freeCoinsAvailability,
  grantReward,
  markDailyVerified,
  PROGRESS_VERSION,
  resetProgress,
  setEntitlements,
  skipLevel,
  spendExtraPunch,
  spendHint,
  starterPackOfferVisible,
  touchOpen,
  unlockShape,
  unlockSkin,
  type DailyOutcome,
  type DailyWinInput,
  type Entitlements,
  type ExtraPunchSpend,
  type FreeCoinsAvailability,
  type FreeCoinsState,
  type GiftOutcome,
  type GrantOutcome,
  type ProgressState,
  type PurchaseGrant,
  type SpendOutcome,
  type UnlockOutcome,
  type WinInput,
  type WinOutcome,
} from './progressModel';
import { createPersistStorage } from './storage';

export interface ProgressActions {
  /** A new session started (cold launch). */
  touchOpen: (now: number) => void;
  markSeen: (now: number) => void;
  /** Level win: stars, album card, coins, completed-album rewards and the next level. */
  recordWin: (win: WinInput) => WinOutcome;
  /** Daily win: scored once per date (history, streak, coins, day-7 chest), else practice. */
  recordDailyWin: (win: DailyWinInput) => DailyOutcome;
  /** Claims today's gift; null (no change) when already claimed today. */
  claimGift: (today: string) => GiftOutcome | null;
  /** Buys a skin with coins; refuses owned, not-for-sale and unaffordable skins itself. */
  unlockSkin: (id: SkinId) => UnlockOutcome;
  unlockShape: (id: HoleShapeId) => UnlockOutcome;
  /** Selects a usable skin; false (no change) otherwise. */
  setActiveSkin: (id: SkinId) => boolean;
  setActiveShape: (id: HoleShapeId) => boolean;
  /** Settings → Reset progress (after the double confirmation). Keeps purchases. */
  resetProgress: (now: number) => void;
  /** Pays for one hint; returns null (and changes nothing) when neither stock nor coins cover it. */
  payHint: () => SpendOutcome | null;
  payExtraPunch: (usedThisLevel: number) => ExtraPunchSpend;
  /** The leaderboard accepted the daily of `dateKey` (spec §20.5): its record becomes verified. */
  markDailyVerified: (dateKey: string) => void;

  // Phase 4: monetization
  /** Shop bundle: spends coins and grants 3 items in one update; null (no change) when unaffordable. */
  buyBundle: (bundle: BundleId) => SpendOutcome | null;
  /** Ad rewards (double coins, free coins, gift x2): adds the reward. */
  grantReward: (reward: Reward) => void;
  /** Free-coins ad watched: grants 50 coins; null (no change) on cooldown or over 5 a day. */
  claimFreeCoinsAd: (now: number) => Reward | null;
  /** Free-coins ad state for the Shop button (reads the store; components use the pure helper). */
  freeCoinsAvailability: (now: number) => FreeCoinsAvailability;
  /** Rewarded skip: the next level opens with no stars, coins or album card. */
  skipLevel: (level: number) => void;
  /** VIP daily coins and hints; null (no change) when not VIP or already claimed today. */
  claimVipDaily: (today: string) => Reward | null;
  /** Whether the Starter Pack banner and Shop card show (started, within 72 h, not bought). */
  starterPackOfferVisible: (now: number) => boolean;
  clearSignInNudge: () => void;
  /** Customer info lists a Starter Pack purchase (bought on another device or install). */
  markStarterPackPurchased: () => void;
  /** Customer info changed (iap): stores the entitlements when they differ. */
  setEntitlements: (entitlements: Entitlements) => void;
  /** Applies a purchase grant once (fulfilment). */
  applyPurchaseGrant: (grant: PurchaseGrant, options?: { nudge: boolean }) => GrantOutcome;
}

export type ProgressStore = ProgressState & ProgressActions;

/** The persisted fields of the store (no actions); also what the cloud save reads. */
export const pickProgress = (s: ProgressState): ProgressState => ({
  schemaVersion: s.schemaVersion,
  installDate: s.installDate,
  lastOpenAt: s.lastOpenAt,
  lastSeenAt: s.lastSeenAt,
  sessionCount: s.sessionCount,
  level: s.level,
  stars: s.stars,
  album: s.album,
  albumRewards: s.albumRewards,
  coins: s.coins,
  hints: s.hints,
  extraPunches: s.extraPunches,
  streak: s.streak,
  bestStreak: s.bestStreak,
  lastDailyDate: s.lastDailyDate,
  dailyHistory: s.dailyHistory,
  giftDayIndex: s.giftDayIndex,
  lastGiftDate: s.lastGiftDate,
  ownedSkins: s.ownedSkins,
  activeSkin: s.activeSkin,
  ownedShapes: s.ownedShapes,
  activeShape: s.activeShape,
  entitlements: s.entitlements,
  tutorialDone: s.tutorialDone,
  processedTransactions: s.processedTransactions,
  lastVipClaimDate: s.lastVipClaimDate,
  starterPackOffer: s.starterPackOffer,
  starterPackPurchased: s.starterPackPurchased,
  freeCoins: s.freeCoins,
  signInNudge: s.signInNudge,
});

export const useProgressStore = create<ProgressStore>()(
  persist<ProgressStore, [], [], ProgressState>(
    (set, get) => {
      /** Runs a pure update on the current state and stores its result. */
      const apply = <R extends { state: ProgressState }>(
        update: (state: ProgressState) => R,
      ): R => {
        const outcome = update(pickProgress(get()));
        set(outcome.state);
        return outcome;
      };
      return {
        ...createDefaultProgress(Date.now()),
        touchOpen: (now) => set(touchOpen(pickProgress(get()), now)),
        markSeen: (now) => set({ lastSeenAt: now }),
        recordWin: (win) => apply((s) => applyWin(s, { ...win, now: win.now ?? Date.now() })),
        recordDailyWin: (win) => apply((s) => applyDailyWin(s, win)),
        claimGift: (today) => {
          const outcome = claimGift(pickProgress(get()), today);
          if (outcome !== null) set(outcome.state);
          return outcome;
        },
        unlockSkin: (id) => {
          const outcome = unlockSkin(pickProgress(get()), id);
          if (outcome.ok) set(outcome.state);
          return outcome;
        },
        unlockShape: (id) => {
          const outcome = unlockShape(pickProgress(get()), id);
          if (outcome.ok) set(outcome.state);
          return outcome;
        },
        setActiveSkin: (id) => {
          const next = activateSkin(pickProgress(get()), id);
          if (next !== null) set(next);
          return next !== null;
        },
        setActiveShape: (id) => {
          const next = activateShape(pickProgress(get()), id);
          if (next !== null) set(next);
          return next !== null;
        },
        resetProgress: (now) => set(resetProgress(pickProgress(get()), now)),
        payHint: () => {
          const outcome = spendHint(pickProgress(get()));
          if (outcome !== null) set(outcome.state);
          return outcome;
        },
        payExtraPunch: (usedThisLevel) => {
          const outcome = spendExtraPunch(pickProgress(get()), usedThisLevel);
          if (typeof outcome !== 'string') set(outcome.state);
          return outcome;
        },
        markDailyVerified: (dateKey) => {
          const current = pickProgress(get());
          const next = markDailyVerified(current, dateKey);
          if (next !== current) set({ dailyHistory: next.dailyHistory });
        },
        buyBundle: (bundle) => {
          const outcome = buyBundle(pickProgress(get()), bundle);
          if (outcome !== null) set(outcome.state);
          return outcome;
        },
        grantReward: (reward) => set(grantReward(pickProgress(get()), reward)),
        claimFreeCoinsAd: (now) => {
          const outcome = claimFreeCoinsAd(pickProgress(get()), now);
          if (outcome === null) return null;
          set(outcome.state);
          return outcome.reward;
        },
        freeCoinsAvailability: (now) => freeCoinsAvailability(get(), now),
        skipLevel: (level) => {
          const current = pickProgress(get());
          const next = skipLevel(current, level);
          if (next !== current) set(next);
        },
        claimVipDaily: (today) => {
          const outcome = claimVipDaily(pickProgress(get()), today);
          if (outcome === null) return null;
          set(outcome.state);
          return outcome.reward;
        },
        starterPackOfferVisible: (now) => starterPackOfferVisible(get(), now),
        clearSignInNudge: () => {
          if (get().signInNudge) set({ signInNudge: false });
        },
        markStarterPackPurchased: () => {
          if (!get().starterPackPurchased) set({ starterPackPurchased: true });
        },
        setEntitlements: (entitlements) => {
          const current = pickProgress(get());
          const next = setEntitlements(current, entitlements);
          if (next !== current) set({ entitlements: next.entitlements });
        },
        applyPurchaseGrant: (grant, options) => {
          const current = pickProgress(get());
          const outcome = applyPurchaseGrant(current, grant, options);
          if (outcome.state !== current) set(outcome.state);
          return outcome;
        },
      };
    },
    {
      name: STORAGE_KEYS.progress,
      version: PROGRESS_VERSION,
      storage: createPersistStorage<ProgressState>(),
      partialize: pickProgress,
      migrate: (persisted, version) => migrateProgress(persisted, version, Date.now()),
      merge: (persisted, current) =>
        persisted === undefined
          ? current
          : { ...current, ...migrateProgress(persisted, PROGRESS_VERSION, Date.now()) },
    },
  ),
);

/*
 * Narrow selectors. Plain ones return a stored value (primitives, or the stored object/array
 * itself, whose reference only changes when it changes). The `…For(x)` factories take an
 * argument and return a primitive or a stored reference: `useProgressStore(selectStarsFor(n))`.
 */
export const selectLevel = (s: ProgressStore): number => s.level;
export const selectCoins = (s: ProgressStore): number => s.coins;
export const selectHints = (s: ProgressStore): number => s.hints;
export const selectExtraPunches = (s: ProgressStore): number => s.extraPunches;
export const selectStars = (s: ProgressStore): Readonly<Record<number, Stars>> => s.stars;
export const selectAlbum = (s: ProgressStore): Readonly<Record<number, true>> => s.album;
export const selectAlbumRewards = (s: ProgressStore): readonly number[] => s.albumRewards;
export const selectBestStreak = (s: ProgressStore): number => s.bestStreak;
export const selectLastDailyDate = (s: ProgressStore): string | null => s.lastDailyDate;
export const selectDailyHistory = (s: ProgressStore): Readonly<Record<string, DailyRecord>> =>
  s.dailyHistory;
export const selectGiftDayIndex = (s: ProgressStore): number => s.giftDayIndex;
export const selectOwnedSkins = (s: ProgressStore): readonly string[] => s.ownedSkins;
export const selectActiveSkin = (s: ProgressStore): string => s.activeSkin;
export const selectOwnedShapes = (s: ProgressStore): readonly string[] => s.ownedShapes;
export const selectActiveShape = (s: ProgressStore): string => s.activeShape;
export const selectEntitlements = (s: ProgressStore): Entitlements => s.entitlements;
export const selectIsVip = (s: ProgressStore): boolean => s.entitlements.vip;
export const selectTutorialDone = (s: ProgressStore): boolean => s.tutorialDone;
export const selectStarterPackOffer = (s: ProgressStore): { startedAt: number | null } =>
  s.starterPackOffer;
export const selectStarterPackPurchased = (s: ProgressStore): boolean => s.starterPackPurchased;
export const selectFreeCoins = (s: ProgressStore): FreeCoinsState => s.freeCoins;
export const selectSignInNudge = (s: ProgressStore): boolean => s.signInNudge;
export const selectLastVipClaimDate = (s: ProgressStore): string | null => s.lastVipClaimDate;

/** Best stars on a level, or undefined when not solved. */
export const selectStarsFor =
  (level: number) =>
  (s: ProgressStore): Stars | undefined =>
    s.stars[level];

export const selectHasCard =
  (level: number) =>
  (s: ProgressStore): boolean =>
    s.album[level] === true;

export const selectChapterOpen =
  (chapter: number) =>
  (s: ProgressStore): boolean =>
    isChapterOpen(chapter, s.level);

/** The streak to show today (0 once a day was missed). Pass `useToday()`. */
export const selectStreakFor =
  (today: string) =>
  (s: ProgressStore): number =>
    displayStreak(s, today);

/** The scored daily of a date, or undefined (today's: done when defined). */
export const selectDailyRecordFor =
  (dateKey: string) =>
  (s: ProgressStore): DailyRecord | undefined =>
    s.dailyHistory[dateKey];

/** VIP daily coins and hints can be claimed today. Pass `useToday()`. */
export const selectVipDailyClaimableFor =
  (today: string) =>
  (s: ProgressStore): boolean =>
    canClaimVipDaily(s, today);

export const selectGiftClaimableFor =
  (today: string) =>
  (s: ProgressStore): boolean =>
    canClaimGift(s, today);
