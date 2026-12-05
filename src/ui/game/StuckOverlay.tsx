import { useTranslation } from 'react-i18next';

import { ECONOMY } from '@/config/economy';
import type { StuckReason } from '@/game/usePlaySession';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface StuckOverlayProps {
  reason: StuckReason;
  canUndo: boolean;
  canExtraPunch: boolean;
  /** Owned Extra Punches (otherwise the coin price is shown). */
  extraPunchStock: number;
  reducedMotion: boolean;
  onUndo: () => void;
  onExtraPunch: () => void;
  onRestart: () => void;
  onClose: () => void;
}

const TEXT: Record<StuckReason, { title: string; body: string }> = {
  noPunches: { title: 'stuck.noPunchesTitle', body: 'stuck.noPunchesBody' },
  unsolvable: { title: 'stuck.unsolvableTitle', body: 'stuck.unsolvableBody' },
  wrongHole: { title: 'stuck.unsolvableTitle', body: 'stuck.wrongHoleBody' },
};

/**
 * Stuck handling (spec §11): cap used up, or the solver proved no solution remains. With a hole
 * outside the pattern no number of punches can help, so Extra Punch is not offered.
 */
export function StuckOverlay({
  reason,
  canUndo,
  canExtraPunch,
  extraPunchStock,
  reducedMotion,
  onUndo,
  onExtraPunch,
  onRestart,
  onClose,
}: StuckOverlayProps) {
  const { t } = useTranslation();
  const extraLabel =
    extraPunchStock > 0
      ? `${t('stuck.extraPunch')} (${extraPunchStock})`
      : `${t('stuck.extraPunch')} (${t('common.coins', { count: ECONOMY.extraPunchCost })})`;
  return (
    <Dialog
      title={t(TEXT[reason].title)}
      message={t(TEXT[reason].body)}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon={reason === 'noPunches' ? 'radio-button-off' : 'help-buoy'}
      tone="tangerine"
      testID="stuck-overlay"
    >
      <Button label={t('stuck.undo')} onPress={onUndo} disabled={!canUndo} />
      {reason !== 'wrongHole' ? (
        <Button
          label={extraLabel}
          variant="gold"
          icon="add-circle"
          onPress={onExtraPunch}
          disabled={!canExtraPunch}
        />
      ) : null}
      <Button label={t('stuck.restart')} variant="ghost" icon="refresh" onPress={onRestart} />
    </Dialog>
  );
}
