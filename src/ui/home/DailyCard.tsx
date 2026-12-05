import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DailyStatus } from '@/game/dailySeed';
import { DogEar } from '@/ui/Card';
import { IconTile } from '@/ui/IconTile';
import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing } from '@/ui/tokens';

interface DailyCardProps {
  status: DailyStatus;
  streak: number;
  onPress: () => void;
}

/**
 * Daily card on Home (spec §12.1), one compact row: flame tile and streak, then Play, or Done
 * with a check once today's daily is scored.
 */
function DailyCardComponent({ status, streak, onPress }: DailyCardProps) {
  const { t } = useTranslation();
  const done = status === 'done';
  const streakText = streak > 0 ? t('home.streak', { count: streak }) : t('home.noStreak');
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={`${done ? t('home.dailyDoneLabel') : t('home.dailyOpenLabel')}, ${streakText}`}
      onPress={onPress}
      testID="daily-card"
      face={colors.surface}
      lip={colors.secondaryLip}
      borderColor={colors.secondaryLip}
      radius={radii.lg}
      depth={lip.md}
      faceStyle={styles.face}
    >
      <IconTile icon="flame" tone="tangerine" size={44} solid={streak > 0} />
      <View style={styles.texts}>
        <Text variant="heading" numberOfLines={1}>
          {t('home.dailyTitle')}
        </Text>
        <Text variant="caption" color={colors.inkMuted} numberOfLines={1}>
          {streakText}
        </Text>
      </View>
      {done ? (
        <View style={styles.done}>
          <Ionicons name="checkmark-circle" size={22} color={colors.mintText} />
          <Text variant="label" color={colors.mintText}>
            {t('home.dailyDone')}
          </Text>
        </View>
      ) : (
        <View style={styles.play}>
          <Text variant="title" color={colors.accentInk} style={styles.playText}>
            {t('home.dailyPlay')}
          </Text>
        </View>
      )}
      <DogEar color={colors.tangerine} />
    </Raised>
  );
}

export const DailyCard = memo(DailyCardComponent);

const styles = StyleSheet.create({
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderTopEndRadius: 0,
  },
  texts: { flex: 1 },
  play: {
    minHeight: 38,
    minWidth: 72,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    borderBottomWidth: lip.sm,
    borderBottomColor: colors.accentLip,
  },
  playText: { fontSize: 19, lineHeight: 25 },
  done: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
});
