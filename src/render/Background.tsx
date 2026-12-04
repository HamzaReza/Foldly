import { LinearGradient, Rect, vec } from '@shopify/react-native-skia';
import { memo } from 'react';

import type { PaperSkin } from './skins';

interface BackgroundProps {
  width: number;
  height: number;
  skin: PaperSkin;
}

/** The desk behind the paper: a static gradient from the skin (never animated). */
function BackgroundComponent({ width, height, skin }: BackgroundProps) {
  return (
    <Rect x={0} y={0} width={width} height={height}>
      <LinearGradient
        start={vec(0, 0)}
        end={vec(0, height)}
        colors={[skin.background[0], skin.background[1]]}
      />
    </Rect>
  );
}

export const Background = memo(BackgroundComponent);
