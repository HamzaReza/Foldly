import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, MIN_TOUCH, radii, spacing, zIndex } from '@/ui/tokens';

/** Height the chip takes above the toolbar, so the caption and toasts can sit above it. */
export const SKIP_CHIP_SPACE = MIN_TOUCH + lip.sm + spacing.sm;

interface SkipLevelChipProps {
  bottom: number;
  onPress: () => void;
}

/** "Skip level ▶" above the toolbar once the player looks stuck (spec §11). */
function SkipLevelChipComponent({ bottom, onPress }: SkipLevelChipProps) {
  const { t } = useTranslation();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[styles.wrap, { bottom }]}>
      <Raised
        accessibilityRole="button"
        accessibilityLabel={t('ads.skipLevelA11y')}
        onPress={onPress}
        testID="skip-level"
        face={colors.surface}
        lip={colors.secondaryLip}
        borderColor={colors.secondaryLip}
        radius={radii.pill}
        depth={lip.sm}
        faceStyle={styles.chip}
      >
        <Ionicons name="play-skip-forward" size={16} color={colors.brand} />
        <Text variant="label" color={colors.secondaryInk} align="center">
          {t('ads.skipLevel')}
        </Text>
      </Raised>
    </Animated.View>
  );
}

export const SkipLevelChip = memo(SkipLevelChipComponent);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center', zIndex: zIndex.caption },
  chip: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
  },
});
