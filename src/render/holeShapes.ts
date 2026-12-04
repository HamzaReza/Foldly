/**
 * Hole shapes (spec §8): cosmetic only, they change how holes and the target look, never the
 * logic. Circle is free; star, heart, flower and diamond are coin unlocks (spec §13 prices).
 *
 * Every non-circle shape is one simple closed polygon in unit coordinates (centred, inside
 * [-1, 1]², y down), computed once at load. A simple contour matters: the paper cuts holes with
 * the even-odd fill rule, so a self-overlapping outline would leave paper islands inside a hole.
 */
import type { SkPathBuilder } from '@shopify/react-native-skia';

import { ECONOMY } from '@/config/economy';

export type HoleShapeId = 'circle' | 'star' | 'heart' | 'flower' | 'diamond';

export type HoleShapeUnlock = { kind: 'free' } | { kind: 'coins'; price: number };

export interface HoleShape {
  id: HoleShapeId;
  unlock: HoleShapeUnlock;
  /** Hole radius as a fraction of the cell size (per shape, so all shapes look about as big). */
  radius: number;
}

export const HOLE_SHAPES: Readonly<Record<HoleShapeId, HoleShape>> = {
  circle: { id: 'circle', unlock: { kind: 'free' }, radius: 0.27 },
  star: {
    id: 'star',
    unlock: { kind: 'coins', price: ECONOMY.holeShapePrices.star },
    radius: 0.36,
  },
  heart: {
    id: 'heart',
    unlock: { kind: 'coins', price: ECONOMY.holeShapePrices.heart },
    radius: 0.31,
  },
  flower: {
    id: 'flower',
    unlock: { kind: 'coins', price: ECONOMY.holeShapePrices.flower },
    radius: 0.32,
  },
  diamond: {
    id: 'diamond',
    unlock: { kind: 'coins', price: ECONOMY.holeShapePrices.diamond },
    radius: 0.33,
  },
};

/** Display order for the Themes screen. */
export const HOLE_SHAPE_IDS: readonly HoleShapeId[] = [
  'circle',
  'star',
  'heart',
  'flower',
  'diamond',
];

export const DEFAULT_HOLE_SHAPE_ID: HoleShapeId = 'circle';

export const isHoleShapeId = (value: unknown): value is HoleShapeId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOLE_SHAPES, value);

/** Coin price of a hole shape, or null when it is free. */
export const holeShapeCoinPrice = (id: HoleShapeId): number | null => {
  const unlock = HOLE_SHAPES[id].unlock;
  return unlock.kind === 'coins' ? unlock.price : null;
};

/** Free shapes always; the rest once owned. */
export const isHoleShapeUsable = (id: HoleShapeId, ownedShapes: readonly string[]): boolean =>
  HOLE_SHAPES[id].unlock.kind === 'free' || ownedShapes.includes(id);

/** The shape the board draws: the active one when usable, otherwise the circle. */
export const resolveHoleShape = (
  activeShape: string,
  ownedShapes: readonly string[],
): HoleShapeId =>
  isHoleShapeId(activeShape) && isHoleShapeUsable(activeShape, ownedShapes)
    ? activeShape
    : DEFAULT_HOLE_SHAPE_ID;

type Point = readonly [number, number];

const round = (v: number): number => Math.round(v * 10000) / 10000;

/** Centres the points' bounding box on the origin and scales its longer side to 2. */
function normalise(points: readonly Point[]): number[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const scale = 2 / Math.max(maxX - minX, maxY - minY);
  const out: number[] = [];
  for (const [x, y] of points) out.push(round((x - cx) * scale), round((y - cy) * scale));
  return out;
}

const polar = (count: number, radius: (angle: number) => number): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const r = radius(a);
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  });

/** Five-pointed star, one point up (inner radius 0.45 of the outer). */
const starPoints = (): Point[] =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 1 : 0.45;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  });

/** The classic heart curve (x = 16 sin³t, y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t), y down. */
const heartPoints = (): Point[] =>
  Array.from({ length: 40 }, (_, i) => {
    const t = (i * 2 * Math.PI) / 40;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return [x, y] as const;
  });

/** Five rounded petals, one up: r = 0.62 + 0.38 cos 5φ. */
const flowerPoints = (): Point[] => polar(60, (a) => 0.62 + 0.38 * Math.cos(5 * (a + Math.PI / 2)));

const diamondPoints = (): Point[] => [
  [0, -1],
  [0.78, 0],
  [0, 1],
  [-0.78, 0],
];

/** Flat [x0, y0, x1, y1, …] outlines in unit coordinates (the circle is drawn as an oval). */
export const HOLE_OUTLINES: Readonly<Record<Exclude<HoleShapeId, 'circle'>, readonly number[]>> = {
  star: normalise(starPoints()),
  heart: normalise(heartPoints()),
  flower: normalise(flowerPoints()),
  diamond: normalise(diamondPoints()),
};

/**
 * Adds the hole outline centred at (cx, cy) with radii (rx, ry) to a path being built. The radii
 * differ while a cell is squashed edge-on during a fold. Outside the board, build a path with
 * `Skia.PathBuilder.Make()`, call this, then `build()`.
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
  if (shape === 'circle') {
    builder.addOval({ x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2 });
    return;
  }
  const outline = HOLE_OUTLINES[shape];
  builder.moveTo(cx + outline[0]! * rx, cy + outline[1]! * ry);
  for (let i = 2; i < outline.length; i += 2) {
    builder.lineTo(cx + outline[i]! * rx, cy + outline[i + 1]! * ry);
  }
  builder.close();
}
