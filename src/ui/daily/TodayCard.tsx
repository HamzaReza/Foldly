import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DailyRecord } from '@/game/dailySeed';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, spacing } from '@/ui/tokens';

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

/** Secondary text on the indigo hero (white at 85 %, still AA on brand indigo). */
const SOFT_INK = 'rgba(255, 255, 255, 0.85)';
/** An unearned star on the indigo hero. */
const EMPTY_STAR = 'rgba(255, 255, 255, 0.35)';

/**
 * Today's puzzle (spec §12.4), the indigo hero of the Daily screen: Play (or Resume) while the
 * scored try is open; once it is done, the result with Share and unscored Practice.
 */
function TodayCardComponent({ dateLabel, record, inProgress, onPlay, onShare }: TodayCardProps) {
  const { t } = useTranslation();
  const done = record !== undefined;
  return (
    <Card
      face={colors.brand}
      edge={colors.brandDeep}
      dogEar={colors.sunshine}
      style={styles.card}
      testID="daily-today"
    >
      <View style={styles.header}>
        <IconTile icon="calendar" tone="sunshine" size={52} solid />
        <View style={styles.headerText}>
          <Text variant="title" color={colors.surface} accessibilityRole="header">
            {t('daily.today')}
          </Text>
          <Text variant="label" color={SOFT_INK}>
            {dateLabel}
          </Text>
        </View>
        {done ? (
          <View accessible accessibilityLabel={t('daily.done')}>
            <Badge label={t('daily.done')} tone="mint" icon="checkmark-circle" />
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
                  size={34}
                  color={n <= record.stars ? colors.sunshine : EMPTY_STAR}
                />
              ))}
            </View>
            <Text variant="heading" color={colors.surface} align="center">
              {t('daily.result', { count: record.actions })}
            </Text>
          </View>
          <Button
            label={t('daily.share')}
            accessibilityLabel={t('daily.shareA11y')}
            icon="share-social"
            onPress={onShare}
            testID="daily-share"
          />
          <Button
            label={inProgress ? t('daily.resume') : t('daily.practice')}
            variant="secondary"
            onPress={onPlay}
            testID="daily-practice"
          />
          <Text variant="caption" color={SOFT_INK} align="center">
            {t('daily.practiceNote')}
          </Text>
        </>
      ) : (
        <>
          <Text variant="body" color={SOFT_INK}>
            {t('daily.openBody')}
          </Text>
          <Button
            label={inProgress ? t('daily.resume') : t('daily.play')}
            icon="play"
            size="lg"
            onPress={onPlay}
            testID="daily-play"
          />
        </>
      )}
    </Card>
  );
}

export const TodayCard = memo(TodayCardComponent);

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingEnd: spacing.md },
  headerText: { flex: 1 },
  result: { alignItems: 'center', gap: spacing.xs },
  stars: { flexDirection: 'row', gap: spacing.sm },
});
