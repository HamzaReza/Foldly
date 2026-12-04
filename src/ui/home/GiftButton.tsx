import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

const PULSE_MS = 520;

interface GiftButtonProps {
  claimable: boolean;
  reducedMotion: boolean;
  onPress: () => void;
}

/**
 * Daily Gift entry (spec §12.1): pulses while a gift is waiting. A dot marks it too, so the state
 * never depends on motion (reduced motion shows the dot only).
 */
function GiftButtonComponent({ claimable, reducedMotion, onPress }: GiftButtonProps) {
  const { t } = useTranslation();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!claimable || reducedMotion) {
      cancelAnimation(scale);
      scale.set(1);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    scale.set(
      withRepeat(
        withSequence(
          withTiming(1.12, { duration: PULSE_MS, easing: ease }),
          withTiming(1, { duration: PULSE_MS, easing: ease }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(scale);
  }, [claimable, reducedMotion, scale]);

  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={claimable ? t('home.giftReady') : t('home.dailyGift')}
      onPress={onPress}
      hitSlop={4}
      testID="daily-gift"
      style={({ pressed }) => [styles.base, claimable && styles.ready, pressed && styles.pressed]}
    >
      <Animated.View style={pulse}>
        <Ionicons name="gift" size={22} color={claimable ? colors.accent : colors.inkMuted} />
        {claimable ? <View style={styles.dot} /> : null}
      </Animated.View>
      <Text style={styles.label}>{t('home.dailyGift')}</Text>
    </Pressable>
  );
}

export const GiftButton = memo(GiftButtonComponent);

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  ready: { borderColor: colors.accent, borderWidth: 1.5 },
  pressed: { opacity: 0.75 },
  dot: {
    position: 'absolute',
    top: -2,
    end: -4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  label: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink },
});
