/**
 * The cloud save `users/{uid}` (spec §20.3, Phase 3 contract), pure: the document shape, the
 * conversion both ways, and the merge of a device's progress with the account's save.
 *
 * Merge rules
 * - Highest `level`; best stars per level; union of album cards, album rewards, owned skins and
 *   shapes, and processed transactions; earliest install date; tutorial done on either side.
 * - Daily history: every date of both sides; on a date both have, the verified record wins, then
 *   the one with fewer actions (then more stars). Streaks: the later `lastDailyDate`, with the
 *   streak recounted over the merged history (so a day played on another device can join a run);
 *   best streak = the highest of both and the result.
 * - Gift cycle: the side that claimed last (both its day index and date), so a gift is never
 *   claimable twice by switching devices.
 * - Balances (coins, hints, Extra Punches): server value + this device's change since the last
 *   sync with this account (`baseline`), never below 0; with no baseline, the higher value. Two
 *   saves are never summed.
 * - Active skin and shape stay this device's choice, unless it is still the default.
 *
 * The device-only fields (`schemaVersion`, `lastOpenAt`, `lastSeenAt`, `sessionCount`,
 * `entitlements`) never leave the device.
 */
import { CLOUD_SAVE_VERSION } from '@/config/constants';
import { pruneDailyHistory, type DailyRecord } from '@/game/dailySeed';
import { DEFAULT_HOLE_SHAPE_ID } from '@/render/holeShapes';
import { DEFAULT_SKIN_ID } from '@/render/skins';
import { migrateProgress } from '@/state/migrations';
import { PROGRESS_VERSION, type ProgressState } from '@/state/progressModel';
import { addDays, daysBetween } from '@/utils/date';

/** Size caps the Firestore rules enforce (Phase 3 contract). */
export const CLOUD_LIMITS = {
  stars: 1000,
  album: 1000,
  albumRewards: 100,
  ids: 32,
  dailyHistory: 400,
  processedTransactions: 500,
  balance: 10_000_000,
  level: 100_000,
  streak: 100_000,
} as const;

export interface CloudDailyRecord {
  /** Actions. */
  a: number;
  /** Stars. */
  s: number;
  /** Verified by the leaderboard. */
  v: boolean;
}

export interface CloudProgress {
  installDate: string;
  level: number;
  stars: Record<string, number>;
  album: number[];
  albumRewards: number[];
  coins: number;
  hints: number;
  extraPunches: number;
  streak: number;
  bestStreak: number;
  lastDailyDate: string | null;
  dailyHistory: Record<string, CloudDailyRecord>;
  giftDayIndex: number;
  lastGiftDate: string | null;
  ownedSkins: string[];
  activeSkin: string;
  ownedShapes: string[];
  activeShape: string;
  tutorialDone: boolean;
  processedTransactions: string[];
}

/** The document without `updatedAt` (the writer adds `serverTimestamp()`). */
export interface CloudSaveDoc {
  saveVersion: number;
  progressVersion: number;
  email?: string;
  progress: CloudProgress;
}

type DeviceOnlyKey =
  'schemaVersion' | 'lastOpenAt' | 'lastSeenAt' | 'sessionCount' | 'entitlements';

/** The part of `ProgressState` the cloud save carries. */
export type SyncedProgress = Omit<ProgressState, DeviceOnlyKey>;

export interface Balances {
  coins: number;
  hints: number;
  extraPunches: number;
}

export const balancesOf = (p: Balances): Balances => ({
  coins: p.coins,
  hints: p.hints,
  extraPunches: p.extraPunches,
});

const clamp = (n: number, max: number): number => Math.max(0, Math.min(max, Math.floor(n)));

/** The lowest `max` level numbers of a level-keyed record. */
const lowestLevels = (record: Readonly<Record<number, unknown>>, max: number): number[] =>
  Object.keys(record)
    .map(Number)
    .sort((a, b) => a - b)
    .slice(0, max);

