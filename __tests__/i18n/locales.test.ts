import { isRTLLanguage } from '../../src/i18n/direction';
import { buildLocale, flattenLocale } from '../../src/i18n/buildLocale';
import {
  i18n,
  initI18n,
  matchLanguage,
  RESOURCES,
  SUPPORTED_LANGUAGES,
} from '../../src/i18n/index';
import { localeParityProblems, placeholdersOf, pluralInfo } from '../../src/i18n/localeParity';
import enCore from '../../src/i18n/locales/en.json';
import { EN_FEATURES } from '../../src/i18n/locales/en/index';
import { formatNumber } from '../../src/i18n/numbers';
import {
  installPluralRules,
  PLURAL_RULE_LANGUAGES,
  pluralCategoriesOf,
  selectPlural,
} from '../../src/i18n/pluralRules';
import { APP_LANGUAGES } from '../../src/ui/settings/languages';

const PLURAL = /_(zero|one|two|few|many|other)$/;

/** Spec §18: the 13 app locales. */
const APP_LOCALES = [
  'en',
  'es',
  'pt-BR',
  'fr',
  'de',
  'it',
  'ru',
  'tr',
  'id',
  'ar',
  'hi',
  'ja',
  'ko',
] as const;

const english = flattenLocale(RESOURCES.en.translation);
const registered = Object.entries(RESOURCES).map(
  ([lng, resource]) => [lng, flattenLocale(resource.translation)] as const,
);

describe('i18n convention', () => {
  test('feature files merge under their namespace next to the core strings', () => {
    const merged = buildLocale({ home: { title: 'Foldly' } }, { home: { gift: 'Gift' } });
    expect(merged).toEqual({ home: { title: 'Foldly', gift: 'Gift' } });
    expect(
      buildLocale({ common: { close: 'Close' } }, { daily: { streak_one: '{{count}} day' } }),
    ).toEqual({ common: { close: 'Close' }, daily: { streak_one: '{{count}} day' } });
  });

  test('a key defined twice is refused, naming the key', () => {
    expect(() => buildLocale({ home: { title: 'A' } }, { home: { title: 'B' } })).toThrow(
      'i18n: "home.title" is defined more than once',
    );
    expect(() => buildLocale({ home: { title: 'A' } }, { home: { title: { x: 'B' } } })).toThrow(
      'home.title',
    );
  });

  test('English: merges cleanly, no empty strings, every plural has _one and _other', () => {
    const flat = flattenLocale(buildLocale(enCore, EN_FEATURES));
    expect(Object.keys(flat).length).toBeGreaterThan(100);
    for (const [key, value] of Object.entries(flat)) {
      expect(value.trim()).not.toBe('');
      if (PLURAL.test(key)) {
        const base = key.replace(PLURAL, '');
        expect(flat[`${base}_one`]).toBeDefined();
        expect(flat[`${base}_other`]).toBeDefined();
        expect(flat[base]).toBeUndefined();
      }
    }
    expect(flat['themes.skins.washi']).toBe('Washi');
    expect(flat['home.title']).toBe('Foldly');
  });
});

describe('locale parity (spec §18)', () => {
  test.each(registered)(
    '%s: same keys as English, its own plural categories, no empty values, same placeholders',
    (lng, flat) => {
      expect(localeParityProblems(english, flat, pluralInfo(lng))).toEqual([]);
    },
  );

  test('all 13 app languages are registered', () => {
    expect([...SUPPORTED_LANGUAGES].sort()).toEqual([...APP_LOCALES].sort());
  });

  test('the Settings list offers exactly the 13 app languages', () => {
    expect(APP_LANGUAGES.map((language) => language.tag)).toEqual([...APP_LOCALES]);
  });
});

describe('locale parity checks', () => {
  const en = {
    'a.title': 'Title',
    'a.coins_one': '{{count}} coin',
    'a.coins_other': '{{count, number}} coins for {{name}}',
  };

  test('placeholders are compared by name, ignoring formats', () => {
    expect(placeholdersOf('{{count, number}} of {{ cap }} by {{name}} {{count}}')).toEqual([
      'cap',
      'count',
      'name',
    ]);
  });

  test('a matching locale has no problems; plural forms are checked against _other', () => {
    const ru = {
      'a.title': 'Заголовок',
      'a.coins_one': '{{count}} монета для {{name}}',
      'a.coins_few': '{{count}} монеты для {{name}}',
      'a.coins_many': '{{count}} монет для {{name}}',
      'a.coins_other': '{{count}} монеты для {{name}}',
    };
    expect(localeParityProblems(en, ru, pluralInfo('ru'))).toEqual([]);
  });

  test('reports missing, extra and empty keys, wrong plural categories and placeholders', () => {
    const broken = {
      'a.extra': 'x',
      'a.coins_one': ' ',
      'a.coins_other': '{{n}} монет',
    };
    expect(localeParityProblems(en, broken, pluralInfo('ru'))).toEqual([
      'missing key "a.title"',
      'extra key "a.extra"',
      'plural "a.coins" has one, other; needs few, many, one, other',
      'empty value "a.coins_one"',
      'placeholders in "a.coins_other" are {n}; English has {count, name}',
    ]);
  });

  test('only a form for exactly one number may leave {{count}} out', () => {
    const ar = {
      'a.title': 'عنوان',
      'a.coins_zero': 'لا عملات لـ {{name}}',
      'a.coins_one': 'عملة واحدة لـ {{name}}',
      'a.coins_two': 'عملتان لـ {{name}}',
      'a.coins_few': '{{count}} عملات لـ {{name}}',
      'a.coins_many': '{{count}} عملة لـ {{name}}',
      'a.coins_other': '{{count}} عملة لـ {{name}}',
    };
    expect(localeParityProblems(en, ar, pluralInfo('ar'))).toEqual([]);
    // Russian "one" also covers 21, 31, …: the number must be shown.
    const ru = {
      'a.title': 'Заголовок',
      'a.coins_one': 'одна монета для {{name}}',
      'a.coins_few': '{{count}} монеты для {{name}}',
      'a.coins_many': '{{count}} монет для {{name}}',
      'a.coins_other': '{{count}} монеты для {{name}}',
    };
    expect(localeParityProblems(en, ru, pluralInfo('ru'))).toEqual([
      'placeholders in "a.coins_one" are {name}; English has {count, name}',
    ]);
  });
});

