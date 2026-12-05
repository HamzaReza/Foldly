import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

/** The VIP badge next to the coin balance (spec §13: a VIP perk). */
function VipBadgeComponent() {
  const { t } = useTranslation();
  return (
    <View
      style={styles.badge}
      accessible
      accessibilityLabel={t('home.vipBadgeA11y')}
      testID="vip-badge"
    >
      <Ionicons name="diamond" size={12} color={colors.coin} />
      <Text style={styles.text}>{t('home.vipBadge')}</Text>
    </View>
  );
}

export const VipBadge = memo(VipBadgeComponent);

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
  },
  text: { fontSize: fontSizes.small, fontWeight: '800', color: colors.surface, letterSpacing: 0.5 },
});
