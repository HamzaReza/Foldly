import { createPicture, Picture, Skia } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { useDerivedValue } from 'react-native-reanimated';

import type { BoardValues } from './boardValues';
import type { HoleShapeId } from './holeShapes';
import { drawPaper, makePaperPaints } from './scene';
import type { PaperSkin } from './skins';

interface PaperProps {
  values: BoardValues;
  skin: PaperSkin;
  shape: HoleShapeId;
  /** Effective quality: low drops the noise texture and the flap shadow. */
  high: boolean;
  reducedMotion: boolean;
}

const SHAKE_PX = 4;

/** The paper stack, drawn on the UI thread from the current scene and progress. */
function PaperComponent({ values, skin, shape, high, reducedMotion }: PaperProps) {
  const { scene, progress, shake, shakeClock } = values;
  const noiseShader = useMemo(
    () => (high && skin.noise > 0 ? Skia.Shader.MakeFractalNoise(0.9, 0.9, 2, 7, 0, 0) : null),
    [high, skin.noise],
  );
  const style = useMemo(() => ({ shape }), [shape]);
  const shadows = high && !reducedMotion;

  const picture = useDerivedValue(() => {
    const current = scene.get();
    const p = progress.get();
    const target = shake.get();
    const clock = shakeClock.get();
    const offset = target.x < 0 ? 0 : Math.sin(clock * Math.PI * 6) * SHAKE_PX * (1 - clock);
    return createPicture((canvas) => {
      const paints = makePaperPaints(skin, high, noiseShader);
      drawPaper(
        canvas,
        paints,
        current,
        p,
        { x: target.x, y: target.y, offset },
        { style, shadows },
      );
    });
  });

  return <Picture picture={picture} />;
}

export const Paper = memo(PaperComponent);
