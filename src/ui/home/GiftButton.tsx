import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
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

import { Raised } from '@/ui/Raised';
import { colors, lip, tones } from '@/ui/tokens';

const PULSE_MS = 520;
/** The same size as the round Settings button next to it. */
const SIZE = 46;

interface GiftButtonProps {
  claimable: boolean;
  reducedMotion: boolean;
  onPress: () => void;
}

/**
 * Daily Gift button in Home's top row (spec §12.1): a round paper button that turns pink and
 * pulses while a gift is waiting. A red dot marks it too, so the state never depends on motion.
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
          withTiming(1.1, { duration: PULSE_MS, easing: ease }),
          withTiming(1, { duration: PULSE_MS, easing: ease }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(scale);
  }, [claimable, reducedMotion, scale]);

  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <Animated.View style={pulse}>
      <Raised
        accessibilityRole="button"
        accessibilityLabel={claimable ? t('home.giftReady') : t('home.dailyGift')}
        onPress={onPress}
        hitSlop={4}
        testID="daily-gift"
        face={claimable ? tones.pink.color : colors.surface}
        lip={claimable ? tones.pink.lip : colors.secondaryLip}
        borderColor={claimable ? tones.pink.lip : colors.secondaryLip}
        radius={SIZE / 2}
        depth={lip.md}
        style={styles.button}
        faceStyle={styles.face}
      >
        <Ionicons
          name="gift"
          size={Math.round(SIZE * 0.5)}
          color={claimable ? colors.surface : tones.pink.lip}
        />
        {claimable ? <View style={styles.dot} /> : null}
      </Raised>
    </Animated.View>
  );
}

export const GiftButton = memo(GiftButtonComponent);

const styles = StyleSheet.create({
  button: { width: SIZE, height: SIZE + lip.md },
  face: { height: SIZE, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    top: -3,
    end: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.danger,
    borderWidth: 2.5,
    borderColor: colors.surface,
  },
});
