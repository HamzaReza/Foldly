/**
 * Persisted-store migrations (spec §19), pure and tested. Every store is versioned; whatever was
 * stored (an older version, a partial object, corrupt values) comes back as a complete, valid
 * state: each field is checked and falls back to its default.
 *
 * Version history
 * - progress v1, settings v1, game v1: first release (Phase 1). Version 0 means "written before
 *   versioning", which is read field by field like any other input.
 * - progress v2 (Phase 2): adds albumRewards, streak, bestStreak, lastDailyDate, dailyHistory,
 *   giftDayIndex, lastGiftDate and entitlements. A v1 save has none of them, so each takes its
 *   default; the v1 fields carry over unchanged. Chapter albums a v1 player already completed are
 *   rewarded on their next win (`grantAlbumRewards` is idempotent).
 * - progress v3 (Phase 3): adds processedTransactions (store transactions already granted, synced
 *   with the cloud save so a purchase is never granted twice); a v2 save has none.
 * - progress v4 (Phase 4): adds the device-local monetization fields lastVipClaimDate,
 *   starterPackOffer, starterPackPurchased, freeCoins and signInNudge (a v3 save has none, so each
 *   takes its default; a v3 player who owns the Aurora skin counts as having bought the Starter
 *   Pack). processedTransactions keeps its newest 200.
 * - settings v2 (Phase 2): adds highContrast (off).
 * - settings v3 (Phase 5): adds notifications (on; reminders also need the Android permission) and
 *   notificationPrompt (`none`, so the soft prompt still shows after the next qualifying win).
 * - game v2 (Phase 2): the numbered-level snapshot is unchanged; adds `daily` (the daily puzzle in
 *   progress, kept apart so a daily never overwrites a level in progress), `lastPlayed` (which of
 *   the two a cold start resumes) and `dailyReplays` (scored daily replays for the Phase 3
 *   leaderboard and the share text). A v1 save keeps its snapshot, has no daily, last played
 *   `level`, and no replays.
 */
import { MAX_GRID } from '@shared/fold';
import type { ReplayAction, Stars } from '@shared/fold';

import type { GameSnapshot } from '@/game/controller';
import { normaliseGiftIndex } from '@/config/economy';
import type { DailyRecord } from '@/game/dailySeed';
import { isHoleShapeId } from '@/render/holeShapes';
import { isSkinId, SKINS } from '@/render/skins';
import { isDateKey } from '@/utils/date';

import {
  createDefaultProgress,
  PROCESSED_TRANSACTIONS_KEPT,
  PROGRESS_VERSION,
  type FreeCoinsState,
  type ProgressState,
} from './progressModel';
import { DEFAULT_SETTINGS, type SettingsState } from './settingsModel';

type UnknownRecord = Record<string, unknown>;

/** A level log longer than this is not a real game (the counter would be absurd). */
export const MAX_LOGGED_ACTIONS = 2000;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): UnknownRecord => (isRecord(value) ? value : {});

const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Non-negative integer (floored), otherwise the fallback. */
const count = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;

/** Finite timestamp, otherwise the fallback. */
const time = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;

const timeOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  typeof value === 'string' && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const levelKeys = (record: UnknownRecord): number[] =>
  Object.keys(record)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1);

const starsRecord = (value: unknown): Record<number, Stars> => {
  const input = asRecord(value);
  const out: Record<number, Stars> = {};
  for (const level of levelKeys(input)) {
    const stars = input[level];
    if (stars === 1 || stars === 2 || stars === 3) out[level] = stars;
  }
  return out;
};

const albumRecord = (value: unknown): Record<number, true> => {
  const input = asRecord(value);
  const out: Record<number, true> = {};
  for (const level of levelKeys(input)) if (input[level] === true) out[level] = true;
  return out;
};

const dateOrNull = (value: unknown): string | null => (isDateKey(value) ? value : null);

/** Chapter numbers (positive integers), unique, ascending. */
const chapterList = (value: unknown): number[] => {
  if (!Array.isArray(value)) return [];
  const out = new Set<number>();
  for (const c of value) if (typeof c === 'number' && Number.isInteger(c) && c >= 1) out.add(c);
  return [...out].sort((a, b) => a - b);
};

const dailyHistoryRecord = (value: unknown): Record<string, DailyRecord> => {
  const input = asRecord(value);
  const out: Record<string, DailyRecord> = {};
  for (const key of Object.keys(input)) {
    if (!isDateKey(key)) continue;
    const entry = asRecord(input[key]);
    const actions = entry.actions;
    const stars = entry.stars;
    if (typeof actions !== 'number' || !Number.isInteger(actions) || actions < 1) continue;
    if (stars !== 1 && stars !== 2 && stars !== 3) continue;
    out[key] = { actions, stars, verified: entry.verified === true };
  }
  return out;
};

