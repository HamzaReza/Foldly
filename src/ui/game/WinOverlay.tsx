import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { AlbumChapterReward } from '@/game/chapters';
import { STAR_STEP_MS, scaled } from '@/render/timings';
import { playSound, STAR_RATES } from '@/services/audio';
import { AlbumRewardNotice } from '@/ui/album/AlbumRewardNotice';
import { RewardedAdButton } from '@/ui/ads/RewardedAdButton';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Text } from '@/ui/Text';
import { colors, spacing } from '@/ui/tokens';
import type { Stars } from '@shared/fold';

import { CoinGain, WinStars } from './WinStars';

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
 * Win overlay (spec §11): a ribbon title, three big stars that pop in one by one with rising pings,
 * the coin counter ticks up, then Next (primary), Double coins ▶ (rewarded ad, once), Replay and
 * Home. With reduced motion the final stars and coins show at once, without motion. A win that completes a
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
  const [shown, setShown] = useState(reducedMotion ? stars : 0);
  const [doubled, setDoubled] = useState(false);
  const [coinCount, setCoinCount] = useState(reducedMotion ? coins : 0);
  const step = scaled(STAR_STEP_MS, reducedMotion);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 0; i < stars; i++) {
      timers.push(
        setTimeout(
          () => {
            setShown((n) => Math.max(n, i + 1));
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
        setTimeout(
          () => setCoinCount((c) => Math.max(c, Math.round((coins * i) / ticks))),
          coinStart + i * 40,
        ),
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
      ribbon
      testID="win-overlay"
    >
      <WinStars stars={stars} shown={shown} reducedMotion={reducedMotion} />
      <Text variant="caption" color={colors.inkMuted} align="center" style={styles.line}>
        {t('win.actions', { count: actions })}
      </Text>
      {coins > 0 ? <CoinGain coins={coins} count={coinCount} /> : null}
      {doubled ? (
        <Text
          variant="label"
          color={colors.coin}
          align="center"
          accessibilityLiveRegion="polite"
          testID="coins-doubled"
        >
          {t('ads.doubled', { count: coins })}
        </Text>
      ) : null}
      {albumRewards.map((reward) => (
        <AlbumRewardNotice key={reward.chapter} reward={reward} />
      ))}
      <Button label={t('win.next')} size="lg" onPress={onNext} testID="next" />
      {doubleCoins !== null && coins > 0 && !doubled ? (
        <RewardedAdButton
          placement="DOUBLE_COINS"
          label={t('ads.doubleCoins')}
          accessibilityLabel={t('ads.doubleCoinsA11y', { count: coins })}
          variant="gold"
          onEarned={() => {
            doubleCoins.onEarned();
            setDoubled(true);
            playSound('coin');
          }}
          onUnavailable={doubleCoins.onUnavailable}
          testID="double-coins"
        />
      ) : null}
      <View style={styles.row}>
        <Button
          label={t('win.replay')}
          variant="secondary"
          icon="refresh"
          onPress={onReplay}
          style={styles.half}
        />
        <Button
          label={t('win.home')}
          variant="ghost"
          icon="home"
          onPress={onHome}
          style={styles.half}
        />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  line: { fontSize: 14, lineHeight: 18 },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
});
