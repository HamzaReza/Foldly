import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { ZoomIn } from 'react-native-reanimated';

import type { Reward } from '@/config/economy';
import { STAR_STEP_MS, scaled } from '@/render/timings';
import { playSound, STAR_RATES } from '@/services/audio';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { colors, fontSizes, spacing } from '@/ui/tokens';
import { MAX_REPLAY_ACTIONS, type Stars } from '@shared/fold';

import { rewardLines } from './dailyView';

interface DailyWinOverlayProps {
  stars: Stars;
  actions: number;
  /** False for practice (today was already scored). */
  scored: boolean;
  /** Practice because the attempt ran past the leaderboard's replay limit. */
  overLimit: boolean;
  coins: number;
  /** The streak after this win. */
  streak: number;
  chest: Reward | null;
  /** Practice: the actions of today's scored attempt (shown for comparison), if any. */
  scoredActions: number | null;
  reducedMotion: boolean;
  onShare: () => void;
  onDaily: () => void;
  onPracticeAgain: () => void;
  onHome: () => void;
}

/**
 * Win overlay of the Daily (spec §8, §11): stars land one by one; a scored win shows its coins
 * (ticking up), the streak and the day-7 chest when it opened, plus Share; practice says it was
 * not scored. Then Daily (primary), Practice again and Home. No Next level, no Double coins.
 */
export function DailyWinOverlay({
  stars,
  actions,
  scored,
  overLimit,
  coins,
  streak,
  chest,
  scoredActions,
  reducedMotion,
  onShare,
  onDaily,
  onPracticeAgain,
  onHome,
}: DailyWinOverlayProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(0);
  const [coinCount, setCoinCount] = useState(0);
  const step = scaled(STAR_STEP_MS, reducedMotion);
  const chestLines = useMemo(() => (chest === null ? [] : rewardLines(chest)), [chest]);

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
      title={scored ? t('daily.winTitle') : t('daily.practiceTitle')}
      onBack={onDaily}
      reducedMotion={reducedMotion}
      testID="daily-win-overlay"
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
      {scored ? (
        <>
          {coins > 0 ? (
            <Text style={styles.coins} accessibilityLabel={t('win.coins', { count: coins })}>
              {t('win.coins', { count: coinCount })}
            </Text>
          ) : null}
          <View style={styles.streak} accessible>
            <Ionicons name="flame" size={20} color={colors.accent} />
            <Text style={styles.streakText}>{t('daily.streak', { count: streak })}</Text>
          </View>
          {chestLines.length > 0 ? (
            <View style={styles.chest} accessible testID="daily-chest-won">
              <View style={styles.row}>
                <Ionicons name="gift" size={20} color={colors.accent} />
                <Text style={styles.chestTitle}>{t('daily.chestWon')}</Text>
              </View>
              {chestLines.map((line) => (
                <Text key={line.key} style={styles.chestLine}>
                  {t(line.key, { count: line.count })}
                </Text>
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <Text style={styles.line}>
          {overLimit
            ? t('daily.overLimitBody', { max: MAX_REPLAY_ACTIONS })
            : scoredActions !== null
              ? t('daily.practiceBody', { count: scoredActions })
              : t('daily.practiceNote')}
        </Text>
      )}
      <Button label={t('daily.backToDaily')} onPress={onDaily} testID="daily-back" />
      {scored ? (
        <Button
          label={t('daily.share')}
          accessibilityLabel={t('daily.shareA11y')}
          variant="secondary"
          onPress={onShare}
          testID="daily-share"
        />
      ) : null}
      <Button
        label={overLimit ? t('daily.tryAgain') : t('daily.practiceAgain')}
        variant="secondary"
        onPress={onPracticeAgain}
      />
      <Button label={t('win.home')} variant="ghost" onPress={onHome} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, minHeight: 48 },
  line: { textAlign: 'center', fontSize: fontSizes.body, color: colors.inkMuted },
  coins: { textAlign: 'center', fontSize: fontSizes.title, fontWeight: '800', color: colors.coin },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  streakText: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink },
  chest: { alignItems: 'center', gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  chestTitle: { fontSize: fontSizes.body, fontWeight: '800', color: colors.ink },
  chestLine: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink },
});