/** Processed store transaction ids: non-empty strings, unique, in stored order, newest 200. */
const transactionList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const out = new Set<string>();
  for (const id of value) if (typeof id === 'string' && id.length > 0) out.add(id);
  return [...out].slice(-PROCESSED_TRANSACTIONS_KEPT);
};

const freeCoinsRecord = (value: unknown): FreeCoinsState => {
  const input = asRecord(value);
  const date = dateOrNull(input.date);
  return {
    claimsToday: date === null ? 0 : count(input.claimsToday, 0),
    date,
    lastAt: time(input.lastAt, 0),
  };
};

const idList = (value: unknown, isKnown: (id: unknown) => boolean, required: string): string[] => {
  const out: string[] = [required];
  if (Array.isArray(value)) {
    for (const id of value) if (isKnown(id) && !out.includes(id as string)) out.push(id as string);
  }
  return out;
};

export function migrateProgress(persisted: unknown, _version: number, now: number): ProgressState {
  const input = asRecord(persisted);
  const defaults = createDefaultProgress(now);
  const ownedSkins = idList(input.ownedSkins, isSkinId, defaults.activeSkin);
  const ownedShapes = idList(input.ownedShapes, isHoleShapeId, defaults.activeShape);
  // A VIP skin is never in ownedSkins; it stays selected and the board falls back to Notebook
  // while VIP is inactive (resolveBoardSkin).
  const activeSkin =
    isSkinId(input.activeSkin) &&
    (ownedSkins.includes(input.activeSkin) || SKINS[input.activeSkin].unlock.kind === 'vip')
      ? input.activeSkin
      : defaults.activeSkin;
  const activeShape =
    typeof input.activeShape === 'string' &&
    ownedShapes.includes(input.activeShape) &&
    isHoleShapeId(input.activeShape)
      ? input.activeShape
      : defaults.activeShape;
  const lastDailyDate = dateOrNull(input.lastDailyDate);
  const streak = lastDailyDate === null ? 0 : count(input.streak, defaults.streak);
  const entitlements = asRecord(input.entitlements);
  return {
    schemaVersion: PROGRESS_VERSION,
    installDate: isDateKey(input.installDate) ? input.installDate : defaults.installDate,
    lastOpenAt: time(input.lastOpenAt, defaults.lastOpenAt),
    lastSeenAt: time(input.lastSeenAt, defaults.lastSeenAt),
    sessionCount: count(input.sessionCount, defaults.sessionCount),
    level: Math.max(1, count(input.level, defaults.level)),
    stars: starsRecord(input.stars),
    album: albumRecord(input.album),
    albumRewards: chapterList(input.albumRewards),
    coins: count(input.coins, defaults.coins),
    hints: count(input.hints, defaults.hints),
    extraPunches: count(input.extraPunches, defaults.extraPunches),
    streak,
    bestStreak: Math.max(streak, count(input.bestStreak, defaults.bestStreak)),
    lastDailyDate,
    dailyHistory: dailyHistoryRecord(input.dailyHistory),
    giftDayIndex: normaliseGiftIndex(count(input.giftDayIndex, defaults.giftDayIndex)),
    lastGiftDate: dateOrNull(input.lastGiftDate),
    ownedSkins,
    activeSkin,
    ownedShapes,
    activeShape,
    entitlements: {
      noAds: bool(entitlements.noAds, defaults.entitlements.noAds),
      vip: bool(entitlements.vip, defaults.entitlements.vip),
    },
    tutorialDone: bool(input.tutorialDone, defaults.tutorialDone),
    processedTransactions: transactionList(input.processedTransactions),
    lastVipClaimDate: dateOrNull(input.lastVipClaimDate),
    starterPackOffer: { startedAt: timeOrNull(asRecord(input.starterPackOffer).startedAt) },
    starterPackPurchased:
      bool(input.starterPackPurchased, defaults.starterPackPurchased) ||
      ownedSkins.some((id) => isSkinId(id) && SKINS[id].unlock.kind === 'starterPack'),
    freeCoins: freeCoinsRecord(input.freeCoins),
    signInNudge: bool(input.signInNudge, defaults.signInNudge),
  };
}

