/**
 * i18next + react-i18next + expo-localization (spec §18). Every UI string goes through `t`.
 * Each language is its core `locales/<lng>.json` plus one file per feature in `locales/<lng>/`
 * (README "i18n convention"), merged by `buildLocale`. A language ships once it is listed in
 * `LOCALES`; the parity test (`__tests__/i18n/locales.test.ts`) then checks it against English.
 */
import { getLocales } from 'expo-localization';
import { createInstance, type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { LanguagePreference } from '@/state/settingsModel';

import { buildLocale, type LocaleTree } from './buildLocale';
import enCore from './locales/en.json';
import { EN_FEATURES } from './locales/en/index';
import esCore from './locales/es.json';
import { ES_FEATURES } from './locales/es/index';
import ptBRCore from './locales/pt-BR.json';
import { PT_BR_FEATURES } from './locales/pt-BR/index';
import frCore from './locales/fr.json';
import { FR_FEATURES } from './locales/fr/index';
import deCore from './locales/de.json';
import { DE_FEATURES } from './locales/de/index';
import itCore from './locales/it.json';
import { IT_FEATURES } from './locales/it/index';
import ruCore from './locales/ru.json';
import { RU_FEATURES } from './locales/ru/index';
import trCore from './locales/tr.json';
import { TR_FEATURES } from './locales/tr/index';
import idCore from './locales/id.json';
import { ID_FEATURES } from './locales/id/index';
import arCore from './locales/ar.json';
import { AR_FEATURES } from './locales/ar/index';
import hiCore from './locales/hi.json';
import { HI_FEATURES } from './locales/hi/index';
import jaCore from './locales/ja.json';
import { JA_FEATURES } from './locales/ja/index';
import koCore from './locales/ko.json';
import { KO_FEATURES } from './locales/ko/index';
import { numberFormatter } from './numbers';
import { installPluralRules } from './pluralRules';

interface LocaleSource {
  core: LocaleTree;
  features: Readonly<Record<string, LocaleTree>>;
}

/**
 * The shipped languages: key = BCP-47 tag stored in settings, in the Settings list order.
 * To add one, import its core file and feature index above and add a line here.
 */
const LOCALES = {
  en: { core: enCore, features: EN_FEATURES },
  es: { core: esCore, features: ES_FEATURES },
  'pt-BR': { core: ptBRCore, features: PT_BR_FEATURES },
  fr: { core: frCore, features: FR_FEATURES },
  de: { core: deCore, features: DE_FEATURES },
  it: { core: itCore, features: IT_FEATURES },
  ru: { core: ruCore, features: RU_FEATURES },
  tr: { core: trCore, features: TR_FEATURES },
  id: { core: idCore, features: ID_FEATURES },
  ar: { core: arCore, features: AR_FEATURES },
  hi: { core: hiCore, features: HI_FEATURES },
  ja: { core: jaCore, features: JA_FEATURES },
  ko: { core: koCore, features: KO_FEATURES },
} as const satisfies Record<string, LocaleSource>;

export type SupportedLanguage = keyof typeof LOCALES;

export const SUPPORTED_LANGUAGES = Object.keys(LOCALES) as SupportedLanguage[];
export const FALLBACK_LANGUAGE: SupportedLanguage = 'en';

export const RESOURCES = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lng) => {
    const { core, features }: LocaleSource = LOCALES[lng];
    return [lng, { translation: buildLocale(core, features) }];
  }),
) as Record<SupportedLanguage, { translation: LocaleTree }>;

/**
 * Where the instance outlives this module. Fast Refresh re-runs this file whenever it or a locale
 * file it imports changes; a fresh `createInstance()` then left every mounted screen subscribed to
 * the old instance (react-i18next binds the one it was handed at init), so a later language change
 * reached only the screens rendered after the reload.
 */
const holder = globalThis as typeof globalThis & { __foldlyI18n?: I18n };

/** The app's single i18next instance, bound to react-i18next on first init. */
export const i18n: I18n = (holder.__foldlyI18n ??= createInstance());

// A re-run after the instance is initialised (Fast Refresh) only swaps in the edited strings.
if (i18n.isInitialized) {
  for (const [lng, bundle] of Object.entries(RESOURCES)) {
    i18n.addResourceBundle(lng, 'translation', bundle.translation, false, true);
  }
}

/** Old Android language codes some devices still report. */
const LEGACY_CODES: Readonly<Record<string, string>> = { in: 'id', iw: 'he', ji: 'yi' };

const parseTag = (tag: string): { full: string; base: string } => {
  const full = tag.trim().replace(/_/g, '-').toLowerCase();
  const head = full.split('-')[0] ?? '';
  return { full, base: LEGACY_CODES[head] ?? head };
};

/**
 * The supported language for a device or stored tag: an exact match first (`pt-BR`), then by
 * language alone (`pt`, `pt-PT` → `pt-BR`; `es-MX` → `es`; `in-ID` → `id`). Pure; exported for
 * tests with any list of languages.
 */
export function matchLanguage<L extends string>(
  tag: string | null | undefined,
  supported: readonly L[],
): L | null {
  if (!tag) return null;
  const { full, base } = parseTag(tag);
  if (full === '') return null;
  const exact = supported.find((lng) => lng.toLowerCase() === full);
  if (exact !== undefined) return exact;
  return supported.find((lng) => parseTag(lng).base === base) ?? null;
}

/** The in-app override wins, then the device's preferred locales, then English. */
export function resolveLanguage(preference: LanguagePreference): SupportedLanguage {
  if (preference !== 'system') {
    const override = matchLanguage(preference, SUPPORTED_LANGUAGES);
    if (override) return override;
  }
  let locales: { languageTag: string; languageCode: string | null }[] = [];
  try {
    locales = getLocales();
  } catch {
    locales = [];
  }
  for (const locale of locales) {
    const match =
      matchLanguage(locale.languageTag, SUPPORTED_LANGUAGES) ??
      matchLanguage(locale.languageCode, SUPPORTED_LANGUAGES);
    if (match) return match;
  }
  return FALLBACK_LANGUAGE;
}

/** Switches i18next to the language `preference` resolves to; returns that language. */
export async function initI18n(preference: LanguagePreference): Promise<SupportedLanguage> {
  const lng = resolveLanguage(preference);
  if (i18n.isInitialized) {
    if (i18n.language !== lng) await i18n.changeLanguage(lng);
    return lng;
  }
  // Hermes on Android has no Intl.PluralRules; i18next needs it for every plural suffix.
  installPluralRules();
  await i18n
    .use(initReactI18next)
    .use(numberFormatter)
    .init({
      resources: RESOURCES,
      lng,
      fallbackLng: FALLBACK_LANGUAGE,
      // Every interpolated number goes through Intl.NumberFormat (`numberFormatter`).
      interpolation: { escapeValue: false, alwaysFormat: true },
      returnNull: false,
    });
  return lng;
}
