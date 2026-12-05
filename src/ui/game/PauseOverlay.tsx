import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { selectSound, selectVibration, useSettingsStore } from '@/state/settingsStore';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { ToggleRow } from '@/ui/ToggleRow';
import { colors, radii, spacing } from '@/ui/tokens';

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
      icon="pause"
      tone="indigo"
      testID="pause-overlay"
    >
      <View style={styles.toggles}>
        <ToggleRow label={t('pause.sound')} value={sound} onChange={settings.setSound} />
        <ToggleRow
          label={t('pause.vibration')}
          value={vibration}
          onChange={settings.setVibration}
        />
      </View>
      <Button label={t('pause.resume')} size="lg" icon="play" onPress={onResume} testID="resume" />
      <View style={styles.row}>
        <Button
          label={t('pause.restart')}
          variant="secondary"
          icon="refresh"
          onPress={onRestart}
          style={styles.half}
        />
        <Button
          label={t('pause.home')}
          variant="ghost"
          icon="home"
          onPress={onHome}
          style={styles.half}
        />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  toggles: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.xs,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
});
