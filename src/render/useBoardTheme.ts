import { useMemo } from 'react';

import {
  selectActiveShape,
  selectActiveSkin,
  selectIsVip,
  selectOwnedShapes,
  selectOwnedSkins,
  useProgressStore,
} from '@/state/progressStore';
import { selectHighContrast, useSettingsStore } from '@/state/settingsStore';

import { resolveHoleShape, type HoleShapeId } from './holeShapes';
import { resolveBoardSkin, type PaperSkin } from './skins';

export interface BoardTheme {
  skin: PaperSkin;
  shape: HoleShapeId;
}

/**
 * The skin and hole shape the board draws: the player's active choices when usable (else Notebook
 * and the circle), with the high-contrast colours when that setting is on.
 */
export function useBoardTheme(): BoardTheme {
  const activeSkin = useProgressStore(selectActiveSkin);
  const ownedSkins = useProgressStore(selectOwnedSkins);
  const vip = useProgressStore(selectIsVip);
  const activeShape = useProgressStore(selectActiveShape);
  const ownedShapes = useProgressStore(selectOwnedShapes);
  const highContrast = useSettingsStore(selectHighContrast);
  const skin = useMemo(
    () => resolveBoardSkin(activeSkin, ownedSkins, vip, highContrast),
    [activeSkin, ownedSkins, vip, highContrast],
  );
  return { skin, shape: resolveHoleShape(activeShape, ownedShapes) };
}
