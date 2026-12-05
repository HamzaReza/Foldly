import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { STREAK_CHEST, STREAK_CHEST_EVERY } from '@/config/economy';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing } from '@/ui/tokens';

import { DailySection } from './DailySection';
import { rewardLines, type ChestProgress } from './dailyView';

/**
 * Day-7 chest progress (spec §12.4): one paper circle per day of the 7-day cycle (gold once
 * played, the last one holds the chest), and what the chest holds.
 */
function ChestCardComponent({ progress }: { progress: ChestProgress }) {
  const { t } = useTranslation();
  const lines = useMemo(() => rewardLines(STREAK_CHEST), []);
  return (
    <DailySection title={t('daily.chestTitle')} icon="gift" tone="pink" testID="daily-chest">
      <View
        style={styles.pips}
        accessible
        accessibilityLabel={t('daily.chestProgressA11y', { count: progress.filled })}
      >
        {Array.from({ length: STREAK_CHEST_EVERY }, (_, i) => {
          const filled = i < progress.filled;
          const last = i === STREAK_CHEST_EVERY - 1;
          return (
            <View key={i} style={[styles.pip, filled && styles.pipFilled, last && styles.pipLast]}>
              {last ? (
                <Ionicons name="gift" size={18} color={filled ? colors.ink : colors.inkMuted} />
              ) : filled ? (
                <Ionicons name="checkmark" size={18} color={colors.ink} />
              ) : null}
            </View>
          );
        })}
      </View>
      <Text variant="label">
        {progress.openedToday
          ? t('daily.chestOpened')
          : t('daily.chestIn', { count: progress.remaining })}
      </Text>
      <Text variant="caption" color={colors.inkMuted}>
        {t('daily.chestContents')}
      </Text>
      <View style={styles.lines}>
        {lines.map((line) => (
          <View key={line.key} style={styles.chip}>
            <Text variant="caption">{t(line.key, { count: line.count })}</Text>
          </View>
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
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.secondaryLip,
    borderBottomWidth: 1 + lip.sm,
  },
  pipFilled: {
    backgroundColor: colors.sunshine,
    borderColor: colors.sunshineLip,
  },
  pipLast: { maxWidth: 44 },
  lines: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.sunshineTint,
  },
});
