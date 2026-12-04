/**
 * CLDR cardinal plural rules for the 13 app languages, and a minimal `Intl.PluralRules` built on
 * them. i18next picks a plural suffix (`_one`, `_few`, …) with `Intl.PluralRules`, but Hermes on
 * Android only ships `Intl.Collator`, `Intl.DateTimeFormat` and `Intl.NumberFormat`. Without
 * PluralRules i18next falls back to English's one/other everywhere, so Russian and Arabic get the
 * wrong forms and Japanese, Korean and Indonesian (which only have `_other`) show English for 1.
 * `installPluralRules` fills the gap only when the engine has no PluralRules of its own; Jest runs
 * on Node's full Intl and checks these rules against it.
 */
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

interface Operands {
  /** Absolute value. */
  n: number;
  /** Integer digits. */
  i: number;
  /** Number of visible fraction digits. */
  v: number;
}

const operands = (value: number): Operands => {
  const n = Math.abs(value);
  const text = String(n);
  const dot = text.indexOf('.');
  return { n, i: Math.floor(n), v: dot === -1 || text.includes('e') ? 0 : text.length - dot - 1 };
};

const inRange = (x: number, from: number, to: number): boolean =>
  Number.isInteger(x) && x >= from && x <= to;

/** CLDR "many" for es/fr/it/pt: whole millions (1 000 000, 2 000 000, …). */
const isMillions = ({ i, v }: Operands): boolean => v === 0 && i !== 0 && i % 1_000_000 === 0;

interface LanguageRule {
  categories: readonly PluralCategory[];
  select: (o: Operands) => PluralCategory;
}

const ONE_OTHER_INTEGER: LanguageRule = {
  // en, de, it (without many): one = i is 1 and no fraction digits.
  categories: ['one', 'other'],
  select: ({ i, v }) => (i === 1 && v === 0 ? 'one' : 'other'),
};

const OTHER_ONLY: LanguageRule = { categories: ['other'], select: () => 'other' };

const RULES: Readonly<Record<string, LanguageRule>> = {
  en: ONE_OTHER_INTEGER,
  de: ONE_OTHER_INTEGER,
  it: {
    categories: ['one', 'many', 'other'],
    select: (o) => (o.i === 1 && o.v === 0 ? 'one' : isMillions(o) ? 'many' : 'other'),
  },
  es: {
    categories: ['one', 'many', 'other'],
    select: (o) => (o.n === 1 ? 'one' : isMillions(o) ? 'many' : 'other'),
  },
  fr: {
    categories: ['one', 'many', 'other'],
    select: (o) => (o.i === 0 || o.i === 1 ? 'one' : isMillions(o) ? 'many' : 'other'),
  },
  pt: {
    categories: ['one', 'many', 'other'],
    select: (o) => (o.i === 0 || o.i === 1 ? 'one' : isMillions(o) ? 'many' : 'other'),
  },
  tr: { categories: ['one', 'other'], select: ({ n }) => (n === 1 ? 'one' : 'other') },
  hi: {
    categories: ['one', 'other'],
    select: ({ i, n }) => (i === 0 || n === 1 ? 'one' : 'other'),
  },
  ru: {
    categories: ['one', 'few', 'many', 'other'],
    select: ({ i, v }) => {
      if (v !== 0) return 'other';
      const mod10 = i % 10;
      const mod100 = i % 100;
      if (mod10 === 1 && mod100 !== 11) return 'one';
      if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return 'few';
      return 'many';
    },
  },
  ar: {
    categories: ['zero', 'one', 'two', 'few', 'many', 'other'],
    select: ({ n }) => {
      if (n === 0) return 'zero';
      if (n === 1) return 'one';
      if (n === 2) return 'two';
      const mod100 = n % 100;
      if (inRange(mod100, 3, 10)) return 'few';
      if (inRange(mod100, 11, 99)) return 'many';
      return 'other';
    },
  },
  id: OTHER_ONLY,
  ja: OTHER_ONLY,
  ko: OTHER_ONLY,
};

const baseLanguage = (locale: string): string =>
  locale.toLowerCase().replace('_', '-').split('-')[0] ?? '';

const ruleFor = (locale: string): LanguageRule => RULES[baseLanguage(locale)] ?? ONE_OTHER_INTEGER;

/** The plural category of `count` in `locale` (unknown languages use English's rule). */
export const selectPlural = (locale: string, count: number): PluralCategory =>
  ruleFor(locale).select(operands(count));

/** Every category `locale` distinguishes, in CLDR order (zero, one, two, few, many, other). */
export const pluralCategoriesOf = (locale: string): readonly PluralCategory[] =>
  ruleFor(locale).categories;

/** The language codes this file has rules for. */
export const PLURAL_RULE_LANGUAGES = Object.keys(RULES);

/**
 * Cardinal-only `Intl.PluralRules` covering what i18next uses: `select` and
 * `resolvedOptions().pluralCategories`. Ordinal rules are not needed by the app.
 */
class CardinalPluralRules {
  private readonly locale: string;

  constructor(locales?: string | readonly string[]) {
    const first = typeof locales === 'string' ? locales : locales?.[0];
    this.locale = first ?? 'en';
  }

  select(count: number): PluralCategory {
    return selectPlural(this.locale, count);
  }

  resolvedOptions(): { locale: string; type: 'cardinal'; pluralCategories: PluralCategory[] } {
    return {
      locale: this.locale,
      type: 'cardinal',
      pluralCategories: [...pluralCategoriesOf(this.locale)],
    };
  }

  static supportedLocalesOf(locales: string | readonly string[]): string[] {
    const list = typeof locales === 'string' ? [locales] : [...locales];
    return list.filter((locale) => baseLanguage(locale) in RULES);
  }
}

/**
 * Installs `CardinalPluralRules` as `Intl.PluralRules` when the engine has none (Hermes on
 * Android). Returns whether it did. Call before i18next initialises.
 */
export function installPluralRules(target: { Intl?: unknown } = globalThis): boolean {
  const intl = target.Intl as { PluralRules?: unknown } | undefined;
  if (intl === undefined || typeof intl.PluralRules === 'function') return false;
  Object.defineProperty(intl, 'PluralRules', {
    value: CardinalPluralRules,
    writable: true,
    configurable: true,
    enumerable: false,
  });
  return true;
}
