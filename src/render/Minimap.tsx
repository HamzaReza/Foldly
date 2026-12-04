import {
  createPicture,
  FillType,
  PaintStyle,
  Picture,
  Skia,
  type SkCanvas,
} from '@shopify/react-native-skia';
import { memo } from 'react';
import { useDerivedValue } from 'react-native-reanimated';

import type { BoardValues } from './boardValues';
import { addHoleShape, HOLE_SHAPES, type HoleShapeId } from './holeShapes';
import type { PlayLayout, Rect } from './layout';
import { holesAt, makeFillPaint, makeLinePaint } from './scene';
import type { PaperSkin } from './skins';

interface MinimapProps {
  values: BoardValues;
  layout: PlayLayout;
  /** Level target, 1 = must be holed (per original cell). */
  target: number[];
  skin: PaperSkin;
  shape: HoleShapeId;
}

const HOLE_COLOR = '#3A3227';
const WRONG_COLOR = '#C8372D';
const MISSING_COLOR = 'rgba(58, 50, 39, 0.45)';

function drawSheet(
  canvas: SkCanvas,
  rect: Rect,
  cols: number,
  rows: number,
  skin: PaperSkin,
): void {
  'worklet';
  const r = Skia.RRectXY(Skia.XYWHRect(rect.x, rect.y, rect.width, rect.height), 4, 4);
  canvas.drawRRect(r, makeFillPaint(skin.front));
  const grid = makeLinePaint(skin.crease, 0.75);
  const c = rect.width / cols;
  for (let k = 1; k < cols; k++)
    canvas.drawLine(rect.x + k * c, rect.y, rect.x + k * c, rect.y + rect.height, grid);
  for (let k = 1; k < rows; k++)
    canvas.drawLine(rect.x, rect.y + k * c, rect.x + rect.width, rect.y + k * c, grid);
  canvas.drawRRect(r, makeLinePaint(skin.edge, 1));
}

function holePath(shape: HoleShapeId, cx: number, cy: number, r: number) {
  'worklet';
  const b = Skia.PathBuilder.Make();
  addHoleShape(b, shape, cx, cy, r, r);
  b.setFillType(FillType.Winding);
  return b.build();
}

/**
 * Target and Now (spec §9): the target pattern and the live holes on the full unfolded grid.
 * Holes outside the target are red with an X (shape + colour); target cells still missing show a
 * faint outline. The holes follow the paper: a punch appears here at its contact moment.
 */
function MinimapComponent({ values, layout, target, skin, shape }: MinimapProps) {
  const { scene, progress } = values;
  const { w0, h0, miniCell, minimapTarget, minimapNow } = layout;

  const picture = useDerivedValue(() => {
    const holed = holesAt(scene.get(), progress.get());
    return createPicture((canvas) => {
      drawSheet(canvas, minimapTarget, w0, h0, skin);
      drawSheet(canvas, minimapNow, w0, h0, skin);
      const hole = makeFillPaint(HOLE_COLOR);
      const wrong = makeFillPaint(WRONG_COLOR);
      const missing = makeLinePaint(MISSING_COLOR, 1);
      missing.setStyle(PaintStyle.Stroke);
      const cross = makeLinePaint('#FFFFFF', 1.4);
      const r = Math.max(1.5, HOLE_SHAPES[shape].radius * miniCell * 1.25);
      for (let i = 0; i < w0 * h0; i++) {
        const col = i % w0;
        const row = Math.floor(i / w0);
        const tx = minimapTarget.x + (col + 0.5) * miniCell;
        const nx = minimapNow.x + (col + 0.5) * miniCell;
        const cy = minimapTarget.y + (row + 0.5) * miniCell;
        if (target[i] === 1) canvas.drawPath(holePath(shape, tx, cy, r), hole);
        if (holed[i] === 1 && target[i] === 1) {
          canvas.drawPath(holePath(shape, nx, cy, r), hole);
        } else if (holed[i] === 1) {
          canvas.drawPath(holePath(shape, nx, cy, r * 1.15), wrong);
          const d = r * 0.6;
          canvas.drawLine(nx - d, cy - d, nx + d, cy + d, cross);
          canvas.drawLine(nx - d, cy + d, nx + d, cy - d, cross);
        } else if (target[i] === 1) {
          canvas.drawPath(holePath(shape, nx, cy, r), missing);
        }
      }
    });
  });

  return <Picture picture={picture} />;
}

export const Minimap = memo(MinimapComponent);
