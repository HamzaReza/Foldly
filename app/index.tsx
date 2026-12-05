import { getLinkingURL } from 'expo-linking';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dailyStatus } from '@/game/dailySeed';
import { useBoardTheme } from '@/render/useBoardTheme';
import { selectDailySnapshotFor, selectResumeTargetFor, useGameStore } from '@/state/gameStore';
import { starterPackExpiresAt, starterPackOfferVisible } from '@/state/progressModel';
import {
  selectCoins,
  selectDailyHistory,
  selectGiftClaimableFor,
  selectGiftDayIndex,
  selectIsVip,
  selectLevel,
  selectStarterPackOffer,
  selectStarterPackPurchased,
  selectStreakFor,
  selectTutorialDone,
  useProgressStore,
} from '@/state/progressStore';
import { Button } from '@/ui/Button';
import { CoinPill } from '@/ui/CoinPill';
import { DailyCard } from '@/ui/home/DailyCard';
import { GiftButton } from '@/ui/home/GiftButton';
import { GiftDialog } from '@/ui/home/GiftDialog';
import { HomeHero } from '@/ui/home/HomeHero';
import { HomeMenu } from '@/ui/home/HomeMenu';
import { homePlayState, inProgressLevel, rewardLines } from '@/ui/home/homeModel';
import { launchedIntoRoute } from '@/ui/home/launch';
import { ResumeBanner } from '@/ui/home/ResumeBanner';
import { VipBadge } from '@/ui/home/VipBadge';
import { RoundButton } from '@/ui/RoundButton';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { useEffectiveReducedMotion } from '@/ui/settings/useEffectiveReducedMotion';
import { useNow } from '@/ui/shop/useNow';
import { revealApp } from '@/ui/splash';
import { Toast } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';
import { useToday } from '@/utils/useToday';

/** Below this window height (dp) Home tightens its gaps and tiles to stay on one screen. */
const COMPACT_HEIGHT = 720;

/** Only the launch goes straight into a level; a later Home (from Pause or a win) stays put. */
let launchHandled = false;

/**
 * Home (spec §12.1). A plain launch with a game in progress, or the first untutored launch, goes
 * straight into the game (DECISIONS 47): Home stays an empty sheet underneath until the player
 * comes back to it. A launch through a link to another screen never jumps away from it.
 * Home fits one screen, no scrolling: the hero takes whatever height is left over.
 */