/** The cloud document for this device's progress. `email` only when it is the verified one. */
export function toCloudSave(progress: SyncedProgress, email: string | null): CloudSaveDoc {
  const stars: Record<string, number> = {};
  for (const level of lowestLevels(progress.stars, CLOUD_LIMITS.stars)) {
    stars[String(level)] = progress.stars[level]!;
  }
  const dailyHistory: Record<string, CloudDailyRecord> = {};
  const history = pruneDailyHistory(progress.dailyHistory);
  for (const key of Object.keys(history).sort()) {
    const r = history[key]!;
    dailyHistory[key] = { a: r.actions, s: r.stars, v: r.verified };
  }
  const doc: CloudSaveDoc = {
    saveVersion: CLOUD_SAVE_VERSION,
    progressVersion: PROGRESS_VERSION,
    progress: {
      installDate: progress.installDate,
      level: Math.max(1, clamp(progress.level, CLOUD_LIMITS.level)),
      stars,
      album: lowestLevels(progress.album, CLOUD_LIMITS.album),
      albumRewards: progress.albumRewards.slice(0, CLOUD_LIMITS.albumRewards),
      coins: clamp(progress.coins, CLOUD_LIMITS.balance),
      hints: clamp(progress.hints, CLOUD_LIMITS.balance),
      extraPunches: clamp(progress.extraPunches, CLOUD_LIMITS.balance),
      streak: clamp(progress.streak, CLOUD_LIMITS.streak),
      bestStreak: clamp(progress.bestStreak, CLOUD_LIMITS.streak),
      lastDailyDate: progress.lastDailyDate,
      dailyHistory,
      giftDayIndex: progress.giftDayIndex,
      lastGiftDate: progress.lastGiftDate,
      ownedSkins: progress.ownedSkins.slice(0, CLOUD_LIMITS.ids),
      activeSkin: progress.activeSkin,
      ownedShapes: progress.ownedShapes.slice(0, CLOUD_LIMITS.ids),
      activeShape: progress.activeShape,
      tutorialDone: progress.tutorialDone,
      processedTransactions: progress.processedTransactions.slice(
        -CLOUD_LIMITS.processedTransactions,
      ),
    },
  };
  if (email !== null && email !== '') doc.email = email;
  return doc;
}

export type ParsedCloudSave =
  | { kind: 'ok'; saveVersion: number; progressVersion: number; progress: SyncedProgress }
  /** Written by a newer client: never merged into, never overwritten. */
  | { kind: 'newer'; saveVersion: number }
  /** Not a cloud save at all. */
  | { kind: 'invalid' };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The synced part of a progress state. */
export const toSynced = (p: ProgressState): SyncedProgress => {
  const {
    schemaVersion: _schemaVersion,
    lastOpenAt: _lastOpenAt,
    lastSeenAt: _lastSeenAt,
    sessionCount: _sessionCount,
    entitlements: _entitlements,
    ...synced
  } = p;
  return synced;
};

/**
 * Reads a stored document. Every field is sanitized like a persisted save (`migrateProgress`):
 * a bad field takes its default, so one odd value never blocks the rest.
 */
export function fromCloudSave(data: unknown, now: number): ParsedCloudSave {
  if (!isRecord(data) || !isRecord(data.progress)) return { kind: 'invalid' };
  const saveVersion = data.saveVersion;
  if (typeof saveVersion !== 'number' || !Number.isInteger(saveVersion) || saveVersion < 1) {
    return { kind: 'invalid' };
  }
  if (saveVersion > CLOUD_SAVE_VERSION) return { kind: 'newer', saveVersion };
  const p = data.progress;
  const album: Record<number, true> = {};
  if (Array.isArray(p.album)) {
    for (const level of p.album) if (typeof level === 'number') album[level] = true;
  }
  const dailyHistory: Record<string, unknown> = {};
  if (isRecord(p.dailyHistory)) {
    for (const [key, value] of Object.entries(p.dailyHistory)) {
      if (!isRecord(value)) continue;
      dailyHistory[key] = { actions: value.a, stars: value.s, verified: value.v === true };
    }
  }
  const state = migrateProgress({ ...p, album, dailyHistory }, PROGRESS_VERSION, now);
  const progressVersion =
    typeof data.progressVersion === 'number' ? data.progressVersion : PROGRESS_VERSION;
  return { kind: 'ok', saveVersion, progressVersion, progress: toSynced(state) };
}

const union = <T>(first: readonly T[], second: readonly T[]): T[] => {
  const out = [...first];
  for (const item of second) if (!out.includes(item)) out.push(item);
  return out;
};

/** The better record of one date: verified, then fewer actions, then more stars, then `a`. */
export function betterDailyRecord(a: DailyRecord, b: DailyRecord): DailyRecord {
  if (a.verified !== b.verified) return a.verified ? a : b;
  if (a.actions !== b.actions) return a.actions < b.actions ? a : b;
  if (a.stars !== b.stars) return a.stars > b.stars ? a : b;
  return a;
}

