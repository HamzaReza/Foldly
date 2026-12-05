import { Baloo2_700Bold } from '@expo-google-fonts/baloo-2/700Bold';
import { Baloo2_800ExtraBold } from '@expo-google-fonts/baloo-2/800ExtraBold';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import type { TextStyle } from 'react-native';

/** The font files `app/_layout.tsx` loads before the splash goes away. */
export const FONT_ASSETS = {
  Baloo2_700Bold,
  Baloo2_800ExtraBold,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
};

export type DisplayWeight = '700' | '800';
export type BodyWeight = '600' | '700' | '800';

const DISPLAY: Record<DisplayWeight, string> = {
  '700': 'Baloo2_700Bold',
  '800': 'Baloo2_800ExtraBold',
};
const BODY: Record<BodyWeight, string> = {
  '600': 'Nunito_600SemiBold',
  '700': 'Nunito_700Bold',
  '800': 'Nunito_800ExtraBold',
};

const base = (lng: string): string => lng.split('-')[0]!.toLowerCase();

/** Baloo 2 covers Latin and Devanagari; Cyrillic, Arabic, Japanese and Korean use the system face. */
const displayCovers = (lng: string): boolean => !['ru', 'ar', 'ja', 'ko'].includes(base(lng));
/** Nunito covers Latin and Cyrillic; Arabic, Hindi, Japanese and Korean use the system face. */
const bodyCovers = (lng: string): boolean => !['ar', 'hi', 'ja', 'ko'].includes(base(lng));

/**
 * The display (headline, big number) face for a language: Baloo 2, or the system face with the
 * same weight where Baloo 2 has no glyphs, so text never shows as boxes.
 */
export function displayFont(lng: string, weight: DisplayWeight = '800'): TextStyle {
  return displayCovers(lng) ? { fontFamily: DISPLAY[weight] } : { fontWeight: weight };
}

/** The body / UI face for a language: Nunito, or the system face with the same weight. */
export function bodyFont(lng: string, weight: BodyWeight = '600'): TextStyle {
  return bodyCovers(lng) ? { fontFamily: BODY[weight] } : { fontWeight: weight };
}
