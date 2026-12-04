import { memo, type ReactNode } from 'react';
import { I18nManager, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/ui/IconButton';
import { colors, fontSizes, MIN_TOUCH, spacing } from '@/ui/tokens';

interface ScreenHeaderProps {
  title: string;
  backLabel: string;
  onBack: () => void;
  /** Shown at the end of the bar (e.g. the coin badge). */
  end?: ReactNode;
}

/** Top bar of a secondary screen: Back, the title, and an optional end slot. RTL-safe. */
function ScreenHeaderComponent({ title, backLabel, onBack, end }: ScreenHeaderProps) {
  return (
    <View style={styles.bar}>
      <IconButton
        icon="arrow-back"
        accessibilityLabel={backLabel}
        onPress={onBack}
        // The arrow points to where Back goes: the start edge, which is the right in RTL.
        style={I18nManager.isRTL ? styles.mirrored : undefined}
        testID="header-back"
      />
      <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.end}>{end}</View>
    </View>
  );
}

export const ScreenHeader = memo(ScreenHeaderComponent);

const styles = StyleSheet.create({
  bar: {
    minHeight: MIN_TOUCH + spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  mirrored: { transform: [{ scaleX: -1 }] },
  title: {
    flex: 1,
    fontSize: fontSizes.title,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'start',
  },
  end: { minWidth: MIN_TOUCH, alignItems: 'flex-end' },
});
