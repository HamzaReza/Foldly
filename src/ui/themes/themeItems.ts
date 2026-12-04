/**
 * Pure view-model helpers for the Themes screen. The rules themselves (prices, usability, what
 * can be bought) live in `src/render/skins.ts`, `src/render/holeShapes.ts` and the store's
 * unlock actions; this only maps them onto card states.
 */
import { HOLE_SHAPES, isHoleShapeUsable, type HoleShapeId } from '@/render/holeShapes';
import { isSkinUsable, SKINS, type SkinId } from '@/render/skins';

import type { ThemeItemStatus } from './ThemeCard';

export type ThemeItem = { kind: 'skin'; id: SkinId } | { kind: 'shape'; id: HoleShapeId };

/** A skin card's state; `inUseId` is the skin the board actually draws (`useBoardTheme`). */
export function skinStatus(
  id: SkinId,
  ownedSkins: readonly string[],
  vip: boolean,
  inUseId: SkinId,
): ThemeItemStatus {
  if (id === inUseId) return { kind: 'inUse' };
  if (isSkinUsable(id, ownedSkins, vip)) return { kind: 'owned' };
  const unlock = SKINS[id].unlock;
  switch (unlock.kind) {
    case 'coins':
      return { kind: 'coins', price: unlock.price };
    case 'starterPack':
      return { kind: 'starterPack' };
    case 'vip':
      return { kind: 'vip' };
    case 'free':
      return { kind: 'owned' };
  }
}

/** A hole-shape card's state; `inUseId` is the shape the board actually draws. */
export function shapeStatus(
  id: HoleShapeId,
  ownedShapes: readonly string[],
  inUseId: HoleShapeId,
): ThemeItemStatus {
  if (id === inUseId) return { kind: 'inUse' };
  if (isHoleShapeUsable(id, ownedShapes)) return { kind: 'owned' };
  const unlock = HOLE_SHAPES[id].unlock;
  return unlock.kind === 'coins' ? { kind: 'coins', price: unlock.price } : { kind: 'owned' };
}

/** Columns of the card grid for a window width (2 on phones, 3 on tablets and unfolded phones). */
export const themeGridColumns = (windowWidth: number): number => (windowWidth >= 600 ? 3 : 2);
