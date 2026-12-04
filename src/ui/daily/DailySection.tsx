import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

interface DailySectionProps {
  title?: string;
  children: ReactNode;
  testID?: string;
}

/** A section card on the Daily screen: optional heading, then its content. */
function DailySectionComponent({ title, children, testID }: DailySectionProps) {
  return (
    <View style={styles.card} testID={testID}>
      {title !== undefined ? (
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

export const DailySection = memo(DailySectionComponent);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { fontSize: fontSizes.body, fontWeight: '800', color: colors.ink, textAlign: 'start' },
});
