import { memo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';

import { colors, fontSizes, MIN_TOUCH, radii, spacing, zIndex } from '@/ui/tokens';

/** Height the chip takes above the toolbar, so the caption and toasts can sit above it. */
export const SKIP_CHIP_SPACE = MIN_TOUCH + spacing.sm;

interface SkipLevelChipProps {
  bottom: number;
  onPress: () => void;
}

/** "Skip level ▶" above the toolbar once the player looks stuck (spec §11). */
function SkipLevelChipComponent({ bottom, onPress }: SkipLevelChipProps) {
  const { t } = useTranslation();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[styles.wrap, { bottom }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('ads.skipLevelA11y')}
        onPress={onPress}
        testID="skip-level"
        style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
      >
        <Text style={styles.text}>{t('ads.skipLevel')}</Text>
      </Pressable>
    </Animated.View>
  );
}

export const SkipLevelChip = memo(SkipLevelChipComponent);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center', zIndex: zIndex.caption },
  chip: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.8 },
  text: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink, textAlign: 'center' },
});
