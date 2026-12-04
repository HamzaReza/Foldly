import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { IconName } from '@/ui/IconButton';
import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

interface StatProps {
  icon: IconName;
  label: string;
  days: number;
  testID: string;
}

function Stat({ icon, label, days, testID }: StatProps) {
  const { t } = useTranslation();
  const value = t('daily.days', { count: days });
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`} testID={testID}>
      <Ionicons name={icon} size={22} color={colors.accent} />
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

interface StreakStatsProps {
  /** The streak shown today (0 after a missed day). */
  streak: number;
  best: number;
}

/** Current and longest streak, side by side (spec §12.4). */
function StreakStatsComponent({ streak, best }: StreakStatsProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Stat icon="flame" label={t('daily.currentStreak')} days={streak} testID="daily-streak" />
      <Stat icon="trophy" label={t('daily.longestStreak')} days={best} testID="daily-best" />
    </View>
  );
}

export const StreakStats = memo(StreakStatsComponent);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  value: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink },
  label: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'center' },
});
