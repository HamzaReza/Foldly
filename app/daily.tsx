import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDailyLeaderboard } from '@/services/leaderboard';
import { useAccountStore } from '@/state/accountStore';
import { selectDailySnapshotFor, useGameStore } from '@/state/gameStore';
import {
  selectBestStreak,
  selectCoins,
  selectDailyHistory,
  selectStreakFor,
  useProgressStore,
} from '@/state/progressStore';
import { canRefreshBoard } from '@/ui/account/accountView';
import { useAccountActions } from '@/ui/account/useAccountActions';
import { CoinBadge } from '@/ui/CoinBadge';
import { ChestCard } from '@/ui/daily/ChestCard';
import { DailyCalendar } from '@/ui/daily/DailyCalendar';
import { chestProgress, formatDateKey } from '@/ui/daily/dailyView';
import { LeaderboardSection } from '@/ui/daily/LeaderboardSection';
import { shareDaily } from '@/ui/daily/shareDaily';
import { StreakStats } from '@/ui/daily/StreakStats';
import { TodayCard } from '@/ui/daily/TodayCard';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { revealApp } from '@/ui/splash';
import { Toast } from '@/ui/Toast';
import { colors, spacing } from '@/ui/tokens';
import { useToday } from '@/utils/useToday';

/** The pull-to-refresh spinner never spins longer than this, even if a load never settles. */
const REFRESH_SPINNER_MAX_MS = 10_000;

/**
 * Daily screen (spec §8, §12.4): today's puzzle (Play / Resume, or the scored result with Share
 * and Practice), current and longest streak, the day-7 chest, the month calendar of completed
 * days, and today's verified leaderboard (pull to refresh, at most every 30 s). Deep link:
 * foldly://daily.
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
  const accountStatus = useAccountStore((s) => s.status);
  const myUid = useAccountStore((s) => s.user?.uid ?? null);
  const board = useDailyLeaderboard(today);

  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const showToast = useCallback(
    (text: string) => setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text })),
    [],
  );
  const account = useAccountActions(showToast);

  // Pull to refresh: a board younger than 30 s is kept (the spinner just closes). The spinner
  // shows until a newer board arrives or the load fails, and never longer than
  // REFRESH_SPINNER_MAX_MS.
  const [pull, setPull] = useState<{ from: number | null } | null>(null);
  const fetchedAt = board.board?.fetchedAt ?? null;
  const { refresh } = board;
  const refreshing = pull !== null && pull.from === fetchedAt && board.status !== 'error';
  const onPull = useCallback(() => {
    if (!canRefreshBoard(fetchedAt, Date.now())) return;
    setPull({ from: fetchedAt });
    refresh();
  }, [fetchedAt, refresh]);
  useEffect(() => {
    if (pull === null) return;
    const timer = setTimeout(() => setPull(null), REFRESH_SPINNER_MAX_MS);
    return () => clearTimeout(timer);
  }, [pull]);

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
    <ScreenBackground style={{ paddingTop: insets.top }} onLayout={revealApp}>
      <ScreenHeader
        title={t('daily.title')}
        backLabel={t('daily.back')}
        onBack={goBack}
        end={<CoinBadge coins={coins} />}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        testID="daily-scroll"
        refreshControl={
          board.status === 'disabled' ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onPull}
              colors={[colors.brand]}
              progressBackgroundColor={colors.surface}
            />
          )
        }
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
        {accountStatus === 'disabled' ? null : (
          <LeaderboardSection
            board={board}
            accountStatus={accountStatus}
            myUid={myUid}
            scoredToday={record !== undefined}
            today={today}
            onSignIn={() => void account.signIn()}
          />
        )}
      </ScrollView>
      {toast !== null ? (
        <Toast
          id={toast.id}
          text={toast.text}
          bottom={insets.bottom + spacing.xl}
          onDone={hideToast}
        />
      ) : null}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
});