function mergeHistory(
  local: Readonly<Record<string, DailyRecord>>,
  server: Readonly<Record<string, DailyRecord>>,
): Record<string, DailyRecord> {
  const out: Record<string, DailyRecord> = { ...server };
  for (const [key, record] of Object.entries(local)) {
    const other = out[key];
    out[key] = other === undefined ? record : betterDailyRecord(record, other);
  }
  return pruneDailyHistory(out);
}

interface StreakFields {
  streak: number;
  bestStreak: number;
  lastDailyDate: string | null;
}

const laterDate = (a: string | null, b: string | null): string | null =>
  a === null ? b : b === null ? a : a >= b ? a : b;

/** Streak fields consistent with the merged history (see the module comment). */
export function mergeStreak(
  local: StreakFields,
  server: StreakFields,
  history: Readonly<Record<string, DailyRecord>>,
): StreakFields {
  const last = laterDate(local.lastDailyDate, server.lastDailyDate);
  const bestOfBoth = Math.max(local.bestStreak, server.bestStreak);
  if (last === null) return { streak: 0, bestStreak: bestOfBoth, lastDailyDate: null };
  let run = 0;
  while (history[addDays(last, -run)] !== undefined) run += 1;
  let streak = run;
  for (const side of [local, server]) {
    if (side.lastDailyDate === null) continue;
    const gap = daysBetween(side.lastDailyDate, last);
    // The side's own streak still counts when its last day is part of the run ending at `last`.
    if (gap === 0 || (gap > 0 && gap < run)) streak = Math.max(streak, side.streak + gap);
  }
  return { streak, bestStreak: Math.max(bestOfBoth, streak), lastDailyDate: last };
}

/** One balance: server + local change since the baseline (≥ 0), or the higher one without it. */
export const mergeBalance = (local: number, server: number, baseline: number | null): number =>
  baseline === null ? Math.max(local, server) : Math.max(0, server + (local - baseline));

/**
 * This device's progress merged with the account's save. `baseline` is the account's balances
 * that this device's balances already include (null before the first sync with this account).
 */
export function mergeProgress(
  local: ProgressState,
  server: SyncedProgress,
  baseline: Balances | null,
): ProgressState {
  const stars = { ...server.stars };
  for (const [key, value] of Object.entries(local.stars)) {
    const level = Number(key);
    const other = stars[level];
    stars[level] = other === undefined || value > other ? value : other;
  }
  const dailyHistory = mergeHistory(local.dailyHistory, server.dailyHistory);
  const streak = mergeStreak(local, server, dailyHistory);
  const gift =
    server.lastGiftDate !== null &&
    (local.lastGiftDate === null || server.lastGiftDate > local.lastGiftDate)
      ? server
      : local;
  const ownedSkins = union(local.ownedSkins, server.ownedSkins);
  const ownedShapes = union(local.ownedShapes, server.ownedShapes);
  return {
    ...local,
    installDate: server.installDate < local.installDate ? server.installDate : local.installDate,
    level: Math.max(local.level, server.level),
    stars,
    album: { ...server.album, ...local.album },
    albumRewards: union(local.albumRewards, server.albumRewards).sort((a, b) => a - b),
    coins: mergeBalance(local.coins, server.coins, baseline?.coins ?? null),
    hints: mergeBalance(local.hints, server.hints, baseline?.hints ?? null),
    extraPunches: mergeBalance(
      local.extraPunches,
      server.extraPunches,
      baseline?.extraPunches ?? null,
    ),
    ...streak,
    dailyHistory,
    giftDayIndex: gift.giftDayIndex,
    lastGiftDate: gift.lastGiftDate,
    ownedSkins,
    activeSkin:
      local.activeSkin === DEFAULT_SKIN_ID && ownedSkins.includes(server.activeSkin)
        ? server.activeSkin
        : local.activeSkin,
    ownedShapes,
    activeShape:
      local.activeShape === DEFAULT_HOLE_SHAPE_ID && ownedShapes.includes(server.activeShape)
        ? server.activeShape
        : local.activeShape,
    tutorialDone: local.tutorialDone || server.tutorialDone,
    processedTransactions: union(server.processedTransactions, local.processedTransactions),
  };
}

/** Whether two states carry the same cloud save (nothing left to push). */
export const sameCloudProgress = (a: SyncedProgress, b: SyncedProgress): boolean =>
  JSON.stringify(toCloudSave(a, null).progress) === JSON.stringify(toCloudSave(b, null).progress);
