/**
 * Layout direction per language (spec §18), pure. Arabic is the app's only right-to-left
 * language; the others listed are here so a future one needs no code change.
 */
const RTL_LANGUAGES = new Set(['ar', 'fa', 'he', 'ur']);

/** Whether `lng` (a tag such as `ar` or `ar-EG`) is written right to left. */
export const isRTLLanguage = (lng: string): boolean =>
  RTL_LANGUAGES.has(lng.toLowerCase().replace('_', '-').split('-')[0] ?? '');
