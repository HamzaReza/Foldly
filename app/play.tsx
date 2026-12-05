import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canAddExtraPunch, canUndo, currentStars, hasWrongHole } from '@/game/controller';
import { canOfferSkip } from '@/game/adScheduler';
import { usePlaySession } from '@/game/usePlaySession';
import { Board } from '@/render/Board';
import { useBoardTheme } from '@/render/useBoardTheme';
import { ensureAdsStarted, maybeShowInterstitial, useAdsAvailable } from '@/services/ads';
import { answerSoftPrompt, setPlayActive, shouldOfferSoftPrompt } from '@/services/notifications';
import { resumeTarget, useGameStore } from '@/state/gameStore';
import { useProgressStore } from '@/state/progressStore';
import { effectiveQuality, effectiveReducedMotion } from '@/state/settingsModel';
import { useSettingsStore } from '@/state/settingsStore';
import { SKIP_CHIP_SPACE, SkipLevelChip } from '@/ui/ads/SkipLevelChip';
import { SkipLevelDialog } from '@/ui/ads/SkipLevelDialog';
import { DailyStuckOverlay } from '@/ui/daily/DailyStuckOverlay';
import { DailyWinOverlay } from '@/ui/daily/DailyWinOverlay';
import { shareDaily } from '@/ui/daily/shareDaily';
import { ActionBar } from '@/ui/game/ActionBar';
import { BoardA11yLayer } from '@/ui/game/BoardA11yLayer';
import { CoinsDialog } from '@/ui/game/CoinsDialog';
import { FoldArrows } from '@/ui/game/FoldArrows';
import { FpsOverlay } from '@/ui/game/FpsOverlay';
import { Hud } from '@/ui/game/Hud';
import { MinimapHud } from '@/ui/game/MinimapHud';
import { NotificationPromptDialog } from '@/ui/game/NotificationPromptDialog';
import { PauseOverlay } from '@/ui/game/PauseOverlay';
import { RestartDialog } from '@/ui/game/RestartDialog';
import { StuckOverlay } from '@/ui/game/StuckOverlay';
import { Toolbar } from '@/ui/game/Toolbar';
import { TutorialCaption } from '@/ui/game/TutorialCaption';
import { WinOverlay } from '@/ui/game/WinOverlay';
import { requestedLevel } from '@/ui/levels/levelParam';
import { revealApp } from '@/ui/splash';
import { Toast } from '@/ui/Toast';
import { colors, spacing } from '@/ui/tokens';
import { useBackHandler } from '@/utils/backStack';
import { localDateKey } from '@/utils/date';
import { useAdaptiveQualityMonitor } from '@/utils/perf';

/**
 * The level to open: one picked on the level select (`/play?level=N`, resumed when it is the
 * level in progress), else the in-progress one when a snapshot exists, else the next level.
 */
function pickInitialLevel(param: string | string[] | undefined): number {
  const snapshot = useGameStore.getState().snapshot;
  const level = useProgressStore.getState().level;
  const picked = requestedLevel(param, level);
  if (picked !== null) return picked;
  return snapshot !== null && snapshot.level <= level ? snapshot.level : level;
}

/**
 * Today's daily, or null for a numbered level: `/play?daily=1` (from the Daily screen) asks for
 * it; a plain `/play` (a cold start resuming a game) opens it when today's daily in progress is
 * what the player touched last. A requested level always wins over a resumed daily.
 */
function pickDaily(
  dailyParam: string | string[] | undefined,
  levelParam: string | string[] | undefined,
): string | null {
  const today = localDateKey(Date.now());
  if (dailyParam !== undefined) return today;
  if (levelParam !== undefined) return null;
  return resumeTarget(useGameStore.getState(), today) === 'daily' ? today : null;
}

