/**
 * Settings links (spec §12.8). Privacy and Terms come from `EXPO_PUBLIC_PRIVACY_URL` /
 * `EXPO_PUBLIC_TERMS_URL` (inlined at build time), else the Hosting pages in `public/`
 * (`cleanUrls` serves `privacy.html` at `/privacy`). Contact support is a mailto to
 * `EXPO_PUBLIC_SUPPORT_EMAIL` and is hidden when that is unset.
 */
const HOSTING_ORIGIN = 'https://foldly-app.web.app';

const clean = (value: string | undefined): string | null => {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
};

export interface SettingsLinks {
  privacyUrl: string;
  termsUrl: string;
  supportEmail: string | null;
}

/** Pure, for tests: resolves the links from an env-like record. */
export function resolveSettingsLinks(env: {
  privacyUrl?: string;
  termsUrl?: string;
  supportEmail?: string;
}): SettingsLinks {
  return {
    privacyUrl: clean(env.privacyUrl) ?? `${HOSTING_ORIGIN}/privacy`,
    termsUrl: clean(env.termsUrl) ?? `${HOSTING_ORIGIN}/terms`,
    supportEmail: clean(env.supportEmail),
  };
}

// Expo inlines `process.env.EXPO_PUBLIC_*` only when written out literally like this.
export const SETTINGS_LINKS: SettingsLinks = resolveSettingsLinks({
  privacyUrl: process.env.EXPO_PUBLIC_PRIVACY_URL,
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL,
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL,
});

/** A mailto link with an encoded subject. */
export const supportMailto = (email: string, subject: string): string =>
  `mailto:${email}?subject=${encodeURIComponent(subject)}`;
