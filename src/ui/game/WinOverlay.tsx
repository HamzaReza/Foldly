import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { ZoomIn } from 'react-native-reanimated';

import type { AlbumChapterReward } from '@/game/chapters';
import { STAR_STEP_MS, scaled } from '@/render/timings';
import { playSound, STAR_RATES } from '@/services/audio';
import { AlbumRewardNotice } from '@/ui/album/AlbumRewardNotice';
import { RewardedAdButton } from '@/ui/ads/RewardedAdButton';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { colors, fontSizes, spacing } from '@/ui/tokens';
import type { Stars } from '@shared/fold';

interface WinOverlayProps {
  stars: Stars;
  coins: number;
  actions: number;
  /** Chapter albums this win completed (usually none), paid in the same store update. */
  albumRewards: readonly AlbumChapterReward[];
  reducedMotion: boolean;
  /**
   * "Double coins ▶" (a rewarded ad), offered when ads run and the win paid coins. `onEarned`
   * grants the same coins again; it runs only on the earned-reward event.
   */
  doubleCoins: { onEarned: () => void; onUnavailable: () => void } | null;
  onNext: () => void;
  onReplay: () => void;
  onHome: () => void;
}

/**
 * Win overlay (spec §11): stars land one by one with rising pings, the coin counter ticks up,
 * then Next (primary), Double coins ▶ (rewarded ad, once), Replay and Home. A win that completes a
 * chapter's album also shows that chapter's reward (spec §8, DECISIONS 52).
 */
export function WinOverlay({
  stars,
  coins,
  actions,
  albumRewards,
  reducedMotion,
  doubleCoins,
  onNext,
  onReplay,
  onHome,
}: WinOverlayProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(0);
  const [doubled, setDoubled] = useState(false);
  const [coinCount, setCoinCount] = useState(0);
  const step = scaled(STAR_STEP_MS, reducedMotion);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 0; i < stars; i++) {
      timers.push(
        setTimeout(
          () => {
            setShown(i + 1);
            playSound('star', { rate: STAR_RATES[i] ?? 1 });
          },
          step * (i + 1),
        ),
      );
    }
    const coinStart = step * (stars + 1);
    const ticks = Math.min(coins, 12);
    for (let i = 1; i <= ticks; i++) {
      timers.push(
        setTimeout(() => setCoinCount(Math.round((coins * i) / ticks)), coinStart + i * 40),
      );
    }
    if (coins > 0) timers.push(setTimeout(() => playSound('coin'), coinStart));
    return () => timers.forEach(clearTimeout);
  }, [coins, stars, step]);

  return (
    <Dialog
      title={t('win.title')}
      onBack={onHome}
      reducedMotion={reducedMotion}
      testID="win-overlay"
    >
      <View style={styles.stars} accessible accessibilityLabel={t('win.stars', { count: stars })}>
        {[1, 2, 3].map((n) =>
          n <= shown ? (
            <Animated.View key={n} entering={reducedMotion ? undefined : ZoomIn.duration(220)}>
              <Ionicons name="star" size={44} color={colors.star} />
            </Animated.View>
          ) : (
            <Ionicons key={n} name="star-outline" size={44} color={colors.starEmpty} />
          ),
        )}
      </View>
      <Text style={styles.line}>{t('win.actions', { count: actions })}</Text>
      {coins > 0 ? (
        <Text style={styles.coins} accessibilityLabel={t('win.coins', { count: coins })}>
          {t('win.coins', { count: coinCount })}
        </Text>
      ) : null}
      {doubled ? (
        <Text style={styles.bonus} accessibilityLiveRegion="polite" testID="coins-doubled">
          {t('ads.doubled', { count: coins })}
        </Text>
      ) : null}
      {albumRewards.map((reward) => (
        <AlbumRewardNotice key={reward.chapter} reward={reward} />
      ))}
      <Button label={t('win.next')} onPress={onNext} testID="next" />
      {doubleCoins !== null && coins > 0 && !doubled ? (
        <RewardedAdButton
          placement="DOUBLE_COINS"
          label={t('ads.doubleCoins')}
          accessibilityLabel={t('ads.doubleCoinsA11y', { count: coins })}
          onEarned={() => {
            doubleCoins.onEarned();
            setDoubled(true);
            playSound('coin');
          }}
          onUnavailable={doubleCoins.onUnavailable}
          testID="double-coins"
        />
      ) : null}
      <Button label={t('win.replay')} variant="secondary" onPress={onReplay} />
      <Button label={t('win.home')} variant="ghost" onPress={onHome} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, minHeight: 48 },
  line: { textAlign: 'center', fontSize: fontSizes.body, color: colors.inkMuted },
  coins: { textAlign: 'center', fontSize: fontSizes.title, fontWeight: '800', color: colors.coin },
  bonus: { textAlign: 'center', fontSize: fontSizes.body, fontWeight: '700', color: colors.coin },
});