export default function Play() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const systemReducedMotion = useReducedMotion();
  const motionSetting = useSettingsStore((s) => s.reducedMotion);
  const quality = useSettingsStore((s) => s.quality);
  const downgraded = useSettingsStore((s) => s.autoQualityDowngraded);
  const markDowngraded = useSettingsStore((s) => s.markAutoQualityDowngraded);
  const coins = useProgressStore((s) => s.coins);
  const hintStock = useProgressStore((s) => s.hints);
  const extraPunchStock = useProgressStore((s) => s.extraPunches);
  const frontier = useProgressStore((s) => s.level);
  const adsAvailable = useAdsAvailable();
  const { skin, shape } = useBoardTheme();

  const reducedMotion = effectiveReducedMotion(motionSetting, systemReducedMotion);
  const high = effectiveQuality(quality, downgraded) === 'high';
  useAdaptiveQualityMonitor(quality === 'auto' && !downgraded, markDowngraded);

  // Level select: `/play?level=N` opens a chosen unlocked level.
  const { level: levelParam, daily: dailyParam } = useLocalSearchParams<{
    level?: string;
    daily?: string;
  }>();
  const [initialLevel] = useState(() => pickInitialLevel(levelParam));
  // Daily: `/play?daily=1` plays today's daily puzzle (fixed for this screen, also past midnight).
  const [daily] = useState(() => pickDaily(dailyParam, levelParam));
  const session = usePlaySession({
    width,
    height,
    insets,
    reducedMotion,
    high,
    initialLevel,
    daily,
  });
  const { game, layout, overlay, setOverlay, guide, selected, mode, caption, toast } = session;

  // Ads start (consent, then the SDK) once the player reaches the start of level 5 (spec §15).
  useEffect(() => ensureAdsStarted(frontier), [frontier]);
  const { showToast } = session;
  const adUnavailable = useCallback(() => showToast('ads.notReady'), [showToast]);

  const target = useMemo(() => Array.from(game.level.target), [game.level.target]);

  const goHome = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  // Daily: Home goes to Home (not back to the Daily screen underneath); Daily returns to it.
  const goHomeFromDaily = useCallback(() => router.dismissTo('/'), [router]);
  const goDaily = useCallback(() => router.dismissTo('/daily'), [router]);
  const dailyRecord = useProgressStore((s) => (daily === null ? undefined : s.dailyHistory[daily]));
  const shareToday = useCallback(() => {
    if (daily === null || dailyRecord === undefined) return;
    void shareDaily(t, daily, dailyRecord, useGameStore.getState().dailyReplays[daily]);
  }, [daily, dailyRecord, t]);
  const closeOverlay = useCallback(() => setOverlay({ kind: 'none' }), [setOverlay]);
  // Not-enough-coins opened from the stuck dialog goes back to it (the player is still stuck).
  const closeCoins = useCallback(
    () => setOverlay((o) => (o.kind === 'coins' && o.back !== null ? o.back : { kind: 'none' })),
    [setOverlay],
  );
  const cancelRestart = useCallback(
    () => setOverlay((o) => (o.kind === 'confirmRestart' ? o.back : o)),
    [setOverlay],
  );
  const openPause = useCallback(() => setOverlay({ kind: 'pause' }), [setOverlay]);
  const openSkip = useCallback(() => setOverlay({ kind: 'skipLevel' }), [setOverlay]);

  // Next after a win: the next level opens at once and an interstitial may cover it (it never
  // blocks; the scheduler decides, spec §15). Reads the board's level at press time.
  const levelNumber = game.levelNumber;
  const nextAfterWin = useCallback(() => {
    session.openLevel(levelNumber + 1, false);
    void maybeShowInterstitial({ level: levelNumber, daily: false, skipped: false });
  }, [levelNumber, session]);
  // Notification soft prompt (spec §16): after a qualifying numbered-level win it shows once the
  // player leaves the win screen, then their choice (Next, Replay or Home) goes ahead.
  const [softPromptThen, setSoftPromptThen] = useState<(() => void) | null>(null);
  const afterWin = useCallback(
    (go: () => void) => () => {
      if (daily === null && shouldOfferSoftPrompt(levelNumber)) setSoftPromptThen(() => go);
      else go();
    },
    [daily, levelNumber],
  );
  const answerPrompt = useCallback(
    (allowed: boolean) => {
      const go = softPromptThen;
      setSoftPromptThen(null);
      void answerSoftPrompt(allowed).finally(() => go?.());
    },
    [softPromptThen],
  );
  const winCoins = overlay.kind === 'win' ? overlay.coins : 0;
  const doubleCoins = useMemo(
    () =>
      adsAvailable
        ? {
            onEarned: () =>
              useProgressStore
                .getState()
                .grantReward({ coins: winCoins, hints: 0, extraPunches: 0 }),
            onUnavailable: adUnavailable,
          }
        : null,
    [adUnavailable, adsAvailable, winCoins],
  );

  // Back in a level opens Pause; every overlay registers its own handler on top (spec §10). Only
  // while the level is the focused screen: with Settings or Themes pushed over it, Back belongs to
  // that screen.
  const focused = useIsFocused();
  useBackHandler(focused && overlay.kind === 'none', openPause);
  // No reminder banners over a level being played.
  useEffect(() => {
    setPlayActive(focused);
    return () => setPlayActive(false);
  }, [focused]);

  const suggestedMode = guide === null ? null : guide.kind;
  const suggestedSide =
    guide !== null && guide.kind === 'fold' && guide.crease === selected ? guide.side : null;
  const bottomOverlayY = height - layout.toolbar.y + spacing.sm;
  const showSkip =
    adsAvailable &&
    session.stuckLong &&
    overlay.kind === 'none' &&
    canOfferSkip(game, daily !== null, frontier);
  const aboveSkip = bottomOverlayY + (showSkip ? SKIP_CHIP_SPACE : 0);

  return (
    // Same colour as the board's own background, so nothing else flashes before the canvas draws.
    <View style={[styles.root, { backgroundColor: skin.background[0] }]} onLayout={revealApp}>
      {/* Board, minimap and fold arrows use canvas coordinates: always LTR (spec §18). */}
      <View style={styles.board} pointerEvents="box-none">
        <Board
          values={session.values}
          layout={layout}
          skin={skin}
          shape={shape}
          target={target}
          high={high}
          reducedMotion={reducedMotion}
          onCreaseSelected={session.selectCrease}
          onTap={session.onBoardTap}
        />
        <MinimapHud layout={layout} game={game} />
        <BoardA11yLayer
          layout={layout}
          state={game.state}
          mode={mode}
          selected={selected}
          onSelectCrease={session.selectCrease}
          onPunch={session.requestPunch}
        />
        {mode === 'fold' && !game.won ? (
          <FoldArrows
            layout={layout}
            w={game.state.w}
            h={game.state.h}
            selected={selected}
            suggestedSide={suggestedSide}
            onFold={session.foldSide}
          />
        ) : null}
      </View>
      <Hud
        rect={layout.hud}
        level={game.levelNumber}
        hard={game.level.hard}
        coins={coins}
        stars={currentStars(game)}
        onPause={openPause}
        title={daily !== null ? t('daily.hudTitle') : undefined}
      />
      {caption !== null ? <TutorialCaption caption={caption} bottom={aboveSkip} /> : null}
      {showSkip ? <SkipLevelChip bottom={bottomOverlayY} onPress={openSkip} /> : null}
      <Toolbar
        rect={layout.toolbar}
        mode={mode}
        suggested={suggestedMode}
        onChange={session.changeMode}
      />
      <ActionBar
        rect={layout.actions}
        hints={hintStock}
        extraPunches={extraPunchStock}
        canUndo={canUndo(game)}
        canExtraPunch={canAddExtraPunch(game) && !hasWrongHole(game)}
        hintBusy={session.hintBusy}
        onUndo={session.requestUndo}
        onHint={session.requestHint}
        onRestart={session.requestRestart}
        onExtraPunch={session.extraPunch}
        showExtraPunch={daily === null}
      />
      {toast !== null ? (
        <Toast
          id={toast.id}
          text={t(toast.key, toast.params ?? {})}
          bottom={aboveSkip + (caption !== null ? 44 : 0)}
          onDone={session.clearToast}
        />
      ) : null}
      {__DEV__ ? <FpsOverlay top={insets.top} /> : null}

      {overlay.kind === 'pause' ? (
        <PauseOverlay
          reducedMotion={reducedMotion}
          onResume={closeOverlay}
          onRestart={session.requestRestart}
          onHome={daily !== null ? goHomeFromDaily : goHome}
        />
      ) : null}
      {overlay.kind === 'stuck' && daily !== null ? (
        <DailyStuckOverlay
          reason={overlay.reason}
          canUndo={canUndo(game)}
          reducedMotion={reducedMotion}
          onUndo={session.requestUndo}
          onRestart={session.requestRestart}
          onClose={closeOverlay}
        />
      ) : null}
      {overlay.kind === 'stuck' && daily === null ? (
        <StuckOverlay
          reason={overlay.reason}
          canUndo={canUndo(game)}
          canExtraPunch={canAddExtraPunch(game)}
          extraPunchStock={extraPunchStock}
          reducedMotion={reducedMotion}
          onUndo={session.requestUndo}
          onExtraPunch={session.extraPunch}
          onRestart={session.requestRestart}
          onClose={closeOverlay}
        />
      ) : null}
      {overlay.kind === 'coins' ? (
        <CoinsDialog
          item={overlay.item}
          price={overlay.price}
          coins={coins}
          reducedMotion={reducedMotion}
          onClose={closeCoins}
          onShop={() => {
            closeCoins();
            router.push('/shop');
          }}
        />
      ) : null}
      {overlay.kind === 'confirmRestart' ? (
        <RestartDialog
          reducedMotion={reducedMotion}
          onConfirm={session.restartLevel}
          onCancel={cancelRestart}
        />
      ) : null}
      {overlay.kind === 'win' && softPromptThen === null ? (
        <WinOverlay
          stars={overlay.stars}
          coins={overlay.coins}
          actions={overlay.actions}
          albumRewards={overlay.albumRewards}
          reducedMotion={reducedMotion}
          doubleCoins={doubleCoins}
          onNext={afterWin(nextAfterWin)}
          onReplay={afterWin(() => session.openLevel(game.levelNumber, false))}
          onHome={afterWin(goHome)}
        />
      ) : null}
      {softPromptThen !== null ? (
        <NotificationPromptDialog
          reducedMotion={reducedMotion}
          onAllow={() => answerPrompt(true)}
          onLater={() => answerPrompt(false)}
        />
      ) : null}
      {overlay.kind === 'skipLevel' ? (
        <SkipLevelDialog
          level={game.levelNumber}
          reducedMotion={reducedMotion}
          onSkip={session.skipLevel}
          onUnavailable={adUnavailable}
          onCancel={closeOverlay}
        />
      ) : null}
      {overlay.kind === 'dailyWin' ? (
        <DailyWinOverlay
          stars={overlay.stars}
          actions={overlay.actions}
          scored={overlay.scored}
          overLimit={overlay.overLimit}
          coins={overlay.coins}
          streak={overlay.streak}
          chest={overlay.chest}
          scoredActions={dailyRecord?.actions ?? null}
          reducedMotion={reducedMotion}
          onShare={shareToday}
          onDaily={goDaily}
          onPracticeAgain={() => session.openLevel(game.levelNumber, false)}
          onHome={goHomeFromDaily}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  board: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, direction: 'ltr' },
});
