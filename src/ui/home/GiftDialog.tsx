import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { giftReward, GIFT_CYCLE_LENGTH, normaliseGiftIndex, type Reward } from '@/config/economy';
import { ensureAdsStarted, useAdsAvailable } from '@/services/ads';
import { playSound } from '@/services/audio';
import { useProgressStore } from '@/state/progressStore';
import { RewardedAdButton } from '@/ui/ads/RewardedAdButton';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Toast } from '@/ui/Toast';
import { colors, fontSizes, spacing } from '@/ui/tokens';

import { RewardList } from './RewardList';

interface GiftDialogProps {
  today: string;
  claimable: boolean;
  /** The cycle position of the next gift (the progress store's `giftDayIndex`). */
  dayIndex: number;
  reducedMotion: boolean;
  onClose: () => void;
}

type Collected = { reward: Reward; dayIndex: number; doubled: boolean };

const doubleOf = (r: Reward): Reward => ({
  coins: r.coins * 2,
  hints: r.hints * 2,
  extraPunches: r.extraPunches * 2,
});

/**
 * Daily gift (spec §12.1, DECISIONS 55). Claimable: shows the day's reward with Collect, which
 * claims it in one store update and then shows what was added, with "Double it ▶" (a rewarded ad,
 * once; the same gift is granted again only on the earned-reward event, spec §15). Already claimed
 * today: shows the next gift and when it comes.
 */
export function GiftDialog({
  today,
  claimable,
  dayIndex,
  reducedMotion,
  onClose,
}: GiftDialogProps) {
  const { t } = useTranslation();
  const [collected, setCollected] = useState<Collected | null>(null);
  const [toastId, setToastId] = useState(0);
  const adsAvailable = useAdsAvailable();
  const clearToast = useCallback(() => setToastId(0), []);

  // Ads start from level 5 (spec §15); the gift can be opened before any level is played.
  useEffect(() => ensureAdsStarted(useProgressStore.getState().level), []);

  const collect = () => {
    const outcome = useProgressStore.getState().claimGift(today);
    if (outcome === null) {
      onClose();
      return;
    }
    playSound('coin');
    setCollected({ reward: outcome.reward, dayIndex: outcome.dayIndex, doubled: false });
  };

  const doubleEarned = (reward: Reward) => {
    useProgressStore.getState().grantReward(reward);
    playSound('coin');
    setCollected((c) => (c === null ? c : { ...c, doubled: true }));
  };

  const toast =
    toastId > 0 ? (
      <Toast id={toastId} text={t('ads.notReady')} bottom={spacing.xxl * 2} onDone={clearToast} />
    ) : null;

  const day = (index: number) =>
    t('home.giftDay', { day: normaliseGiftIndex(index) + 1, total: GIFT_CYCLE_LENGTH });

  if (collected !== null) {
    return (
      <>
        <Dialog
          title={collected.doubled ? t('ads.giftDoubled') : t('home.giftCollected')}
          message={day(collected.dayIndex)}
          onClose={onClose}
          reducedMotion={reducedMotion}
          testID="gift-dialog"
        >
          <RewardList reward={collected.doubled ? doubleOf(collected.reward) : collected.reward} />
          <Button label={t('home.giftDone')} onPress={onClose} testID="gift-done" />
          {adsAvailable && !collected.doubled ? (
            <RewardedAdButton
              placement="DAILY_GIFT_X2"
              label={t('ads.giftDouble')}
              accessibilityLabel={t('ads.giftDoubleA11y')}
              onEarned={() => doubleEarned(collected.reward)}
              onUnavailable={() => setToastId((n) => n + 1)}
              testID="gift-double"
            />
          ) : null}
        </Dialog>
        {toast}
      </>
    );
  }

  if (claimable) {
    return (
      <Dialog
        title={t('home.dailyGift')}
        message={day(dayIndex)}
        onClose={onClose}
        reducedMotion={reducedMotion}
        testID="gift-dialog"
      >
        <RewardList reward={giftReward(dayIndex)} />
        <Button label={t('home.giftCollect')} onPress={collect} testID="gift-collect" />
      </Dialog>
    );
  }

  return (
    <Dialog
      title={t('home.dailyGift')}
      message={t('home.giftTomorrow')}
      onClose={onClose}
      reducedMotion={reducedMotion}
      testID="gift-dialog"
    >
      <Text style={styles.next}>{`${t('home.giftNext')} · ${day(dayIndex)}`}</Text>
      <RewardList reward={giftReward(dayIndex)} />
      <Button label={t('home.giftClose')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  next: {
    textAlign: 'center',
    fontSize: fontSizes.small,
    fontWeight: '700',
    color: colors.inkMuted,
  },
});
