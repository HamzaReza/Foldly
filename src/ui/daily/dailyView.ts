/**
 * What the Daily screen shows, derived purely from the progress and game stores (spec §8, §12.4):
 * the month calendar of completed days, the day-7 chest progress, the share text and the chest's
 * reward lines. No React here; the screen derives these inside `useMemo`.
 */
import { STREAK_CHEST_EVERY, type Reward } from '@/config/economy';
import { addDays, daysBetween, type DailyHistory } from '@/game/dailySeed';
import { buildShareText, type ReplayAction, type Stars } from '@shared/fold';

export interface Month {
  year: number;
  /** 1–12. */
  month: number;
}

const pad = (n: number): string => String(n).padStart(2, '0');

export const monthOf = (dateKey: string): Month => ({
  year: Number(dateKey.slice(0, 4)),
  month: Number(dateKey.slice(5, 7)),
});

/** Months compare as year × 12 + month. */
const monthIndex = (m: Month): number => m.year * 12 + (m.month - 1);

export function shiftMonth(m: Month, delta: number): Month {
  const index = monthIndex(m) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export const compareMonths = (a: Month, b: Month): number => monthIndex(a) - monthIndex(b);

export const firstDayOf = (m: Month): string => `${m.year}-${pad(m.month)}-01`;

/** Number of days in the month. */
export const daysInMonth = (m: Month): number =>
  daysBetween(firstDayOf(m), firstDayOf(shiftMonth(m, 1)));

/** Weekday of a date key, Monday = 0 … Sunday = 6 (calendar weeks start on Monday, ISO 8601). */
export function weekdayOf(dateKey: string): number {
  // 2024-01-01 was a Monday.
  const days = daysBetween('2024-01-01', dateKey);
  return ((days % 7) + 7) % 7;
}

/**
 * The month as weeks of 7 cells, Monday first; cells outside the month are null. Always whole
 * weeks (4–6 rows).
 */
export function monthGrid(m: Month): (string | null)[][] {
  const first = firstDayOf(m);
  const lead = weekdayOf(first);
  const total = daysInMonth(m);
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 0; d < total; d++) cells.push(addDays(first, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The earliest month the calendar pages back to: the oldest completed day, or this month. */
export function earliestMonth(history: DailyHistory, today: string): Month {
  let earliest = today;
  for (const key of Object.keys(history)) if (key < earliest) earliest = key;
  return monthOf(earliest);
}

/** Completed days in a month (for the calendar's summary line and tests). */
export function completedInMonth(history: DailyHistory, m: Month): number {
  const prefix = `${m.year}-${pad(m.month)}-`;
  return Object.keys(history).filter((k) => k.startsWith(prefix)).length;
}

export interface ChestProgress {
  /** Filled pips, 0–7. */
  filled: number;
  /** Scored dailies still needed for the next chest. */
  remaining: number;
  /** Today's daily opened the chest. */
  openedToday: boolean;
}

/**
 * Day-7 chest progress from the shown streak (0 after a missed day): the pips fill with the
 * streak's position in its 7-day cycle; right after the 7th day they stay full for the rest of
 * that day, then start again.
 */
export function chestProgress(shownStreak: number, doneToday: boolean): ChestProgress {
  const streak = Math.max(0, Math.floor(shownStreak));
  const position = streak % STREAK_CHEST_EVERY;
  const openedToday = doneToday && streak > 0 && position === 0;
  return {
    filled: openedToday ? STREAK_CHEST_EVERY : position,
    remaining: STREAK_CHEST_EVERY - position,
    openedToday,
  };
}

export interface ShareInputs {
  dateKey: string;
  stars: Stars;
  /** Localized "N actions". */
  actionsText: string;
  /** The scored replay; absent when it was lost, then only the header line is shared. */
  replay: readonly ReplayAction[] | undefined;
}

/** The share text for a scored daily (shared/fold `buildShareText`; never reveals the folds). */
export function dailyShareText({ dateKey, stars, actionsText, replay }: ShareInputs): string {
  return buildShareText({ dateKey, stars, actionsText, actions: replay ?? [] }).trimEnd();
}

export type RewardLineKey = 'win.coins' | 'daily.rewardHints' | 'daily.rewardExtraPunches';

export interface RewardLine {
  key: RewardLineKey;
  count: number;
}

/** The non-zero parts of a reward as translatable lines (coins, hints, Extra Punches). */
export function rewardLines(reward: Reward): RewardLine[] {
  const lines: RewardLine[] = [];
  if (reward.coins > 0) lines.push({ key: 'win.coins', count: reward.coins });
  if (reward.hints > 0) lines.push({ key: 'daily.rewardHints', count: reward.hints });
  if (reward.extraPunches > 0) {
    lines.push({ key: 'daily.rewardExtraPunches', count: reward.extraPunches });
  }
  return lines;
}

/** Formats a date key for display in `language` (local calendar date, no time-zone shift). */
export function formatDateKey(
  dateKey: string,
  language: string,
  options: Intl.DateTimeFormatOptions,
): string {
  const { year, month } = monthOf(dateKey);
  const day = Number(dateKey.slice(8, 10));
  // Noon UTC formatted in UTC, so the calendar date never moves with the device's time zone.
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  try {
    // Latin digits in every language, as `formatNumber` does (row 94). Both the tag extension and
    // the option, since Android's Hermes Intl may honour only one of them.
    return new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
      ...options,
      timeZone: 'UTC',
      numberingSystem: 'latn',
    }).format(date);
  } catch {
    return dateKey;
  }
}

/** Narrow weekday names, Monday first, in `language`. */
export function weekdayNames(language: string): string[] {
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, i) =>
    formatDateKey(addDays('2024-01-01', i), language, { weekday: 'narrow' }),
  );
}
