import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

import { RewardedAdButton } from './RewardedAdButton';

interface SkipLevelDialogProps {
  level: number;
  reducedMotion: boolean;
  /** The ad was watched to the reward: skip the level now. */
  onSkip: () => void;
  onUnavailable: () => void;
  onCancel: () => void;
}

/**
 * "Skip this level?" (spec §11): offered after 3 restarts or 2 minutes on one level, never in the
 * Daily. Watching the ad moves on to the next level without stars, coins or an album card.
 */
export function SkipLevelDialog({
  level,
  reducedMotion,
  onSkip,
  onUnavailable,
  onCancel,
}: SkipLevelDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('ads.skipTitle')}
      message={t('ads.skipMessage', { next: level + 1 })}
      onClose={onCancel}
      reducedMotion={reducedMotion}
      icon="play-skip-forward"
      tone="violet"
      testID="skip-dialog"
    >
      <RewardedAdButton
        placement="SKIP_LEVEL"
        label={t('ads.skipConfirm')}
        accessibilityLabel={t('ads.skipConfirmA11y')}
        variant="primary"
        onEarned={onSkip}
        onUnavailable={onUnavailable}
        testID="skip-watch"
      />
      <Button label={t('ads.skipCancel')} variant="secondary" onPress={onCancel} />
    </Dialog>
  );
}
