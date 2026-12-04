import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DailyStatus } from '@/game/dailySeed';
import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

/** Done green (5:1 on the card surface); tokens have no success colour yet. */
const DONE_COLOR = '#2E7D32';

interface DailyCardProps {
  status: DailyStatus;
  streak: number;
  onPress: () => void;
}

/**
 * Daily card on Home (spec §12.1): flame and streak, then Play, or Done with a check once today's
 * daily is scored. Today's rank joins it with the leaderboard in Phase 3.
 */
function DailyCardComponent({ status, streak, onPress }: DailyCardProps) {
  const { t } = useTranslation();
  const done = status === 'done';
  const streakText = streak > 0 ? t('home.streak', { count: streak }) : t('home.noStreak');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${done ? t('home.dailyDoneLabel') : t('home.dailyOpenLabel')}, ${streakText}`}
      onPress={onPress}
      testID="daily-card"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.flame, streak > 0 && styles.flameLit]}>
        <Ionicons name="flame" size={24} color={streak > 0 ? colors.accent : colors.inkMuted} />
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{t('home.dailyTitle')}</Text>
        <Text style={styles.streak}>{streakText}</Text>
      </View>
      {done ? (
        <View style={styles.done}>
          <Ionicons name="checkmark-circle" size={20} color={DONE_COLOR} />
          <Text style={styles.doneText}>{t('home.dailyDone')}</Text>
        </View>
      ) : (
        <View style={styles.play}>
          <Text style={styles.playText}>{t('home.dailyPlay')}</Text>
        </View>
      )}
    </Pressable>
  );
}

export const DailyCard = memo(DailyCardComponent);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.8 },
  flame: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  flameLit: { backgroundColor: 'rgba(200, 80, 42, 0.14)' },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.body, fontWeight: '800', color: colors.ink, textAlign: 'start' },
  streak: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  play: {
    minHeight: MIN_TOUCH - 8,
    minWidth: 72,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  playText: { fontSize: fontSizes.body, fontWeight: '700', color: colors.accentInk },
  done: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm },
  doneText: { fontSize: fontSizes.body, fontWeight: '700', color: DONE_COLOR },
});
