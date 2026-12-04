/**
 * The language picker's choices (spec §18): "System" plus the 13 app locales, each named in its
 * own language so a player can find theirs whatever the current UI language. These names are
 * deliberately not translated.
 */
export interface AppLanguage {
  /** Stored in `settings.language`; `resolveLanguage` maps it onto the shipped locales. */
  tag: string;
  nativeName: string;
}

export const APP_LANGUAGES: readonly AppLanguage[] = [
  { tag: 'en', nativeName: 'English' },
  { tag: 'es', nativeName: 'Español' },
  { tag: 'pt-BR', nativeName: 'Português (Brasil)' },
  { tag: 'fr', nativeName: 'Français' },
  { tag: 'de', nativeName: 'Deutsch' },
  { tag: 'it', nativeName: 'Italiano' },
  { tag: 'ru', nativeName: 'Русский' },
  { tag: 'tr', nativeName: 'Türkçe' },
  { tag: 'id', nativeName: 'Bahasa Indonesia' },
  { tag: 'ar', nativeName: 'العربية' },
  { tag: 'hi', nativeName: 'हिन्दी' },
  { tag: 'ja', nativeName: '日本語' },
  { tag: 'ko', nativeName: '한국어' },
];

/** The native name of a stored language tag, or null for `'system'` and unknown tags. */
export const nativeLanguageName = (tag: string): string | null =>
  APP_LANGUAGES.find((language) => language.tag === tag)?.nativeName ?? null;
