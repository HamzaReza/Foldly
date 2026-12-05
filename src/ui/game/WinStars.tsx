import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { BounceIn } from 'react-native-reanimated';

import { CoinIcon } from '@/ui/CoinPill';
import { Text } from '@/ui/Text';
import { colors, radii, spacing } from '@/ui/tokens';

const POP_MS = 450;

/** One star slot: an empty paper star, and the gold star that pops onto it once earned. */
function StarSlot({
  size,
  lit,
  reducedMotion,
}: {
  size: number;
  lit: boolean;
  reducedMotion: boolean;
}) {
  return (
    <View style={{ width: size, height: size + 4 }}>
      <Ionicons name="star" size={size} color={colors.border} style={styles.lip} />
      <Ionicons name="star" size={size} color={colors.surfaceMuted} style={styles.layer} />
      {lit ? (
        <Animated.View
          entering={reducedMotion ? undefined : BounceIn.duration(POP_MS)}
          style={styles.layer}
        >
          <Ionicons name="star" size={size} color={colors.sunshineLip} style={styles.lip} />
          <Ionicons name="star" size={size} color={colors.star} />
        </Animated.View>
      ) : null}
    </View>
  );
}

interface WinStarsProps {
  /** Stars earned (the accessible label). */
  stars: number;
  /** Stars landed so far (they pop in one by one). */
  shown: number;
  reducedMotion: boolean;
}

/** The three big win stars, the middle one larger and raised, popping in as they land. */
function WinStarsComponent({ stars, shown, reducedMotion }: WinStarsProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.stars} accessible accessibilityLabel={t('win.stars', { count: stars })}>
      {[1, 2, 3].map((n) => (
        <View key={n} style={n === 2 ? styles.middle : undefined}>
          <StarSlot size={n === 2 ? 72 : 56} lit={n <= shown} reducedMotion={reducedMotion} />
        </View>
      ))}
    </View>
  );
}

export const WinStars = memo(WinStarsComponent);

interface CoinGainProps {
  /** Coins paid (the accessible label). */
  coins: number;
  /** The ticking counter. */
  count: number;
}

/** "+N coins" on a gold paper pill with a coin, ticking up to the coins paid. */
function CoinGainComponent({ coins, count }: CoinGainProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.coins} accessible accessibilityLabel={t('win.coins', { count: coins })}>
      <CoinIcon size={28} />
      <Text variant="title" style={styles.coinText}>
        {t('win.coins', { count })}
      </Text>
    </View>
  );
}

export const CoinGain = memo(CoinGainComponent);

const styles = StyleSheet.create({
  stars: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  middle: { marginBottom: spacing.md },
  layer: { position: 'absolute', top: 0, start: 0 },
  lip: { position: 'absolute', top: 4, start: 0 },
  coins: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingStart: 6,
    paddingEnd: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.sunshineTint,
    borderWidth: 1,
    borderColor: colors.sunshine,
    borderBottomWidth: 4,
    borderBottomColor: colors.sunshineLip,
  },
  coinText: { fontSize: 22, lineHeight: 28 },
});
