/**
 * The daily puzzle and its streak (spec §7.8, §8), pure. Every rule works on local `YYYY-MM-DD`
 * date keys (`src/utils/date.ts`):
 *
 * - Level: `getDailyLevel(dateKey)` builds the same level on every device (and on the server)
 *   from `generateDailyLevel`, seeded by the date key.
 * - One scored attempt per day: the first win for a date is scored (dailyHistory entry, coins,
 *   streak). Any later win for that date, or for a date before the last scored one (clock moved
 *   back, or a time-zone change replays an earlier date), is unscored practice.
 * - Streak: consecutive local days with a scored daily. Scoring the day after `lastDailyDate`
 *   extends it; any gap starts again at 1. A time-zone change does not matter by itself: only the
 *   sequence of date keys does.
 * - Shown streak: the stored streak while it can still be extended (last scored today or
 *   yesterday, or a clock that went backwards); 0 once a day has been missed.
 * - Every 7th consecutive day the daily also opens a chest (`streakChest` in economy.ts).
 */
import { daysToNextChest, streakChest } from '@/config/economy';
import { addDays, isDateKey } from '@/utils/date';
import { generateDailyLevel, type Level, type Stars } from '@shared/fold';

export { addDays, daysBetween, isDateKey, localDateKey } from '@/utils/date';

export interface DailyRecord {
  actions: number;
  stars: Stars;
  /** Accepted by the server's replay check (Phase 3); false until then. */
  verified: boolean;
}

export type DailyHistory = Readonly<Record<string, DailyRecord>>;

/** The daily history keeps at most this many most recent days. */
export const DAILY_HISTORY_MAX = 400;

const dailyCache = new Map<string, Level>();

/** Today's (or any date's) daily level; built once per date and cached for the session. */
export function getDailyLevel(dateKey: string): Level {
  if (!isDateKey(dateKey)) throw new Error(`getDailyLevel: not a date key: ${dateKey}`);
  const cached = dailyCache.get(dateKey);
  if (cached !== undefined) return cached;
  const level = generateDailyLevel(dateKey);
  dailyCache.set(dateKey, level);
  return level;
}

export interface StreakState {
  streak: number;
  bestStreak: number;
  lastDailyDate: string | null;
}

/** Whether a win on the daily for `dateKey` would be scored (else it is practice). */
export function isDailyScorable(
  state: StreakState & { dailyHistory: DailyHistory },
  dateKey: string,
): boolean {
  if (!isDateKey(dateKey)) return false;
  if (state.dailyHistory[dateKey] !== undefined) return false;
  return state.lastDailyDate === null || dateKey > state.lastDailyDate;
}

/** The streak after scoring the daily for `dateKey` (call only when it is scorable). */
export function nextStreak(state: StreakState, dateKey: string): number {
  if (state.lastDailyDate !== null && addDays(state.lastDailyDate, 1) === dateKey) {
    return state.streak + 1;
  }
  return 1;
}

/** The streak to show on `today`: 0 once a day was missed, otherwise the stored streak. */
export function displayStreak(state: StreakState, today: string): number {
  if (state.lastDailyDate === null) return 0;
  if (state.lastDailyDate >= addDays(today, -1)) return state.streak;
  return 0;
}

export type DailyStatus = 'open' | 'done';

/** `done` once today's daily has been scored; practice stays available either way. */
export const dailyStatus = (history: DailyHistory, today: string): DailyStatus =>
  history[today] !== undefined ? 'done' : 'open';

/**
 * Scored dailies still needed for the next chest, today's included while it is open: a streak of
 * 6 kept alive from yesterday with today open is 1 away; right after the day-7 chest it is 7.
 */
export const chestCountdown = (state: StreakState, today: string): number =>
  daysToNextChest(displayStreak(state, today));

/** The chest reaching `streak` earns, or null. */
export const chestFor = streakChest;

/** Keeps the newest `DAILY_HISTORY_MAX` days. */
export function pruneDailyHistory(
  history: Record<string, DailyRecord>,
): Record<string, DailyRecord> {
  const keys = Object.keys(history);
  if (keys.length <= DAILY_HISTORY_MAX) return history;
  const keep = keys.sort().slice(-DAILY_HISTORY_MAX);
  const out: Record<string, DailyRecord> = {};
  for (const k of keep) out[k] = history[k]!;
  return out;
}
