import { Canvas, createPicture, Picture, type SkCanvas } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';

import { Background } from '@/render/Background';
import type { HoleShapeId } from '@/render/holeShapes';
import { drawCell, makeLinePaint, makePaperPaints } from '@/render/scene';
import type { PaperSkin } from '@/render/skins';

interface ThemePreviewProps {
  skin: PaperSkin;
  shape: HoleShapeId;
  width: number;
  height: number;
}

const COLS = 3;
const ROWS = 2;
/** Holed cells of the 3×2 sample sheet, by [col, row]. */
const HOLES: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 1],
];

/**
 * A small sheet in a skin and hole shape (spec §8): two columns of front, a folded-over column
 * showing the hatched back, the crease between them, and two holes cut in the shape. Drawn once
 * per skin/shape with the board's own cell painter, so it matches play exactly (no texture).
 */
function drawSample(
  canvas: SkCanvas,
  skin: PaperSkin,
  shape: HoleShapeId,
  width: number,
  height: number,
): void {
  const c = Math.floor(Math.min((width * 0.8) / COLS, (height * 0.76) / ROWS));
  const x0 = (width - c * COLS) / 2;
  const y0 = (height - c * ROWS) / 2;
  const paints = makePaperPaints(skin, false, null);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const holed = HOLES.some(([hx, hy]) => hx === col && hy === row);
      const backFace = col === COLS - 1;
      drawCell(canvas, paints, { shape }, c, x0 + col * c, y0 + row * c, c, c, backFace, 0, holed);
    }
  }
  const creaseX = x0 + (COLS - 1) * c;
  canvas.drawLine(creaseX + 1, y0, creaseX + 1, y0 + ROWS * c, paints.creaseLight);
  canvas.drawLine(creaseX, y0, creaseX, y0 + ROWS * c, makeLinePaint(skin.crease, 1.5));
}

function ThemePreviewComponent({ skin, shape, width, height }: ThemePreviewProps) {
  const picture = useMemo(
    () => createPicture((canvas) => drawSample(canvas, skin, shape, width, height)),
    [skin, shape, width, height],
  );
  return (
    <Canvas style={{ width, height }}>
      <Background width={width} height={height} skin={skin} />
      <Picture picture={picture} />
    </Canvas>
  );
}

export const ThemePreview = memo(ThemePreviewComponent);
