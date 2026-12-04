/** Design tokens for the app chrome (a warm paper-and-ink palette; WCAG AA text contrast). */
export const colors = {
  background: '#EFE7D8',
  surface: '#FFFDF8',
  surfaceMuted: '#F4EDE0',
  ink: '#2E2820',
  inkMuted: '#6B5F4E',
  border: '#D9CDB8',
  accent: '#C8502A',
  accentInk: '#FFFFFF',
  coin: '#B8860B',
  backdrop: 'rgba(30, 24, 16, 0.45)',
  danger: '#B3261E',
  star: '#E3A317',
  starEmpty: '#CFC3AE',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radii = { sm: 8, md: 12, lg: 18, dialog: 24, pill: 999 } as const;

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
