import { BlurStyle, createPicture, Picture, Skia } from '@shopify/react-native-skia';
import { memo } from 'react';
import { useDerivedValue } from 'react-native-reanimated';

import type { BoardValues } from './boardValues';
import { creaseLine, decodeCrease, type PlayLayout } from './layout';
import { makeFillPaint, makeLinePaint, restingGeometry } from './scene';
import type { PaperSkin } from './skins';

interface CreaseOverlayProps {
  values: BoardValues;
  layout: PlayLayout;
  skin: PaperSkin;
}

/**
 * The selected crease (a strong accent line) and the pulsing guide of a hint or the tutorial:
 * the crease plus a tint over the side that folds, or a ring around the spot to punch. Hidden
 * while an animation owns the board.
 */
function CreaseOverlayComponent({ values, layout, skin }: CreaseOverlayProps) {
  const { scene, selected, guide, pulse, busy } = values;

  const picture = useDerivedValue(() => {
    const isBusy = busy.get();
    const geo = restingGeometry(scene.get());
    const code = selected.get();
    const mark = guide.get();
    const beat = pulse.get();
    return createPicture((canvas) => {
      if (isBusy || geo.w === 0) return;
      const c = geo.c;
      if (mark !== null && mark.kind === 'fold') {
        const crease = decodeCrease(mark.crease);
        if (crease !== null && crease.k < (crease.axis === 'v' ? geo.w : geo.h)) {
          const tint = makeFillPaint(skin.accent);
          tint.setAlphaf(0.08 + 0.14 * beat);
          const split = (crease.axis === 'v' ? geo.ox : geo.oy) + crease.k * c;
          if (crease.axis === 'v') {
            const x0 = mark.side === 'L' ? geo.ox : split;
            const x1 = mark.side === 'L' ? split : geo.ox + geo.w * c;
            canvas.drawRect(Skia.XYWHRect(x0, geo.oy, x1 - x0, geo.h * c), tint);
          } else {
            const y0 = mark.side === 'L' ? geo.oy : split;
            const y1 = mark.side === 'L' ? split : geo.oy + geo.h * c;
            canvas.drawRect(Skia.XYWHRect(geo.ox, y0, geo.w * c, y1 - y0), tint);
          }
          const line = creaseLine(layout, geo.w, geo.h, crease);
          const glow = makeLinePaint(skin.accent, 6 + 4 * beat);
          glow.setAlphaf(0.25 + 0.35 * beat);
          glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 3, true));
          canvas.drawLine(line.x1, line.y1, line.x2, line.y2, glow);
        }
      }
      if (mark !== null && mark.kind === 'punch' && mark.x < geo.w && mark.y < geo.h) {
        const ring = makeLinePaint(skin.accent, 3);
        ring.setAlphaf(0.5 + 0.5 * beat);
        const cx = geo.ox + (mark.x + 0.5) * c;
        const cy = geo.oy + (mark.y + 0.5) * c;
        canvas.drawCircle(cx, cy, c * (0.36 + 0.08 * beat), ring);
      }
      const crease = decodeCrease(code);
      if (crease !== null && crease.k < (crease.axis === 'v' ? geo.w : geo.h)) {
        const line = creaseLine(layout, geo.w, geo.h, crease);
        const halo = makeLinePaint('#FFFFFF', 8);
        halo.setAlphaf(0.7);
        canvas.drawLine(line.x1, line.y1, line.x2, line.y2, halo);
        canvas.drawLine(line.x1, line.y1, line.x2, line.y2, makeLinePaint(skin.accent, 4));
      }
    });
  });

  return <Picture picture={picture} />;
}

export const CreaseOverlay = memo(CreaseOverlayComponent);
