/**
 * Hole shapes (spec §8): cosmetic only, they change how holes and the target look, never the
 * logic. Phase 1 ships the free circle; star, heart, flower and diamond join it in Phase 2.
 */
import type { SkPathBuilder } from '@shopify/react-native-skia';

export type HoleShapeId = 'circle';

export type HoleShapeUnlock = { kind: 'free' } | { kind: 'coins'; price: number };

export interface HoleShape {
  id: HoleShapeId;
  unlock: HoleShapeUnlock;
  /** Hole radius as a fraction of the cell size. */
  radius: number;
}

export const HOLE_SHAPES: Readonly<Record<HoleShapeId, HoleShape>> = {
  circle: { id: 'circle', unlock: { kind: 'free' }, radius: 0.27 },
};

export const DEFAULT_HOLE_SHAPE_ID: HoleShapeId = 'circle';

export const isHoleShapeId = (value: unknown): value is HoleShapeId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOLE_SHAPES, value);

/**
 * Adds the hole outline centred at (cx, cy) with radii (rx, ry) to a path being built. The radii
 * differ while a cell is squashed edge-on during a fold.
 */
export function addHoleShape(
  builder: SkPathBuilder,
  shape: HoleShapeId,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  'worklet';
  switch (shape) {
    case 'circle':
      builder.addOval({ x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2 });
      break;
  }
}
