import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface RestartDialogProps {
  reducedMotion: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Restart confirmation, shown only when a hint or an Extra Punch was used in this attempt (Back
 * and the backdrop cancel). The submit button is a verb, not a copy of the title.
 */
export function RestartDialog({ reducedMotion, onConfirm, onCancel }: RestartDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('restart.title')}
      message={t('restart.body')}
      onClose={onCancel}
      reducedMotion={reducedMotion}
      icon="refresh"
      tone="sky"
      testID="restart-dialog"
    >
      <Button
        label={t('restart.confirm')}
        icon="refresh"
        onPress={onConfirm}
        testID="restart-confirm"
      />
      <Button label={t('restart.cancel')} variant="secondary" onPress={onCancel} />
    </Dialog>
  );
}
