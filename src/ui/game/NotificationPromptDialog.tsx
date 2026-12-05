import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface NotificationPromptDialogProps {
  reducedMotion: boolean;
  onAllow: () => void;
  onLater: () => void;
}

/**
 * The notification soft prompt (spec §16), shown after a qualifying win once the player leaves the
 * win screen. Only "Allow" goes on to the Android permission dialog; Back and the backdrop count as
 * "Not now".
 */
export function NotificationPromptDialog({
  reducedMotion,
  onAllow,
  onLater,
}: NotificationPromptDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('notifications.promptTitle')}
      message={t('notifications.promptBody')}
      onClose={onLater}
      reducedMotion={reducedMotion}
      icon="notifications"
      tone="violet"
      testID="notification-prompt"
    >
      <Button
        label={t('notifications.promptAllow')}
        icon="notifications"
        onPress={onAllow}
        testID="notification-prompt-allow"
      />
      <Button
        label={t('notifications.promptLater')}
        variant="secondary"
        onPress={onLater}
        testID="notification-prompt-later"
      />
    </Dialog>
  );
}
