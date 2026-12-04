/**
 * i18next + react-i18next + expo-localization (spec §18). Every UI string goes through `t`.
 * Phase 1 ships English only; the other 12 locales arrive in Phase 2 (docs/DECISIONS.md), at which
 * point they are added to `RESOURCES` and the device language picks among them.
 */
import { getLocales } from 'expo-localization';
import { createInstance, type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { LanguagePreference } from '@/state/settingsModel';

import en from './locales/en.json';

export const RESOURCES = {
  en: { translation: en },
} as const;

export type SupportedLanguage = keyof typeof RESOURCES;

export const SUPPORTED_LANGUAGES = Object.keys(RESOURCES) as SupportedLanguage[];
export const FALLBACK_LANGUAGE: SupportedLanguage = 'en';

/** The app's single i18next instance, bound to react-i18next on first init. */
export const i18n: I18n = createInstance();

const matchTag = (tag: string | null | undefined): SupportedLanguage | null => {
  if (!tag) return null;
  const base = tag.toLowerCase().split('-')[0] ?? '';
  return SUPPORTED_LANGUAGES.find((lng) => lng === tag || lng === base) ?? null;
};

/** The in-app override wins, then the device's preferred locales, then English. */
export function resolveLanguage(preference: LanguagePreference): SupportedLanguage {
  if (preference !== 'system') {
    const override = matchTag(preference);
    if (override) return override;
  }
  let locales: { languageTag: string; languageCode: string | null }[] = [];
  try {
    locales = getLocales();
  } catch {
    locales = [];
  }
  for (const locale of locales) {
    const match = matchTag(locale.languageTag) ?? matchTag(locale.languageCode);
    if (match) return match;
  }
  return FALLBACK_LANGUAGE;
}

export async function initI18n(preference: LanguagePreference): Promise<void> {
  const lng = resolveLanguage(preference);
  if (i18n.isInitialized) {
    if (i18n.language !== lng) await i18n.changeLanguage(lng);
    return;
  }
  await i18n.use(initReactI18next).init({
    resources: RESOURCES,
    lng,
    fallbackLng: FALLBACK_LANGUAGE,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}
