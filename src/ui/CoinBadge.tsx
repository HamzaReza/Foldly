import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatNumber } from '@/i18n/numbers';

import { colors, fontSizes, radii, spacing } from './tokens';

/** Coin balance pill. */
function CoinBadgeComponent({ coins }: { coins: number }) {
  const { t, i18n } = useTranslation();
  return (
    <View
      style={styles.badge}
      accessible
      accessibilityLabel={t('hud.coinBalance', { count: coins })}
    >
      <Ionicons name="ellipse" size={14} color={colors.coin} />
      <Text style={styles.text}>{formatNumber(coins, i18n.language)}</Text>
    </View>
  );
}

export const CoinBadge = memo(CoinBadgeComponent);

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  text: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink },
});
