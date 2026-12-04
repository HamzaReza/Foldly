import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { STREAK_CHEST, STREAK_CHEST_EVERY } from '@/config/economy';
import { colors, fontSizes, spacing } from '@/ui/tokens';

import { DailySection } from './DailySection';
import { rewardLines, type ChestProgress } from './dailyView';

/** Day-7 chest progress (spec §12.4): one pip per day of the 7-day cycle, and what it holds. */
function ChestCardComponent({ progress }: { progress: ChestProgress }) {
  const { t } = useTranslation();
  const lines = useMemo(() => rewardLines(STREAK_CHEST), []);
  return (
    <DailySection title={t('daily.chestTitle')} testID="daily-chest">
      <View
        style={styles.pips}
        accessible
        accessibilityLabel={t('daily.chestProgressA11y', { count: progress.filled })}
      >
        {Array.from({ length: STREAK_CHEST_EVERY }, (_, i) => {
          const filled = i < progress.filled;
          const last = i === STREAK_CHEST_EVERY - 1;
          return (
            <View key={i} style={[styles.pip, filled && styles.pipFilled]}>
              {last ? (
                <Ionicons
                  name="gift"
                  size={16}
                  color={filled ? colors.accentInk : colors.inkMuted}
                />
              ) : filled ? (
                <Ionicons name="checkmark" size={16} color={colors.accentInk} />
              ) : null}
            </View>
          );
        })}
      </View>
      <Text style={styles.status}>
        {progress.openedToday
          ? t('daily.chestOpened')
          : t('daily.chestIn', { count: progress.remaining })}
      </Text>
      <Text style={styles.note}>{t('daily.chestContents')}</Text>
      <View style={styles.lines}>
        {lines.map((line) => (
          <Text key={line.key} style={styles.line}>
            {t(line.key, { count: line.count })}
          </Text>
        ))}
      </View>
    </DailySection>
  );
}

export const ChestCard = memo(ChestCardComponent);

const styles = StyleSheet.create({
  pips: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xs },
  pip: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: 40,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pipFilled: { backgroundColor: colors.accent, borderColor: colors.accent },
  status: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink, textAlign: 'start' },
  note: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  lines: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  line: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink },
});
