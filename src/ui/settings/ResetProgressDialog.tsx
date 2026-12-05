import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface ResetProgressDialogProps {
  /** 1 = what is erased, 2 = the final "can't be undone" check (spec §12.8 double confirm). */
  step: 1 | 2;
  reducedMotion: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** One of the two Reset progress confirmations; the second one erases. */
export function ResetProgressDialog({
  step,
  reducedMotion,
  onConfirm,
  onCancel,
}: ResetProgressDialogProps) {
  const { t } = useTranslation();
  const first = step === 1;
  return (
    <Dialog
      // A new key per step replays the entrance, so the second check reads as a new question.
      key={step}
      title={t(first ? 'settings.resetTitle' : 'settings.resetConfirmTitle')}
      message={t(first ? 'settings.resetBody' : 'settings.resetConfirmBody')}
      onClose={onCancel}
      reducedMotion={reducedMotion}
      icon={first ? 'refresh-circle' : 'warning'}
      tone="coral"
      testID={`reset-dialog-${step}`}
    >
      <Button
        label={t(first ? 'settings.resetContinue' : 'settings.resetErase')}
        variant={first ? 'primary' : 'danger'}
        onPress={onConfirm}
        testID="reset-confirm"
      />
      <Button
        label={t('settings.resetKeep')}
        variant="secondary"
        onPress={onCancel}
        testID="reset-cancel"
      />
    </Dialog>
  );
}
