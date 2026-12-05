import { memo } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

import { Text } from './Text';
import { colors, spacing } from './tokens';

/** A small uppercase label over a group of cards or rows. */
function SectionLabelComponent({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text
      variant="caption"
      color={colors.inkMuted}
      accessibilityRole="header"
      style={[styles.label, style]}
    >
      {text.toLocaleUpperCase()}
    </Text>
  );
}

export const SectionLabel = memo(SectionLabelComponent);

const styles = StyleSheet.create({
  label: { letterSpacing: 1.2, marginTop: spacing.sm, paddingHorizontal: spacing.xs },
});
