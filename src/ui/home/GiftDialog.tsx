import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { giftReward, GIFT_CYCLE_LENGTH, normaliseGiftIndex, type Reward } from '@/config/economy';
import { playSound } from '@/services/audio';
import { useProgressStore } from '@/state/progressStore';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { colors, fontSizes } from '@/ui/tokens';

import { RewardList } from './RewardList';

interface GiftDialogProps {
  today: string;
  claimable: boolean;
  /** The cycle position of the next gift (the progress store's `giftDayIndex`). */
  dayIndex: number;
  reducedMotion: boolean;
  onClose: () => void;
}

type Collected = { reward: Reward; dayIndex: number };

/**
 * Daily gift (spec §12.1, DECISIONS 55). Claimable: shows the day's reward with Collect, which
 * claims it in one store update and then shows what was added. Already claimed today: shows the
 * next gift and when it comes.
 */
export function GiftDialog({ today, claimable, dayIndex, reducedMotion, onClose }: GiftDialogProps) {
  const { t } = useTranslation();
  const [collected, setCollected] = useState<Collected | null>(null);

  const collect = () => {
    const outcome = useProgressStore.getState().claimGift(today);
    if (outcome === null) {
      onClose();
      return;
    }
    playSound('coin');
    setCollected({ reward: outcome.reward, dayIndex: outcome.dayIndex });
  };

  const day = (index: number) =>
    t('home.giftDay', { day: normaliseGiftIndex(index) + 1, total: GIFT_CYCLE_LENGTH });

  if (collected !== null) {
    return (
      <Dialog
        title={t('home.giftCollected')}
        message={day(collected.dayIndex)}
        onClose={onClose}
        reducedMotion={reducedMotion}
        testID="gift-dialog"
      >
        <RewardList reward={collected.reward} />
        <Button label={t('home.giftDone')} onPress={onClose} testID="gift-done" />
      </Dialog>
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
  next: { textAlign: 'center', fontSize: fontSizes.small, fontWeight: '700', color: colors.inkMuted },
});
