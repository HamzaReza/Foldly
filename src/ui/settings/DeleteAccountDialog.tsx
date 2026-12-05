import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface DeleteAccountDialogProps {
  /** 1 = what deleting means, 2 = the final check naming what is deleted (two confirmations). */
  step: 1 | 2;
  /** The signed-in account's email, named in the final check when known. */
  email: string | null;
  /** The delete call is running: the buttons are disabled and Back does nothing. */
  busy: boolean;
  reducedMotion: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** One of the two "Delete account and data" confirmations; the second one deletes. */
export function DeleteAccountDialog({
  step,
  email,
  busy,
  reducedMotion,
  onConfirm,
  onCancel,
}: DeleteAccountDialogProps) {
  const { t } = useTranslation();
  const first = step === 1;
  const message = first
    ? t('settings.deleteBody')
    : email !== null
      ? t('settings.deleteConfirmBodyEmail', { email })
      : t('settings.deleteConfirmBody');
  return (
    <Dialog
      // A new key per step replays the entrance, so the second check reads as a new question.
      key={step}
      title={t(first ? 'settings.deleteTitle' : 'settings.deleteConfirmTitle')}
      message={message}
      onClose={busy ? undefined : onCancel}
      // While deleting, Back is swallowed: the call cannot be cancelled half-way.
      onBack={busy ? () => undefined : undefined}
      reducedMotion={reducedMotion}
      icon={first ? 'trash' : 'warning'}
      tone="coral"
      testID={`delete-dialog-${step}`}
    >
      <Button
        label={
          first
            ? t('settings.deleteContinue')
            : busy
              ? t('settings.deleting')
              : t('settings.deleteForever')
        }
        variant={first ? 'primary' : 'danger'}
        onPress={onConfirm}
        disabled={busy}
        testID="delete-confirm"
      />
      <Button
        label={t('settings.deleteKeep')}
        variant="secondary"
        onPress={onCancel}
        disabled={busy}
        testID="delete-cancel"
      />
    </Dialog>
  );
}
