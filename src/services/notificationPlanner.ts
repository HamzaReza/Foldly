/**
 * Local reminder planner (spec §16). Pure: every rule works from the injected `now` and the
 * player's state, so the scheduler can cancel everything and rebuild the plan on each foreground,
 * background and relevant state change (time-zone and DST changes included: times are built from
 * local calendar keys, never by adding hours to a timestamp).
 *
 * Rules
 * - Over the next 3 local days (today and the 2 after): `streak_risk` at 20:00 when a streak of 2
 *   or more is alive that day and its daily is not done; `daily_ready` at 10:30 when the daily is
 *   not done; `gift_ready` at 18:00 when the daily gift is unclaimed.
 * - `comeback` at +24 h, +72 h, +7 d and +14 d after the last time the app was open, with
 *   escalating copy, then nothing more. +72 h and later fall after the 3-day window, so a lapsed
 *   player gets 3 daily reminders, then the +72 h, +7 d and +14 d comebacks (owner, 2026-12-05).
 * - At most one per local day, by priority streak_risk > daily_ready > gift_ready > comeback; a day
 *   that already had a reminder delivered gets no second one.
 * - Never 22:00–08:00 local: a comeback that lands there moves to the next 08:00.
 * - Nothing when notifications are off (the Settings toggle, or no Android permission).
 */
import type { DailyHistory } from '@/game/dailySeed';
import type { NotificationPromptStage } from '@/state/settingsModel';
import { addDays, localDateKey } from '@/utils/date';

export type NotificationKind = 'streak_risk' | 'daily_ready' | 'gift_ready' | 'comeback';

/** Highest first. */
export const NOTIFICATION_PRIORITY: readonly NotificationKind[] = [
  'streak_risk',
  'daily_ready',
  'gift_ready',
  'comeback',
];

/** Local clock times (24 h) of the day-bound reminders. */
export const REMINDER_TIMES = {
  streak_risk: { hour: 20, minute: 0 },
  daily_ready: { hour: 10, minute: 30 },
  gift_ready: { hour: 18, minute: 0 },
} as const satisfies Record<
  Exclude<NotificationKind, 'comeback'>,
  { hour: number; minute: number }
>;

/** Days planned for the day-bound reminders: today and the 2 after it. */
export const PLAN_DAYS = 3;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Comeback steps after the last open: +24 h, +72 h, +7 d, +14 d. */
export const COMEBACK_OFFSETS_MS: readonly number[] = [DAY_MS, 3 * DAY_MS, 7 * DAY_MS, 14 * DAY_MS];

/** Quiet hours: nothing from 22:00 until 08:00 local. */
export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 8;

/** The soft prompt is first offered after this level is won, then once more after the second. */
export const SOFT_PROMPT_FIRST_LEVEL = 3;
export const SOFT_PROMPT_SECOND_LEVEL = 15;

/**
 * The local calendar the plan is laid out in: the device's by default. Tests inject a fixed time
 * zone (Jest cannot change the process zone), which is how DST and zone changes are checked.
 */
export interface LocalCalendar {
  /** Local `YYYY-MM-DD` of an instant. */
  dateKey: (at: number) => string;
  /** Local hour (0–23) of an instant. */
  hour: (at: number) => number;
  /** The instant of a local wall-clock time on a local day. */
  time: (dateKey: string, hour: number, minute: number) => number;
}

export interface PlannerInput {
  now: number;
  /** The Settings toggle and the Android permission together. */
  enabled: boolean;
  /** Stored streak (as of `lastDailyDate`). */
  streak: number;
  lastDailyDate: string | null;
  dailyHistory: DailyHistory;
  lastGiftDate: string | null;
  /** When the app was last open (start of the comeback series). */
  lastOpenAt: number;
  /** When a previously planned reminder was last delivered, or null; its local day is used up. */
  lastDeliveredAt: number | null;
  /** Defaults to the device's calendar. */
  calendar?: LocalCalendar;
}

