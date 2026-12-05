import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { I18nManager, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatCountdown } from '@/ui/shop/shopModel';
import { useNow } from '@/ui/shop/useNow';
import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

interface StarterPackBannerProps {
  /** When the offer ends (ms). The banner ticks its own countdown and hides at the end. */
  endsAt: number;
  onPress: () => void;
}

/**
 * The Starter Pack offer on Home (spec §12.1): from level 8 for 72 hours (the start is persisted),
 * until it is bought. A tap opens the Shop. Only the banner re-renders every second.
 */
function StarterPackBannerComponent({ endsAt, onPress }: StarterPackBannerProps) {
  const { t } = useTranslation();
  const now = useNow(1000);
  if (endsAt - now <= 0) return null;
  const timeLeft = formatCountdown(endsAt - now);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('home.starterBannerA11y', { time: timeLeft })}
      onPress={onPress}
      testID="starter-pack-banner"
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Ionicons name="gift" size={22} color={colors.accentInk} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{t('home.starterBannerTitle')}</Text>
        <Text style={styles.body}>{t('home.starterBannerBody', { time: timeLeft })}</Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={20}
        color={colors.accent}
        style={I18nManager.isRTL ? styles.mirrored : undefined}
      />
    </Pressable>
  );
}

export const StarterPackBanner = memo(StarterPackBannerComponent);

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  pressed: { opacity: 0.8 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.body, fontWeight: '800', color: colors.ink, textAlign: 'start' },
  body: {
    fontSize: fontSizes.small,
    color: colors.inkMuted,
    textAlign: 'start',
    fontVariant: ['tabular-nums'],
  },
  mirrored: { transform: [{ scaleX: -1 }] },
});
