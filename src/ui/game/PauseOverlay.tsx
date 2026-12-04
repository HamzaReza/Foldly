import { useTranslation } from 'react-i18next';

import { selectSound, selectVibration, useSettingsStore } from '@/state/settingsStore';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { ToggleRow } from '@/ui/ToggleRow';

interface PauseOverlayProps {
  reducedMotion: boolean;
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
}

/**
 * Pause (spec §12): Resume, Restart, Home, plus Sound and Vibration, the two settings worth
 * changing mid-level. Everything else lives on the Settings screen.
 */
export function PauseOverlay({ reducedMotion, onResume, onRestart, onHome }: PauseOverlayProps) {
  const { t } = useTranslation();
  const sound = useSettingsStore(selectSound);
  const vibration = useSettingsStore(selectVibration);
  const settings = useSettingsStore.getState();
  return (
    <Dialog
      title={t('pause.title')}
      onClose={onResume}
      reducedMotion={reducedMotion}
      testID="pause-overlay"
    >
      <ToggleRow label={t('pause.sound')} value={sound} onChange={settings.setSound} />
      <ToggleRow label={t('pause.vibration')} value={vibration} onChange={settings.setVibration} />
      <Button label={t('pause.resume')} onPress={onResume} testID="resume" />
      <Button label={t('pause.restart')} variant="secondary" onPress={onRestart} />
      <Button label={t('pause.home')} variant="ghost" onPress={onHome} />
    </Dialog>
  );
}
