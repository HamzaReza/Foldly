import { useTranslation } from 'react-i18next';

import type { StuckReason } from '@/game/usePlaySession';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface DailyStuckOverlayProps {
  reason: StuckReason;
  canUndo: boolean;
  reducedMotion: boolean;
  onUndo: () => void;
  onRestart: () => void;
  onClose: () => void;
}

const TITLES: Record<StuckReason, string> = {
  noPunches: 'stuck.noPunchesTitle',
  unsolvable: 'stuck.unsolvableTitle',
  wrongHole: 'stuck.unsolvableTitle',
};

/** Stuck in the Daily (spec §11): Extra Punch is not available there, so only Undo or Restart. */
export function DailyStuckOverlay({
  reason,
  canUndo,
  reducedMotion,
  onUndo,
  onRestart,
  onClose,
}: DailyStuckOverlayProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t(TITLES[reason])}
      message={reason === 'wrongHole' ? t('stuck.wrongHoleBody') : t('daily.stuckBody')}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon={reason === 'noPunches' ? 'radio-button-off' : 'help-buoy'}
      tone="tangerine"
      testID="stuck-overlay"
    >
      <Button label={t('stuck.undo')} onPress={onUndo} disabled={!canUndo} />
      <Button label={t('stuck.restart')} variant="ghost" icon="refresh" onPress={onRestart} />
    </Dialog>
  );
}
