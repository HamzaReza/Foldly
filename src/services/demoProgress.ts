/**
 * Screenshot demo progress. Store screenshots and the promo video are captured from a release-type
 * APK, which starts at level 1, cannot open locked levels and cannot have its storage edited. This
 * seed turns a fresh install into a believable mid-game player instead.
 *
 * It exists only for the `screenshots` EAS build profile (`yarn preview:shots`), which sets
 * `EXPO_PUBLIC_DEMO_PROGRESS=1`. Production and preview never set it, so Expo inlines `undefined`
 * and the seed is dead code there. It never touches purchases or entitlements, the settings, the
 * review prompt state or the account, and it skips a signed-in player, so nothing seeded reaches
 * the cloud save.
 */
import { grantAlbumRewards, type ProgressState } from '@/state/progressModel';
import { pickProgress, useProgressStore } from '@/state/progressStore';
import { useAccountStore } from '@/state/accountStore';
import { useSettingsStore } from '@/state/settingsStore';
import type { HoleShapeId } from '@/render/holeShapes';
import type { SkinId } from '@/render/skins';
import { addDays, localDateKey, type DailyRecord } from '@/game/dailySeed';
import { isHardLevel, type Stars } from '@shared/fold';
import { logger } from '@/utils/logger';

import { getFirebase } from './firebase';

const DAY_MS = 86_400_000;

/** How long the startup waits for Firebase to restore a session before giving up on the seed. */
const AUTH_READY_TIMEOUT_MS = 3000;

/** The seeded player. Levels below `level` are completed; chapter albums pay out as in play. */
export const DEMO_PROGRESS = {
  /** Next level to play (the frontier): levels 1–129 completed. */
  level: 130,
  coins: 2450,
  hints: 4,
  extraPunches: 3,
  /** Bought with coins, on top of the chapter skins the completed albums grant. */
  boughtSkins: ['sunset'] as readonly SkinId[],
  activeSkin: 'sunset' as SkinId,
  /** Circle is free; these were bought with coins. */
  ownedShapes: ['star', 'heart'] as readonly HoleShapeId[],
  activeShape: 'star' as HoleShapeId,
  /** Current daily streak, ending yesterday (today's daily is still open). */
  streak: 6,
  /** An earlier, longer run: it ended `bestStreakGapDays` days before the current one began. */
  bestStreak: 11,
  bestStreakGapDays: 2,
  /** Days since install. */
  installDaysAgo: 48,
  sessionCount: 87,
  /** Gift cycle position of today's gift (6 = the day-7 gift); yesterday's was claimed. */
  giftDayIndex: 6,
} as const;

/** Deterministic stars: mostly 3, a 2 on every 7th level and on every other hard level. */
export const demoStars = (level: number): Stars =>
  level % 7 === 3 || (isHardLevel(level) && level % 20 === 0) ? 2 : 3;

const dailyRecord = (offset: number): DailyRecord => ({
  actions: 6 + (offset % 4),
  stars: offset % 5 === 2 ? 2 : 3,
  verified: false,
});

/** The seeded progress, built on the current state (keeps the device-local purchase fields). */
export function buildDemoProgress(current: ProgressState, now: number): ProgressState {
  const seed = DEMO_PROGRESS;
  const today = localDateKey(now);

  const stars: Record<number, Stars> = {};
  const album: Record<number, true> = {};
  for (let n = 1; n < seed.level; n++) {
    stars[n] = demoStars(n);
    album[n] = true;
  }

  // Current run: the `streak` days up to yesterday; an earlier best run before a short gap.
  const dailyHistory: Record<string, DailyRecord> = {};
  for (let i = 1; i <= seed.streak; i++) dailyHistory[addDays(today, -i)] = dailyRecord(i);
  const bestRunEnd = seed.streak + seed.bestStreakGapDays + 1;
  for (let i = bestRunEnd; i < bestRunEnd + seed.bestStreak; i++) {
    dailyHistory[addDays(today, -i)] = dailyRecord(i);
  }

  const won: ProgressState = {
    ...current,
    installDate: localDateKey(now - seed.installDaysAgo * DAY_MS),
    sessionCount: Math.max(current.sessionCount, seed.sessionCount),
    level: seed.level,
    stars,
    album,
    albumRewards: [],
    tutorialDone: true,
  };
  // Completed chapter albums pay their skins exactly as play would (Kraft, Washi, Blueprint).
  const rewarded = grantAlbumRewards(won).state;
  const ownedSkins = [...rewarded.ownedSkins];
  for (const id of seed.boughtSkins) if (!ownedSkins.includes(id)) ownedSkins.push(id);
  const ownedShapes = [...current.ownedShapes];
  for (const id of seed.ownedShapes) if (!ownedShapes.includes(id)) ownedShapes.push(id);

  return {
    ...rewarded,
    coins: seed.coins,
    hints: seed.hints,
    extraPunches: seed.extraPunches,
    ownedSkins,
    activeSkin: seed.activeSkin,
    ownedShapes,
    activeShape: seed.activeShape,
    streak: seed.streak,
    bestStreak: seed.bestStreak,
    lastDailyDate: addDays(today, -1),
    dailyHistory,
    giftDayIndex: seed.giftDayIndex,
    lastGiftDate: addDays(today, -1),
    // The Starter Pack offer ran (after level 8) and expired long ago; nothing was bought.
    starterPackOffer: {
      startedAt: current.starterPackOffer.startedAt ?? now - (seed.installDaysAgo - 1) * DAY_MS,
    },
  };
}

/**
 * Seeds the demo player once. Does nothing (returns false) without `EXPO_PUBLIC_DEMO_PROGRESS=1`,
 * for a signed-in player, or once the player has reached the seed level (relaunches keep play).
 */
export function seedDemoProgress(now: number = Date.now()): boolean {
  if (process.env.EXPO_PUBLIC_DEMO_PROGRESS !== '1') return false;
  const status = useAccountStore.getState().status;
  if (status === 'signedIn' || status === 'signingIn') return false;
  const current = pickProgress(useProgressStore.getState());
  if (current.level >= DEMO_PROGRESS.level) return false;
  useProgressStore.setState(buildDemoProgress(current, now));
  // Keeps the reminder soft prompt from interrupting screenshot and video captures.
  if (useSettingsStore.getState().notificationPrompt === 'none') {
    useSettingsStore.getState().setNotificationPrompt('done');
  }
  logger.info(`Demo progress seeded at level ${DEMO_PROGRESS.level}`);
  return true;
}

/**
 * Startup entry (after the stores hydrated and `initFirebase` ran): waits for Firebase to restore
 * any session, then seeds only when nobody is signed in. A timed-out wait skips the seed.
 */
export async function seedDemoProgressAtStartup(): Promise<void> {
  if (process.env.EXPO_PUBLIC_DEMO_PROGRESS !== '1') return;
  const auth = getFirebase()?.auth;
  if (auth !== undefined) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ready = await Promise.race([
      auth.authStateReady().then(() => true),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), AUTH_READY_TIMEOUT_MS);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
    if (!ready || auth.currentUser !== null) {
      logger.info('Demo progress skipped: signed in or session unknown');
      return;
    }
  }
  seedDemoProgress();
}