export interface PlannedNotification {
  kind: NotificationKind;
  /** Delivery time (epoch ms). */
  at: number;
  /** Local day of `at`. */
  dateKey: string;
  /** `streak_risk`: the streak at stake. */
  streak?: number;
  /** `comeback`: step 1–4 (copy escalates with it). */
  step?: number;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Epoch ms of a local clock time on a local calendar day (DST-safe). */
export function localTime(dateKey: string, hour: number, minute: number): number {
  const m = DATE_KEY.exec(dateKey);
  if (m === null) throw new Error(`localTime: not a date key: ${dateKey}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour, minute, 0, 0).getTime();
}

export const deviceCalendar: LocalCalendar = {
  dateKey: localDateKey,
  hour: (at) => new Date(at).getHours(),
  time: localTime,
};

/** Whether a time falls in the 22:00–08:00 local quiet hours. */
export function isQuietHour(at: number, cal: LocalCalendar = deviceCalendar): boolean {
  const hour = cal.hour(at);
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

/** Moves a time out of the quiet hours, to the next 08:00 local; other times are unchanged. */
export function outOfQuietHours(at: number, cal: LocalCalendar = deviceCalendar): number {
  if (!isQuietHour(at, cal)) return at;
  const day = cal.dateKey(at);
  return cal.time(cal.hour(at) >= QUIET_START_HOUR ? addDays(day, 1) : day, QUIET_END_HOUR, 0);
}

function dayBound(input: PlannerInput, today: string, cal: LocalCalendar): PlannedNotification[] {
  const out: PlannedNotification[] = [];
  for (let i = 0; i < PLAN_DAYS; i += 1) {
    const day = addDays(today, i);
    const done = input.dailyHistory[day] !== undefined;
    if (!done) {
      // A streak is alive on `day` only when the last scored daily was the day before.
      if (input.streak >= 2 && input.lastDailyDate === addDays(day, -1)) {
        const { hour, minute } = REMINDER_TIMES.streak_risk;
        out.push({
          kind: 'streak_risk',
          at: cal.time(day, hour, minute),
          dateKey: day,
          streak: input.streak,
        });
      }
      const { hour, minute } = REMINDER_TIMES.daily_ready;
      out.push({ kind: 'daily_ready', at: cal.time(day, hour, minute), dateKey: day });
    }
    if (input.lastGiftDate === null || day > input.lastGiftDate) {
      const { hour, minute } = REMINDER_TIMES.gift_ready;
      out.push({ kind: 'gift_ready', at: cal.time(day, hour, minute), dateKey: day });
    }
  }
  return out;
}

function comebacks(input: PlannerInput, cal: LocalCalendar): PlannedNotification[] {
  if (!Number.isFinite(input.lastOpenAt) || input.lastOpenAt <= 0) return [];
  return COMEBACK_OFFSETS_MS.map((offset, index) => {
    const at = outOfQuietHours(input.lastOpenAt + offset, cal);
    return { kind: 'comeback' as const, at, dateKey: cal.dateKey(at), step: index + 1 };
  });
}

const rank = (kind: NotificationKind): number => NOTIFICATION_PRIORITY.indexOf(kind);

/** The reminders to schedule, in time order: at most one per local day. */
export function planNotifications(input: PlannerInput): PlannedNotification[] {
  if (!input.enabled || !Number.isFinite(input.now)) return [];
  const cal = input.calendar ?? deviceCalendar;
  const today = cal.dateKey(input.now);
  const usedDay =
    input.lastDeliveredAt !== null && input.lastDeliveredAt <= input.now
      ? cal.dateKey(input.lastDeliveredAt)
      : null;
  const candidates = [...dayBound(input, today, cal), ...comebacks(input, cal)].filter(
    (n) => n.at > input.now && !isQuietHour(n.at, cal) && n.dateKey !== usedDay,
  );
  const perDay = new Map<string, PlannedNotification>();
  for (const n of candidates) {
    const kept = perDay.get(n.dateKey);
    if (kept === undefined || rank(n.kind) < rank(kept.kind)) perDay.set(n.dateKey, n);
  }
  return [...perDay.values()].sort((a, b) => a.at - b.at);
}

/** The latest planned time that has passed by `now` (a delivered reminder), or null. */
export function lastDelivered(plannedTimes: readonly number[], now: number): number | null {
  let latest: number | null = null;
  for (const at of plannedTimes) {
    if (Number.isFinite(at) && at <= now && (latest === null || at > latest)) latest = at;
  }
  return latest;
}

/** The app route a reminder opens. */
export const routeFor = (kind: NotificationKind): '/daily' | '/' =>
  kind === 'streak_risk' || kind === 'daily_ready' ? '/daily' : '/';

export interface SoftPromptInput {
  stage: NotificationPromptStage;
  /** The numbered level just won. */
  wonLevel: number;
  /** Notifications already allowed, so there is nothing to ask. */
  granted: boolean;
  /** Android will still show its permission dialog. */
  canAskAgain: boolean;
}

/**
 * Whether to show the soft prompt after a numbered-level win: first after level 3, and once more
 * after level 15 when it was dismissed; never when already allowed or when Android would not ask.
 */
export function softPromptDue({ stage, wonLevel, granted, canAskAgain }: SoftPromptInput): boolean {
  if (granted || !canAskAgain) return false;
  if (stage === 'none') return wonLevel >= SOFT_PROMPT_FIRST_LEVEL;
  if (stage === 'dismissed') return wonLevel >= SOFT_PROMPT_SECOND_LEVEL;
  return false;
}

/** The stage after the player answers the soft prompt. */
export const softPromptAnswered = (
  stage: NotificationPromptStage,
  allowed: boolean,
): NotificationPromptStage => (allowed || stage === 'dismissed' ? 'done' : 'dismissed');