export default function Home() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().height < COMPACT_HEIGHT;
  const today = useToday();
  const reducedMotion = useEffectiveReducedMotion();
  const { skin } = useBoardTheme();

  const level = useProgressStore(selectLevel);
  const coins = useProgressStore(selectCoins);
  const tutorialDone = useProgressStore(selectTutorialDone);
  const streak = useProgressStore(selectStreakFor(today));
  const history = useProgressStore(selectDailyHistory);
  const giftClaimable = useProgressStore(selectGiftClaimableFor(today));
  const giftDayIndex = useProgressStore(selectGiftDayIndex);
  const vip = useProgressStore(selectIsVip);
  const starterPackOffer = useProgressStore(selectStarterPackOffer);
  const starterPackPurchased = useProgressStore(selectStarterPackPurchased);
  const snapshot = useGameStore((s) => s.snapshot);
  const resumeTarget = useGameStore(selectResumeTargetFor(today));
  const dailySnapshot = useGameStore(selectDailySnapshotFor(today));

  const [startsInGame] = useState(
    () =>
      !launchHandled &&
      !launchedIntoRoute(getLinkingURL()) &&
      (resumeTarget !== null || (!tutorialDone && level <= 1)),
  );
  // On a launch straight into a game, Home stays an empty sheet until the player comes back to
  // it, so it never shows behind the level fading in.
  const [contentShown, setContentShown] = useState(!startsInGame);
  const focusCount = useRef(0);
  useFocusEffect(
    useCallback(() => {
      focusCount.current += 1;
      if (focusCount.current > 1) setContentShown(true);
    }, []),
  );

  useEffect(() => {
    if (launchHandled) return;
    launchHandled = true;
    // play.tsx picks today's daily or the level in progress by itself.
    if (startsInGame) router.push('/play');
  }, [router, startsInGame]);

  const [giftOpen, setGiftOpen] = useState(false);
  const closeGift = useCallback(() => setGiftOpen(false), []);

  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const showToast = useCallback(
    (text: string) => setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text })),
    [],
  );

  // VIP daily coins and hints, once per local date, when Home is shown (on focus, a new day or
  // a new subscription); the store refuses a second claim.
  useFocusEffect(
    useCallback(() => {
      if (!vip || !contentShown) return;
      const reward = useProgressStore.getState().claimVipDaily(today);
      if (reward === null) return;
      const lines = rewardLines(reward).map(({ key, count }) => t(key, { count }));
      showToast(t('home.vipDaily', { reward: lines.join(', ') }));
    }, [contentShown, showToast, t, today, vip]),
  );

  // Whether the Starter Pack offer runs, re-checked each minute while one can (the Shop tile
  // ticks its own seconds and drops its countdown at the end).
  const now = useNow(60_000, starterPackOffer.startedAt !== null && !starterPackPurchased);
  const offerState = useMemo(
    () => ({ level, starterPackOffer, starterPackPurchased }),
    [level, starterPackOffer, starterPackPurchased],
  );
  const offerEndsAt = starterPackOfferVisible(offerState, now)
    ? starterPackExpiresAt(offerState)
    : null;

  const inProgress = inProgressLevel(snapshot, level);
  const { playResumes, bannerLevel } = homePlayState(inProgress, level);
  const dailyInProgress = dailySnapshot !== null && dailySnapshot.log.length > 0;
  const status = dailyStatus(history, today);

  const playLevel = (n: number) => router.push(`/play?level=${n}`);
  /** Staggered entrance of Home's blocks; none in reduced motion. */
  const enter = (i: number) => (reducedMotion ? undefined : FadeInDown.delay(i * 60).duration(340));

  return (
    <ScreenBackground
      // When the launch goes straight into a game, the play screen hides the splash instead, so
      // Home never flashes first.
      onLayout={startsInGame ? undefined : revealApp}
    >
      {contentShown ? (
        <View
          style={[
            styles.content,
            {
              paddingTop: insets.top + spacing.sm,
              paddingBottom: insets.bottom + (compact ? spacing.sm : spacing.lg),
              gap: compact ? spacing.sm : spacing.md,
            },
          ]}
        >
          <Animated.View entering={enter(0)} style={styles.top}>
            <CoinPill coins={coins} onAdd={() => router.push('/shop')} addLabel={t('home.shop')} />
            <View style={styles.topEnd}>
              <GiftButton
                claimable={giftClaimable}
                reducedMotion={reducedMotion}
                onPress={() => setGiftOpen(true)}
              />
              {vip ? <VipBadge /> : null}
              <RoundButton
                icon="settings-sharp"
                accessibilityLabel={t('home.settings')}
                onPress={() => router.push('/settings')}
                testID="home-settings"
              />
            </View>
          </Animated.View>
          <Animated.View entering={enter(1)} style={styles.hero}>
            <HomeHero skin={skin} reducedMotion={reducedMotion} level={level} />
          </Animated.View>
          <Animated.View entering={enter(2)} style={styles.play}>
            <Button
              label={playResumes ? t('home.resume') : t('home.play')}
              accessibilityLabel={
                playResumes ? t('home.resumeLevel', { level }) : t('home.playLevel', { level })
              }
              onPress={() => playLevel(level)}
              size="lg"
              icon="play"
              testID="play"
            />
            {dailyInProgress ? (
              <ResumeBanner
                text={t('home.dailyInProgress')}
                accessibilityLabel={t('home.resumeDailyLabel')}
                onPress={() => router.push('/play?daily=1')}
                testID="resume-daily"
              />
            ) : null}
            {bannerLevel !== null ? (
              <ResumeBanner
                text={t('home.inProgress', { level: bannerLevel })}
                accessibilityLabel={t('home.resumeLevel', { level: bannerLevel })}
                onPress={() => playLevel(bannerLevel)}
                testID="resume-level"
              />
            ) : null}
          </Animated.View>
          <Animated.View entering={enter(3)}>
            <DailyCard status={status} streak={streak} onPress={() => router.push('/daily')} />
          </Animated.View>
          <Animated.View entering={enter(4)} style={styles.menu}>
            <HomeMenu
              offerEndsAt={offerEndsAt}
              compact={compact}
              onLevels={() => router.push('/levels')}
              onAlbum={() => router.push('/album')}
              onThemes={() => router.push('/themes')}
              onShop={() => router.push('/shop')}
            />
          </Animated.View>
        </View>
      ) : null}
      {giftOpen ? (
        <GiftDialog
          today={today}
          claimable={giftClaimable}
          dayIndex={giftDayIndex}
          reducedMotion={reducedMotion}
          onClose={closeGift}
        />
      ) : null}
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
  content: { flex: 1, paddingHorizontal: spacing.lg + spacing.xs },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topEnd: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hero: { flex: 1 },
  play: { gap: spacing.sm },
  // Room for the Shop tile's offer ribbon above the tiles.
  menu: { paddingTop: spacing.xs },
});