describe('plural rules for Hermes (no Intl.PluralRules on Android)', () => {
  const samples = [
    ...Array.from({ length: 1201 }, (_, n) => n),
    1_000_000,
    2_000_000,
    1_000_001,
    0.5,
    1.5,
    2.25,
    101.5,
  ];

  test.each(APP_LOCALES)('%s matches the CLDR rules in Node', (lng) => {
    const reference = new Intl.PluralRules(lng);
    expect([...pluralCategoriesOf(lng)].sort()).toEqual(
      [...reference.resolvedOptions().pluralCategories].sort(),
    );
    for (const n of samples) expect([n, selectPlural(lng, n)]).toEqual([n, reference.select(n)]);
  });

  test('every app language has its own rule', () => {
    for (const lng of APP_LOCALES) {
      expect(PLURAL_RULE_LANGUAGES).toContain(lng.split('-')[0]);
    }
  });

  test('installs only when the engine has none, and then drives i18next plurals', async () => {
    expect(installPluralRules({ Intl: { PluralRules: Intl.PluralRules } })).toBe(false);
    const hermesIntl: { PluralRules?: typeof Intl.PluralRules } = {};
    expect(installPluralRules({ Intl: hermesIntl })).toBe(true);
    const Rules = hermesIntl.PluralRules!;
    expect(new Rules('ru').select(22)).toBe('few');
    expect(new Rules('ar-EG').resolvedOptions().pluralCategories).toEqual([
      'zero',
      'one',
      'two',
      'few',
      'many',
      'other',
    ]);

    // i18next with the polyfill in place of Intl.PluralRules (as on Hermes).
    const original = Intl.PluralRules;
    try {
      Object.defineProperty(Intl, 'PluralRules', { value: Rules, configurable: true });
      await initI18n('en');
      const t = i18n.getFixedT('ru');
      i18n.addResourceBundle('ru', 'test', {
        n_one: '{{count}} одна',
        n_few: '{{count}} несколько',
        n_many: '{{count}} много',
        n_other: '{{count}} дробь',
      });
      i18n.addResourceBundle('ar', 'test', {
        n_zero: 'صفر',
        n_one: 'واحد',
        n_two: 'اثنان',
        n_few: '{{count}} قليل',
        n_many: '{{count}} كثير',
        n_other: '{{count}} أخرى',
      });
      i18n.services.pluralResolver.clearCache();
      expect(t('test:n', { count: 21 })).toBe('21 одна');
      expect(t('test:n', { count: 3 })).toBe('3 несколько');
      expect(t('test:n', { count: 11 })).toBe('11 много');
      const ar = i18n.getFixedT('ar');
      expect([0, 1, 2, 5, 11, 100].map((count) => ar('test:n', { count }))).toEqual([
        'صفر',
        'واحد',
        'اثنان',
        '5 قليل',
        '11 كثير',
        '100 أخرى',
      ]);
    } finally {
      Object.defineProperty(Intl, 'PluralRules', { value: original, configurable: true });
      i18n.services.pluralResolver.clearCache();
      i18n.removeResourceBundle('ru', 'test');
      i18n.removeResourceBundle('ar', 'test');
    }
  });
});

describe('language resolution, direction and numbers', () => {
  test('device and stored tags map onto the app languages', () => {
    const all = [...APP_LOCALES];
    expect(matchLanguage('pt-BR', all)).toBe('pt-BR');
    expect(matchLanguage('pt-PT', all)).toBe('pt-BR');
    expect(matchLanguage('pt', all)).toBe('pt-BR');
    expect(matchLanguage('pt_br', all)).toBe('pt-BR');
    expect(matchLanguage('es-MX', all)).toBe('es');
    expect(matchLanguage('ar-EG', all)).toBe('ar');
    expect(matchLanguage('in-ID', all)).toBe('id');
    expect(matchLanguage('zh-CN', all)).toBeNull();
    expect(matchLanguage('', all)).toBeNull();
    expect(matchLanguage(null, all)).toBeNull();
    expect(matchLanguage('ja', ['en'])).toBeNull();
  });

  test('Arabic is the only right-to-left app language', () => {
    expect(APP_LOCALES.filter(isRTLLanguage)).toEqual(['ar']);
    expect(isRTLLanguage('ar-SA')).toBe(true);
  });

  test('numbers use the language grouping with Latin digits', () => {
    expect(formatNumber(12345, 'en')).toBe('12,345');
    expect(formatNumber(12345, 'de')).toBe('12.345');
    expect(formatNumber(12345, 'ar')).toMatch(/^12.345$/);
    expect(formatNumber(7, 'ar')).toBe('7');
  });

  test('every interpolated number is formatted, with or without ", number"', async () => {
    await initI18n('en');
    i18n.addResourceBundle('de', 'test', { a: '{{n}} / {{m, number}} / {{s}}' });
    expect(i18n.getFixedT('de')('test:a', { n: 1234, m: 5678, s: 'x' })).toBe('1.234 / 5.678 / x');
    i18n.removeResourceBundle('de', 'test');
  });
});