export function migrateSettings(persisted: unknown, _version: number): SettingsState {
  const input = asRecord(persisted);
  return {
    sound: bool(input.sound, DEFAULT_SETTINGS.sound),
    vibration: bool(input.vibration, DEFAULT_SETTINGS.vibration),
    highContrast: bool(input.highContrast, DEFAULT_SETTINGS.highContrast),
    reducedMotion: oneOf(
      input.reducedMotion,
      ['system', 'on', 'off'],
      DEFAULT_SETTINGS.reducedMotion,
    ),
    quality: oneOf(input.quality, ['auto', 'high', 'low'], DEFAULT_SETTINGS.quality),
    autoQualityDowngraded: bool(
      input.autoQualityDowngraded,
      DEFAULT_SETTINGS.autoQualityDowngraded,
    ),
    language:
      typeof input.language === 'string' && input.language.length > 0
        ? input.language
        : DEFAULT_SETTINGS.language,
    notifications: bool(input.notifications, DEFAULT_SETTINGS.notifications),
    notificationPrompt: oneOf(
      input.notificationPrompt,
      ['none', 'dismissed', 'done'],
      DEFAULT_SETTINGS.notificationPrompt,
    ),
  };
}

const isSmallInt = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

const isBit = (v: unknown): v is 0 | 1 => v === 0 || v === 1;

/** One well-formed replay entry, or null. Legality is checked when the game is rebuilt. */
function replayEntry(value: unknown): ReplayAction | null {
  if (!Array.isArray(value)) return null;
  switch (value[0]) {
    case 'f':
      return value.length === 4 &&
        isBit(value[1]) &&
        isSmallInt(value[2], MAX_GRID) &&
        isBit(value[3])
        ? ['f', value[1], value[2], value[3]]
        : null;
    case 'p':
      return value.length === 3 && isSmallInt(value[1], MAX_GRID) && isSmallInt(value[2], MAX_GRID)
        ? ['p', value[1], value[2]]
        : null;
    case 'u':
      return value.length === 1 ? ['u'] : null;
    case 'h':
      return value.length === 1 ? ['h'] : null;
    default:
      return null;
  }
}

export function sanitizeSnapshot(value: unknown): GameSnapshot | null {
  if (!isRecord(value)) return null;
  const level = count(value.level, 0);
  if (level < 1) return null;
  const log = actionLog(value.log);
  if (log === null) return null;
  const extraPunches = count(value.extraPunches, 0);
  const attemptExtraPunches = Math.min(count(value.attemptExtraPunches, 0), extraPunches);
  return { level, extraPunches, attemptExtraPunches, log };
}

/** The daily puzzle in progress: its date and the action log (no Extra Punches in the Daily). */
export interface DailySnapshot {
  dateKey: string;
  log: ReplayAction[];
}

export type LastPlayed = 'level' | 'daily';

/** Scored daily replays kept on the device (newest dates first to survive pruning). */
export const DAILY_REPLAYS_KEPT = 7;

export interface GamePersisted {
  /** The numbered level in progress. */
  snapshot: GameSnapshot | null;
  /** The daily puzzle in progress. */
  daily: DailySnapshot | null;
  /** Which of the two the player touched last (a cold start resumes it). */
  lastPlayed: LastPlayed;
  /** The scored attempt's action log per date (`['h']` marks a hint), newest `DAILY_REPLAYS_KEPT`. */
  dailyReplays: Record<string, ReplayAction[]>;
}

/** A well-formed action log, or null (any bad entry or an absurd length rejects all of it). */
function actionLog(value: unknown): ReplayAction[] | null {
  if (!Array.isArray(value) || value.length > MAX_LOGGED_ACTIONS) return null;
  const log: ReplayAction[] = [];
  for (const raw of value) {
    const entry = replayEntry(raw);
    if (entry === null) return null;
    log.push(entry);
  }
  return log;
}

export function sanitizeDailySnapshot(value: unknown): DailySnapshot | null {
  if (!isRecord(value) || !isDateKey(value.dateKey)) return null;
  const log = actionLog(value.log);
  return log === null ? null : { dateKey: value.dateKey, log };
}

/** Keeps the newest `DAILY_REPLAYS_KEPT` dates. */
export function pruneDailyReplays(
  replays: Record<string, ReplayAction[]>,
): Record<string, ReplayAction[]> {
  const keys = Object.keys(replays).sort().slice(-DAILY_REPLAYS_KEPT);
  const out: Record<string, ReplayAction[]> = {};
  for (const key of keys) out[key] = replays[key]!;
  return out;
}

function dailyReplaysRecord(value: unknown): Record<string, ReplayAction[]> {
  const input = asRecord(value);
  const out: Record<string, ReplayAction[]> = {};
  for (const key of Object.keys(input)) {
    if (!isDateKey(key)) continue;
    const log = actionLog(input[key]);
    if (log !== null && log.length > 0) out[key] = log;
  }
  return pruneDailyReplays(out);
}

export function migrateGame(persisted: unknown, _version: number): GamePersisted {
  const input = asRecord(persisted);
  return {
    snapshot: sanitizeSnapshot(input.snapshot),
    daily: sanitizeDailySnapshot(input.daily),
    lastPlayed: oneOf(input.lastPlayed, ['level', 'daily'], 'level'),
    dailyReplays: dailyReplaysRecord(input.dailyReplays),
  };
}
