import { forwardRef, memo, type ComponentRef } from 'react';
import {
  StyleSheet,
  Text as RNText,
  type TextProps as RNTextProps,
  type TextStyle,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { bodyFont, displayFont } from './fonts';
import { colors } from './tokens';

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'number';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: string;
  align?: TextStyle['textAlign'];
}

/** The type face of a variant in a language (system face where the brand fonts lack glyphs). */
export function fontFor(variant: TextVariant, lng: string): TextStyle {
  switch (variant) {
    case 'display':
    case 'title':
    case 'number':
      return displayFont(lng, '800');
    case 'heading':
      return displayFont(lng, '700');
    case 'label':
      return bodyFont(lng, '800');
    case 'caption':
      return bodyFont(lng, '700');
    default:
      return bodyFont(lng, '600');
  }
}

/**
 * App text: Baloo 2 for display, title, heading and numbers, Nunito for the rest, with the
 * per-language fallback of `fonts.ts`. Text aligns to the start edge unless told otherwise.
 */
const TextComponent = forwardRef<ComponentRef<typeof RNText>, TextProps>(function Text(
  { variant = 'body', color, align = 'auto', style, ...props },
  ref,
) {
  const { i18n } = useTranslation();
  return (
    <RNText
      ref={ref}
      {...props}
      style={[
        styles[variant],
        fontFor(variant, i18n.language),
        { color: color ?? colors.ink, textAlign: align },
        style,
      ]}
    />
  );
});

export const Text = memo(TextComponent);

const styles = StyleSheet.create({
  display: { fontSize: 44, lineHeight: 52 },
  title: { fontSize: 26, lineHeight: 34 },
  heading: { fontSize: 20, lineHeight: 27 },
  number: { fontSize: 18, lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 22 },
  label: { fontSize: 15, lineHeight: 20 },
  caption: { fontSize: 12, lineHeight: 16 },
});
