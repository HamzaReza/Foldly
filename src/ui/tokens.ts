/**
 * Design tokens for the app chrome: "origami arcade", bright folded paper on a sky-blue desk
 * (handoff/ui-revamp-brief.md). Text pairs stay WCAG AA: ink/inkMuted on the light surfaces,
 * white on brand/brandDeep/danger, and white on the coral face only at large (≥18 dp bold) sizes.
 */
export const colors = {
  background: '#EAF5FF',
  backgroundDeep: '#D6EBFF',
  surface: '#FFFFFF',
  surfaceMuted: '#E1EEFB',
  ink: '#1F2A4A',
  inkMuted: '#58637F',
  border: '#CFE1F5',
  /** Primary (Play, main CTAs): coral face, darker lip. */
  accent: '#FF5E45',
  accentLip: '#D43E28',
  /** Coral as text or a small glyph on a light surface (5:1 on white). */
  accentText: '#C2381F',
  accentInk: '#FFFFFF',
  accentTint: '#FFE5E0',
  /** Secondary buttons: white face, indigo text. */
  secondaryInk: '#3E3A9E',
  secondaryLip: '#C5D8EE',
  brand: '#3E3A9E',
  brandDeep: '#2C2878',
  brandTint: '#E6E4FA',
  /** Coin as text or an icon on a light surface (AA on white). */
  coin: '#9A6500',
  sunshine: '#FFC53D',
  sunshineLip: '#D9A11F',
  sunshineTint: '#FFF3D1',
  mint: '#2EC4A0',
  mintLip: '#1F9C7E',
  mintTint: '#D9F5EE',
  /** Success text on white (AA). */
  mintText: '#13775F',
  sky: '#4DA8F5',
  skyTint: '#E0F0FD',
  pink: '#F2649A',
  pinkTint: '#FDE3ED',
  violet: '#8B6CF6',
  violetTint: '#EDE8FE',
  tangerine: '#FF9A3C',
  tangerineTint: '#FFEBD8',
  backdrop: 'rgba(16, 26, 56, 0.55)',
  danger: '#E5484D',
  dangerLip: '#B8343A',
  star: '#FFB81F',
  starEmpty: '#CFE1F5',
} as const;

/** An accent colour with its pale tile tint and its pressed lip. */
export interface Tone {
  color: string;
  tint: string;
  lip: string;
}

export const tones = {
  coral: { color: colors.accent, tint: colors.accentTint, lip: colors.accentLip },
  indigo: { color: colors.brand, tint: colors.brandTint, lip: colors.brandDeep },
  sunshine: { color: '#E0A100', tint: colors.sunshineTint, lip: colors.sunshineLip },
  mint: { color: colors.mint, tint: colors.mintTint, lip: colors.mintLip },
  sky: { color: colors.sky, tint: colors.skyTint, lip: '#2F86D1' },
  pink: { color: colors.pink, tint: colors.pinkTint, lip: '#C9457A' },
  violet: { color: colors.violet, tint: colors.violetTint, lip: '#6A4CD6' },
  tangerine: { color: colors.tangerine, tint: colors.tangerineTint, lip: '#D97A22' },
} as const satisfies Record<string, Tone>;

export type ToneName = keyof typeof tones;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radii = { sm: 8, md: 14, lg: 20, dialog: 26, pill: 999 } as const;

/** Lip (the paper's raised edge) heights in dp. */
export const lip = { sm: 3, md: 4, lg: 6 } as const;

export const fontSizes = {
  caption: 12,
  small: 14,
  body: 16,
  title: 20,
  heading: 28,
  display: 44,
} as const;

/** Minimum touch target in dp (spec §2, §18). */
export const MIN_TOUCH = 44;

export const zIndex = { hud: 10, caption: 15, overlay: 30, toast: 40 } as const;
