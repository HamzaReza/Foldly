import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { selectDailySnapshotFor, useGameStore } from '@/state/gameStore';
import {
  selectBestStreak,
  selectCoins,
  selectDailyHistory,
  selectStreakFor,
  useProgressStore,
} from '@/state/progressStore';
import { CoinBadge } from '@/ui/CoinBadge';
import { ChestCard } from '@/ui/daily/ChestCard';
import { DailyCalendar } from '@/ui/daily/DailyCalendar';
import { DailySection } from '@/ui/daily/DailySection';
import { chestProgress, formatDateKey } from '@/ui/daily/dailyView';
import { shareDaily } from '@/ui/daily/shareDaily';
import { StreakStats } from '@/ui/daily/StreakStats';
import { TodayCard } from '@/ui/daily/TodayCard';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { revealApp } from '@/ui/splash';
import { colors, fontSizes, spacing } from '@/ui/tokens';
import { useToday } from '@/utils/useToday';

/**
 * Daily screen (spec §8, §12.4): today's puzzle (Play / Resume, or the scored result with Share
 * and Practice), current and longest streak, the day-7 chest, the month calendar of completed
 * days, and the leaderboard area (it arrives with sign-in in Phase 3). Deep link: foldly://daily.
 */
export default function Daily() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = useToday();
  const coins = useProgressStore(selectCoins);
  const history = useProgressStore(selectDailyHistory);
  const best = useProgressStore(selectBestStreak);
  const selectStreak = useMemo(() => selectStreakFor(today), [today]);
  const streak = useProgressStore(selectStreak);
  const selectTodaysGame = useMemo(() => selectDailySnapshotFor(today), [today]);
  const inProgress = useGameStore(selectTodaysGame) !== null;
  const language = i18n.language;

  const record = history[today];
  const progress = useMemo(() => chestProgress(streak, record !== undefined), [streak, record]);
  const dateLabel = useMemo(
    () => formatDateKey(today, language, { weekday: 'long', month: 'long', day: 'numeric' }),
    [today, language],
  );

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  const play = useCallback(
    () => router.push({ pathname: '/play', params: { daily: '1' } }),
    [router],
  );
  const share = useCallback(() => {
    if (record === undefined) return;
    void shareDaily(t, today, record, useGameStore.getState().dailyReplays[today]);
  }, [record, t, today]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} onLayout={revealApp}>
      <ScreenHeader
        title={t('daily.title')}
        backLabel={t('daily.back')}
        onBack={goBack}
        end={<CoinBadge coins={coins} />}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
      >
        <TodayCard
          dateLabel={dateLabel}
          record={record}
          inProgress={inProgress}
          onPlay={play}
          onShare={share}
        />
        <StreakStats streak={streak} best={best} />
        <ChestCard progress={progress} />
        <DailyCalendar history={history} today={today} language={language} />
        <DailySection title={t('daily.leaderboardTitle')} testID="daily-leaderboard">
          <View style={styles.notice}>
            <Ionicons name="podium-outline" size={28} color={colors.inkMuted} />
            <Text style={styles.noticeText}>{t('daily.leaderboardSoon')}</Text>
          </View>
        </DailySection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  noticeText: { flex: 1, fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
});
