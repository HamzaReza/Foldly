import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Reward } from '@/config/economy';
import { STAR_STEP_MS, scaled } from '@/render/timings';
import { playSound, STAR_RATES } from '@/services/audio';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { CoinGain, WinStars } from '@/ui/game/WinStars';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing } from '@/ui/tokens';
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
 * Win overlay of the Daily (spec §8, §11): a ribbon title and stars that pop in one by one (shown
 * at once, without motion, with reduced motion); a scored win shows its coins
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
  const [shown, setShown] = useState(reducedMotion ? stars : 0);
  const [coinCount, setCoinCount] = useState(reducedMotion ? coins : 0);
  const step = scaled(STAR_STEP_MS, reducedMotion);
  const chestLines = useMemo(() => (chest === null ? [] : rewardLines(chest)), [chest]);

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
      title={scored ? t('daily.winTitle') : t('daily.practiceTitle')}
      onBack={onDaily}
      reducedMotion={reducedMotion}
      ribbon
      tone={scored ? 'coral' : 'indigo'}
      testID="daily-win-overlay"
    >
      <WinStars stars={stars} shown={shown} reducedMotion={reducedMotion} />
      <Text variant="caption" color={colors.inkMuted} align="center" style={styles.line}>
        {t('win.actions', { count: actions })}
      </Text>
      {scored ? (
        <>
          {coins > 0 ? <CoinGain coins={coins} count={coinCount} /> : null}
          <View style={styles.streak} accessible>
            <IconTile icon="flame" tone="tangerine" size={28} solid />
            <Text variant="label">{t('daily.streak', { count: streak })}</Text>
          </View>
          {chestLines.length > 0 ? (
            <View style={styles.chest} accessible testID="daily-chest-won">
              <View style={styles.row}>
                <IconTile icon="gift" tone="pink" size={28} solid />
                <Text variant="heading">{t('daily.chestWon')}</Text>
              </View>
              {chestLines.map((line) => (
                <Text key={line.key} variant="label" align="center">
                  {t(line.key, { count: line.count })}
                </Text>
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <Text color={colors.inkMuted} align="center">
          {overLimit
            ? t('daily.overLimitBody', { max: MAX_REPLAY_ACTIONS })
            : scoredActions !== null
              ? t('daily.practiceBody', { count: scoredActions })
              : t('daily.practiceNote')}
        </Text>
      )}
      <Button label={t('daily.backToDaily')} size="lg" onPress={onDaily} testID="daily-back" />
      {scored ? (
        <Button
          label={t('daily.share')}
          accessibilityLabel={t('daily.shareA11y')}
          variant="secondary"
          icon="share-social"
          onPress={onShare}
          testID="daily-share"
        />
      ) : null}
      <View style={styles.row}>
        <Button
          label={overLimit ? t('daily.tryAgain') : t('daily.practiceAgain')}
          variant="secondary"
          onPress={onPracticeAgain}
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
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingStart: spacing.xs,
    paddingEnd: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.tangerineTint,
  },
  chest: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.sunshineTint,
    borderWidth: 1,
    borderColor: colors.sunshine,
    borderBottomWidth: 1 + lip.sm,
    borderBottomColor: colors.sunshineLip,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  half: { flex: 1 },
});
