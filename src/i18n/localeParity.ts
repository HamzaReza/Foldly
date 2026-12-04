/**
 * Locale-parity checks (spec §18), pure: a translated locale must have English's keys (plural keys
 * by base, each with exactly its own language's plural categories), no empty values and the same
 * `{{placeholders}}`. `__tests__/i18n/locales.test.ts` runs them for every registered language.
 */
import type { PluralCategory } from './pluralRules';

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const PLACEHOLDER = /\{\{\s*([^,}\s]+)\s*(?:,[^}]*)?\}\}/g;

export interface PluralKey {
  base: string;
  category: PluralCategory;
}

/** `daily.streak_few` → `{ base: 'daily.streak', category: 'few' }`; null for a plain key. */
export function splitPluralKey(key: string): PluralKey | null {
  const match = PLURAL_SUFFIX.exec(key);
  if (match === null) return null;
  return { base: key.slice(0, match.index), category: match[1] as PluralCategory };
}

/** The variable names a string interpolates, sorted and de-duplicated (formats ignored). */
export function placeholdersOf(value: string): string[] {
  const names = new Set<string>();
  for (const match of value.matchAll(PLACEHOLDER)) names.add(match[1] ?? '');
  return [...names].sort();
}

interface LocaleShape {
  /** Plain (non-plural) keys. */
  plain: Set<string>;
  /** Plural base → the categories present. */
  plurals: Map<string, Set<PluralCategory>>;
}

function shapeOf(flat: Readonly<Record<string, string>>): LocaleShape {
  const plain = new Set<string>();
  const plurals = new Map<string, Set<PluralCategory>>();
  for (const key of Object.keys(flat)) {
    const plural = splitPluralKey(key);
    if (plural === null) {
      plain.add(key);
    } else {
      const categories = plurals.get(plural.base) ?? new Set<PluralCategory>();
      categories.add(plural.category);
      plurals.set(plural.base, categories);
    }
  }
  return { plain, plurals };
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, index) => item === b[index]);

export interface PluralInfo {
  /** The categories the language distinguishes (`Intl.PluralRules#resolvedOptions`). */
  categories: readonly PluralCategory[];
  /**
   * Categories that match exactly one number (Arabic zero/one/two, English one): their form may
   * name the amount in words and leave `{{count}}` out.
   */
  exactCategories: ReadonlySet<PluralCategory>;
}

/** Plural facts for `lng` from an `Intl.PluralRules` implementation. */
export function pluralInfo(
  lng: string,
  PluralRules: typeof Intl.PluralRules = Intl.PluralRules,
): PluralInfo {
  const rules = new PluralRules(lng);
  const categories = rules.resolvedOptions().pluralCategories as PluralCategory[];
  const hits = new Map<PluralCategory, number>();
  for (let n = 0; n <= 1000; n += 1) {
    const category = rules.select(n) as PluralCategory;
    hits.set(category, (hits.get(category) ?? 0) + 1);
  }
  const exactCategories = new Set(categories.filter((category) => hits.get(category) === 1));
  return { categories, exactCategories };
}

/**
 * Every way `locale` (flattened) differs from `english` (flattened). Empty means in parity.
 * Plural forms are compared with English's `_other`.
 */
export function localeParityProblems(
  english: Readonly<Record<string, string>>,
  locale: Readonly<Record<string, string>>,
  plural: PluralInfo,
): string[] {
  const problems: string[] = [];
  const en = shapeOf(english);
  const other = shapeOf(locale);

  for (const key of en.plain) {
    if (!other.plain.has(key)) problems.push(`missing key "${key}"`);
  }
  for (const key of other.plain) {
    if (!en.plain.has(key)) problems.push(`extra key "${key}"`);
  }

  const expected = [...plural.categories].sort();
  for (const base of en.plurals.keys()) {
    const present = other.plurals.get(base);
    if (present === undefined) {
      problems.push(`missing plural "${base}" (needs ${expected.join(', ')})`);
      continue;
    }
    const got = [...present].sort();
    if (!sameList(got, expected)) {
      problems.push(`plural "${base}" has ${got.join(', ')}; needs ${expected.join(', ')}`);
    }
  }
  for (const base of other.plurals.keys()) {
    if (!en.plurals.has(base)) problems.push(`extra plural "${base}"`);
  }

  for (const [key, value] of Object.entries(locale)) {
    if (value.trim() === '') {
      problems.push(`empty value "${key}"`);
      continue;
    }
    const pluralKey = splitPluralKey(key);
    const englishKey = pluralKey === null ? key : `${pluralKey.base}_other`;
    const englishValue = english[englishKey];
    if (englishValue === undefined) continue;
    const want = placeholdersOf(englishValue);
    const got = placeholdersOf(value);
    if (sameList(got, want)) continue;
    // A form for exactly one number may spell the amount out ("يوم واحد") instead of {{count}}.
    const countOptional =
      pluralKey !== null &&
      plural.exactCategories.has(pluralKey.category) &&
      want.includes('count');
    if (
      countOptional &&
      sameList(
        got,
        want.filter((name) => name !== 'count'),
      )
    )
      continue;
    problems.push(
      `placeholders in "${key}" are {${got.join(', ')}}; English has {${want.join(', ')}}`,
    );
  }
  return problems;
}
