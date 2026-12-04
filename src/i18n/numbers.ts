/**
 * Number formatting for the UI (spec §18: Intl.NumberFormat for numbers). Grouping follows the
 * language (1,234 / 1.234 / 1 234); digits are always Latin so every number on a screen looks the
 * same, whether it went through Intl, i18next or the canvas (DECISIONS: Latin digits in Arabic).
 * Hermes on Android ships Intl.NumberFormat, including the `numberingSystem` option.
 */
import type { FormatterModule } from 'i18next';

const cache = new Map<string, Intl.NumberFormat>();

function formatterFor(lng: string): Intl.NumberFormat {
  let formatter = cache.get(lng);
  if (formatter === undefined) {
    try {
      formatter = new Intl.NumberFormat(lng, { numberingSystem: 'latn' });
    } catch {
      formatter = new Intl.NumberFormat('en');
    }
    cache.set(lng, formatter);
  }
  return formatter;
}

/** `value` formatted for `lng`, e.g. `formatNumber(12345, 'de')` → `"12.345"`. */
export const formatNumber = (value: number, lng: string): string => formatterFor(lng).format(value);

/**
 * i18next formatter: every number interpolated into a string goes through `formatNumber`, with
 * or without the `, number` format (`{{count}}` and `{{count, number}}` render the same). Other
 * values and formats pass through unchanged; the app uses no other i18next formats.
 */
export const numberFormatter: FormatterModule = {
  type: 'formatter',
  init: () => undefined,
  // i18next types `format` as returning a string but passes non-strings through unchanged.
  format: (value: unknown, format?: string, lng?: string): string =>
    typeof value === 'number' && (format === undefined || format === 'number')
      ? formatNumber(value, lng ?? 'en')
      : (value as string),
  add: () => undefined,
  addCached: () => undefined,
};
