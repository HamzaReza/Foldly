/**
 * Local calendar dates as `YYYY-MM-DD` keys (spec §7.8, §8). Every daily rule (puzzle seed, streak,
 * gift) works on these keys, never on timestamps, so a time-zone change only changes which key is
 * "today". Keys compare correctly as plain strings.
 */

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const pad = (n: number): string => String(n).padStart(2, '0');

const keyOf = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The player's local calendar date at `now`. */
export const localDateKey = (now: number): string => keyOf(new Date(now));

/** A real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30 and the like). */
export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_KEY.exec(value);
  if (m === null) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Calendar arithmetic on a key (UTC internally, so DST never shifts the result). */
export function addDays(dateKey: string, days: number): string {
  const m = DATE_KEY.exec(dateKey);
  if (m === null) throw new Error(`addDays: not a date key: ${dateKey}`);
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const a = DATE_KEY.exec(from);
  const b = DATE_KEY.exec(to);
  if (a === null || b === null) throw new Error(`daysBetween: not a date key: ${from} / ${to}`);
  const ta = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const tb = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((tb - ta) / DAY_MS);
}

/** Milliseconds from `now` until the next local midnight (at least 1). */
export function msUntilNextLocalMidnight(now: number): number {
  const d = new Date(now);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  return Math.max(1, next.getTime() - now);
}
