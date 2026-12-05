import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { RoundButton } from '@/ui/RoundButton';
import { Text } from '@/ui/Text';
import { MIN_TOUCH, spacing } from '@/ui/tokens';

interface ScreenHeaderProps {
  title: string;
  backLabel: string;
  onBack: () => void;
  /** Shown at the end of the bar (e.g. the coin badge). */
  end?: ReactNode;
}

/**
 * Top bar of a secondary screen: a round raised Back, the centred display title, and an optional
 * end slot. RTL-safe: Back sits on the start edge and its arrow mirrors.
 */
function ScreenHeaderComponent({ title, backLabel, onBack, end }: ScreenHeaderProps) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        <RoundButton
          icon="arrow-back"
          accessibilityLabel={backLabel}
          onPress={onBack}
          mirrorInRTL
          testID="header-back"
        />
      </View>
      <Text
        variant="title"
        align="center"
        accessibilityRole="header"
        numberOfLines={1}
        style={styles.title}
      >
        {title}
      </Text>
      <View style={[styles.side, styles.end]}>{end}</View>
    </View>
  );
}

export const ScreenHeader = memo(ScreenHeaderComponent);

const styles = StyleSheet.create({
  bar: {
    minHeight: MIN_TOUCH + spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  side: { flex: 1, flexBasis: 0, alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
  title: { flexShrink: 1, maxWidth: '64%' },
});
