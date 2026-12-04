import { useReducedMotion } from 'react-native-reanimated';

import { effectiveReducedMotion } from '@/state/settingsModel';
import { selectReducedMotion, useSettingsStore } from '@/state/settingsStore';

/** The Reduced motion setting resolved against the system preference (spec §18). */
export function useEffectiveReducedMotion(): boolean {
  const setting = useSettingsStore(selectReducedMotion);
  const system = useReducedMotion();
  return effectiveReducedMotion(setting, system);
}
