import { getLinkingURL } from 'expo-linking';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dailyStatus } from '@/game/dailySeed';
import { useBoardTheme } from '@/render/useBoardTheme';
import { useAccountStore } from '@/state/accountStore';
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
import { showSignInCard } from '@/ui/account/accountView';
import { useAccountActions } from '@/ui/account/useAccountActions';
import { Button } from '@/ui/Button';
import { CoinBadge } from '@/ui/CoinBadge';
import { DailyCard } from '@/ui/home/DailyCard';
import { FoldingLogo } from '@/ui/home/FoldingLogo';
import { GiftButton } from '@/ui/home/GiftButton';
import { GiftDialog } from '@/ui/home/GiftDialog';
import { HomeMenu } from '@/ui/home/HomeMenu';
import { homePlayState, inProgressLevel, rewardLines } from '@/ui/home/homeModel';
import { launchedIntoRoute } from '@/ui/home/launch';
import { ResumeBanner } from '@/ui/home/ResumeBanner';
import { SignInCard } from '@/ui/home/SignInCard';
import { StarterPackBanner } from '@/ui/home/StarterPackBanner';
import { VipBadge } from '@/ui/home/VipBadge';
import { useEffectiveReducedMotion } from '@/ui/settings/useEffectiveReducedMotion';
import { useNow } from '@/ui/shop/useNow';
import { revealApp } from '@/ui/splash';
import { Toast } from '@/ui/Toast';
import { colors, fontSizes, spacing } from '@/ui/tokens';
import { useToday } from '@/utils/useToday';

/** Only the launch goes straight into a level; a later Home (from Pause or a win) stays put. */
let launchHandled = false;

/**
 * Home (spec §12.1). A plain launch with a game in progress, or the first untutored launch, goes
 * straight into the game (DECISIONS 47): Home stays an empty sheet underneath until the player
 * comes back to it. A launch through a link to another screen never jumps away from it.
 */
export default function Home() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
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
  const accountStatus = useAccountStore((s) => s.status);
  const signInCardDismissed = useAccountStore((s) => s.signInCardDismissed);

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
  const account = useAccountActions(showToast);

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

  // Whether the Starter Pack offer runs, re-checked each minute while one can (the banner ticks
  // its own seconds and hides itself at the end).
  const now = useNow(60_000, starterPackOffer.startedAt !== null && !starterPackPurchased);
  const offerState = useMemo(
    () => ({ level, starterPackOffer, starterPackPurchased }),
    [level, starterPackOffer, starterPackPurchased],
  );
  const offerEndsAt = starterPackOfferVisible(offerState, now)
    ? starterPackExpiresAt(offerState)
    : null;

  const signInCard = useMemo(
    () => showSignInCard({ status: accountStatus, level, dismissed: signInCardDismissed }),
    [accountStatus, level, signInCardDismissed],
  );

  const inProgress = inProgressLevel(snapshot, level);
  const { playResumes, bannerLevel } = homePlayState(inProgress, level);
  const dailyInProgress = dailySnapshot !== null && dailySnapshot.log.length > 0;
  const status = dailyStatus(history, today);

  const playLevel = (n: number) => router.push(`/play?level=${n}`);

  return (
    <View
      style={styles.root}
      // When the launch goes straight into a game, the play screen hides the splash instead, so
      // Home never flashes first.
      onLayout={startsInGame ? undefined : revealApp}
    >
      {contentShown ? (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.top}>
            <GiftButton
              claimable={giftClaimable}
              reducedMotion={reducedMotion}
              onPress={() => setGiftOpen(true)}
            />
            <View style={styles.badges}>
              {vip ? <VipBadge /> : null}
              <CoinBadge coins={coins} />
            </View>
          </View>
          <View style={styles.center}>
            <FoldingLogo skin={skin} reducedMotion={reducedMotion} />
          </View>
          <View style={styles.actions}>
            {offerEndsAt !== null ? (
              <StarterPackBanner endsAt={offerEndsAt} onPress={() => router.push('/shop')} />
            ) : null}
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
            <Text style={styles.level}>{t('home.levelLabel', { level })}</Text>
            <Button
              label={playResumes ? t('home.resume') : t('home.play')}
              accessibilityLabel={
                playResumes ? t('home.resumeLevel', { level }) : t('home.playLevel', { level })
              }
              onPress={() => playLevel(level)}
              style={styles.play}
              testID="play"
            />
            {signInCard ? (
              <SignInCard
                busy={accountStatus === 'signingIn'}
                onSignIn={() => void account.signIn()}
                onDismiss={() => useAccountStore.getState().dismissSignInCard()}
              />
            ) : null}
            <DailyCard status={status} streak={streak} onPress={() => router.push('/daily')} />
            <HomeMenu
              onLevels={() => router.push('/levels')}
              onAlbum={() => router.push('/album')}
              onThemes={() => router.push('/themes')}
              onShop={() => router.push('/shop')}
              onSettings={() => router.push('/settings')}
            />
          </View>
        </ScrollView>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, gap: spacing.lg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  center: { flex: 1, minHeight: 170, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: spacing.md },
  level: { textAlign: 'center', fontSize: fontSizes.title, fontWeight: '700', color: colors.ink },
  play: { minHeight: 56 },
});
