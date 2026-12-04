/**
 * Pure rules of the verified daily leaderboard (spec §20.5). No Firebase imports, so every rule is
 * unit tested directly; submitDailyScore.ts only wires them to Firestore.
 */
import { daysBetween, isDateKey } from '../shared/date';
import {
  generateDailyLevel,
  MAX_REPLAY_ACTIONS,
  starsFor,
  validateReplay,
  type Level,
  type ReplayResult,
  type Stars,
} from '../shared/fold';

/** Submissions allowed per uid per date key (accepted or not). */
export const MAX_SUBMISSIONS_PER_DAY = 5;

/** Shown when the auth token has no usable name. */
export const DEFAULT_DISPLAY_NAME = 'Player';

/** The first name is cut to this many characters (code points). */
export const FIRST_NAME_MAX = 20;

export interface SubmitInput {
  dateKey: string;
  actions: unknown[];
  region: string | null;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** `region` is kept only as an ISO 3166-1 alpha-2 code in upper case; anything else is null. */
export const normalizeRegion = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : null;

/**
 * The callable's payload `{ dateKey, actions, region }`, or null when its shape is wrong. Each
 * action's shape is checked later by `validateReplay`, which rejects the whole replay on any bad one.
 */
export function parseSubmitInput(data: unknown): SubmitInput | null {
  if (!isPlainObject(data)) return null;
  const { dateKey, actions, region } = data;
  if (!isDateKey(dateKey)) return null;
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > MAX_REPLAY_ACTIONS) {
    return null;
  }
  return { dateKey, actions, region: normalizeRegion(region) };
}

/** The UTC calendar date at `nowMs` as a `YYYY-MM-DD` key. */
export const utcDateKey = (nowMs: number): string => new Date(nowMs).toISOString().slice(0, 10);

/**
 * A daily may be submitted for the UTC date ±1 day, which covers every time zone's local date
 * (UTC−12 to UTC+14) for the day it was played.
 */
export const isInSubmitWindow = (dateKey: string, nowMs: number): boolean =>
  isDateKey(dateKey) && Math.abs(daysBetween(utcDateKey(nowMs), dateKey)) <= 1;

const levelCache = new Map<string, Level>();

/** The daily level for `dateKey`, built with the shared generator (cached; only ~3 dates are live). */
export function dailyLevel(dateKey: string): Level {
  const cached = levelCache.get(dateKey);
  if (cached !== undefined) return cached;
  if (levelCache.size >= 8) levelCache.clear();
  const level = generateDailyLevel(dateKey);
  levelCache.set(dateKey, level);
  return level;
}

export type ScoreResult =
  | { ok: true; actions: number; stars: Stars }
  | { ok: false; reason: NonNullable<ReplayResult['reason']> | 'not_won' };

/** Replays `actions` on the daily level: only a win within the punch cap and the action limit scores. */
export function scoreReplay(dateKey: string, actions: unknown[]): ScoreResult {
  const level = dailyLevel(dateKey);
  const result = validateReplay(level, { actions });
  if (!result.ok) return { ok: false, reason: result.reason ?? 'bad_action' };
  if (!result.won) return { ok: false, reason: 'not_won' };
  return { ok: true, actions: result.actions, stars: starsFor(result.actions, level.parActions) };
}

/** Drops control and format characters and collapses whitespace. */
const cleanName = (s: string): string =>
  s
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();

/**
 * The public leaderboard name: first name plus last initial ("Ada L."), the first name alone for a
 * one-word name, or "Player" when the token has no name. Never the full surname.
 */
export function displayNameFrom(name: unknown): string {
  if (typeof name !== 'string') return DEFAULT_DISPLAY_NAME;
  const parts = cleanName(name)
    .split(' ')
    .filter((p) => p.length > 0);
  const first = parts[0];
  if (first === undefined) return DEFAULT_DISPLAY_NAME;
  const firstName = Array.from(first).slice(0, FIRST_NAME_MAX).join('');
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  const initial = last === undefined ? undefined : Array.from(last)[0];
  if (initial === undefined || !/\p{L}/u.test(initial)) return firstName;
  return `${firstName} ${initial.toUpperCase()}.`;
}

export interface StoredScore {
  actions: number;
  stars: number;
}

/** Only strictly fewer actions replace a stored entry, so a tie keeps the earlier createdAt. */
export const isBetterScore = (actions: number, existing: StoredScore | null): boolean =>
  existing === null || actions < existing.actions;

/** Reads a stored entry's score; null when the document is missing or malformed. */
export function storedScore(data: unknown): StoredScore | null {
  if (!isPlainObject(data)) return null;
  const { actions, stars } = data;
  if (typeof actions !== 'number' || !Number.isInteger(actions)) return null;
  if (typeof stars !== 'number' || !Number.isInteger(stars)) return null;
  return { actions, stars };
}
