import { useTranslation } from 'react-i18next';

import { useSettingsStore } from '@/state/settingsStore';
import type { QualitySetting, ReducedMotionSetting } from '@/state/settingsModel';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { ToggleRow } from '@/ui/ToggleRow';

interface PauseOverlayProps {
  reducedMotion: boolean;
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
}

/** Pause (spec §12): Resume, Restart, Home, and the settings that matter mid-level. */
export function PauseOverlay({ reducedMotion, onResume, onRestart, onHome }: PauseOverlayProps) {
  const { t } = useTranslation();
  const sound = useSettingsStore((s) => s.sound);
  const vibration = useSettingsStore((s) => s.vibration);
  const motion = useSettingsStore((s) => s.reducedMotion);
  const quality = useSettingsStore((s) => s.quality);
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
      <SegmentedControl<ReducedMotionSetting>
        label={t('pause.reducedMotion')}
        value={motion}
        onChange={settings.setReducedMotion}
        options={[
          { value: 'system', label: t('pause.system') },
          { value: 'on', label: t('pause.on') },
          { value: 'off', label: t('pause.off') },
        ]}
      />
      <SegmentedControl<QualitySetting>
        label={t('pause.quality')}
        value={quality}
        onChange={settings.setQuality}
        options={[
          { value: 'auto', label: t('pause.auto') },
          { value: 'high', label: t('pause.high') },
          { value: 'low', label: t('pause.low') },
        ]}
      />
      <Button label={t('pause.resume')} onPress={onResume} testID="resume" />
      <Button label={t('pause.restart')} variant="secondary" onPress={onRestart} />
      <Button label={t('pause.home')} variant="ghost" onPress={onHome} />
    </Dialog>
  );
}
