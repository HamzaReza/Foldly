import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DailyRecord } from '@/game/dailySeed';
import { Button } from '@/ui/Button';
import { colors, fontSizes, spacing } from '@/ui/tokens';

import { DailySection } from './DailySection';

interface TodayCardProps {
  /** Today, formatted for display. */
  dateLabel: string;
  /** Today's scored result, or undefined while the scored try is still open. */
  record: DailyRecord | undefined;
  /** A game of today's daily is in progress (Resume instead of Play). */
  inProgress: boolean;
  onPlay: () => void;
  onShare: () => void;
}

/**
 * Today's puzzle (spec §12.4): Play (or Resume) while the scored try is open; once it is done,
 * the result with Share and unscored Practice.
 */
function TodayCardComponent({ dateLabel, record, inProgress, onPlay, onShare }: TodayCardProps) {
  const { t } = useTranslation();
  const done = record !== undefined;
  return (
    <DailySection testID="daily-today">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">
            {t('daily.today')}
          </Text>
          <Text style={styles.date}>{dateLabel}</Text>
        </View>
        {done ? (
          <View style={styles.doneBadge} accessible accessibilityLabel={t('daily.done')}>
            <Ionicons name="checkmark-circle" size={20} color={colors.accentInk} />
            <Text style={styles.doneText}>{t('daily.done')}</Text>
          </View>
        ) : null}
      </View>
      {done ? (
        <>
          <View
            style={styles.result}
            accessible
            accessibilityLabel={`${t('win.stars', { count: record.stars })}, ${t('daily.result', {
              count: record.actions,
            })}`}
          >
            <View style={styles.stars}>
              {[1, 2, 3].map((n) => (
                <Ionicons
                  key={n}
                  name={n <= record.stars ? 'star' : 'star-outline'}
                  size={24}
                  color={n <= record.stars ? colors.star : colors.starEmpty}
                />
              ))}
            </View>
            <Text style={styles.resultText}>{t('daily.result', { count: record.actions })}</Text>
          </View>
          <Button
            label={t('daily.share')}
            accessibilityLabel={t('daily.shareA11y')}
            onPress={onShare}
            testID="daily-share"
          />
          <Button
            label={inProgress ? t('daily.resume') : t('daily.practice')}
            variant="secondary"
            onPress={onPlay}
            testID="daily-practice"
          />
          <Text style={styles.note}>{t('daily.practiceNote')}</Text>
        </>
      ) : (
        <>
          <Text style={styles.note}>{t('daily.openBody')}</Text>
          <Button
            label={inProgress ? t('daily.resume') : t('daily.play')}
            onPress={onPlay}
            testID="daily-play"
          />
        </>
      )}
    </DailySection>
  );
}

export const TodayCard = memo(TodayCardComponent);

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink, textAlign: 'start' },
  date: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  doneText: { fontSize: fontSizes.small, fontWeight: '800', color: colors.accentInk },
  result: { alignItems: 'center', gap: spacing.xs },
  stars: { flexDirection: 'row', gap: spacing.xs },
  resultText: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink },
  note: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'center' },
});
