import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Card } from '@/ui/Card';
import type { IconName } from '@/ui/IconButton';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, spacing, type ToneName } from '@/ui/tokens';

interface StatProps {
  icon: IconName;
  tone: ToneName;
  label: string;
  days: number;
  testID: string;
}

function Stat({ icon, tone, label, days, testID }: StatProps) {
  const { t } = useTranslation();
  const value = t('daily.days', { count: days });
  return (
    <Card style={styles.stat}>
      <View
        style={styles.inner}
        accessible
        accessibilityLabel={`${label}: ${value}`}
        testID={testID}
      >
        <IconTile icon={icon} tone={tone} size={44} solid={days > 0} />
        <Text variant="title" align="center" style={styles.value}>
          {value}
        </Text>
        <Text variant="caption" color={colors.inkMuted} align="center">
          {label}
        </Text>
      </View>
    </Card>
  );
}

interface StreakStatsProps {
  /** The streak shown today (0 after a missed day). */
  streak: number;
  best: number;
}

/** Current and longest streak, side by side as two paper tiles (spec §12.4). */
function StreakStatsComponent({ streak, best }: StreakStatsProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Stat
        icon="flame"
        tone="tangerine"
        label={t('daily.currentStreak')}
        days={streak}
        testID="daily-streak"
      />
      <Stat
        icon="trophy"
        tone="sunshine"
        label={t('daily.longestStreak')}
        days={best}
        testID="daily-best"
      />
    </View>
  );
}

export const StreakStats = memo(StreakStatsComponent);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1 },
  inner: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  value: { fontSize: 22, lineHeight: 28, marginTop: spacing.xs },
});
