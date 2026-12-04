import { createPicture, Picture, Skia } from '@shopify/react-native-skia';
import { memo } from 'react';
import { useDerivedValue } from 'react-native-reanimated';

import type { BoardValues } from './boardValues';
import { makeFillPaint, makeLinePaint } from './scene';
import type { PaperSkin } from './skins';

interface PunchToolProps {
  values: BoardValues;
  skin: PaperSkin;
}

const STEEL_DARK = '#7D8791';
const STEEL = '#AEB6BF';
const STEEL_LIGHT = '#E6EAEE';
/** The tool hovers this many cell sizes above the paper before it comes down. */
const HOVER = 1.1;

/**
 * The steel punch (spec §9): it comes down onto the tapped spot, rests there while the hole
 * appears, then lifts away; 5–8 paper dots fall from the hole at contact.
 */
function PunchToolComponent({ values, skin }: PunchToolProps) {
  const { scene, progress } = values;

  const picture = useDerivedValue(() => {
    const current = scene.get();
    const elapsed = progress.get();
    return createPicture((canvas) => {
      if (current.kind !== 'punch') return;
      const c = current.geo.c;
      const { cx, cy, contact, lift, end } = current;

      if (elapsed >= contact) {
        const dot = makeFillPaint(skin.front);
        const rim = makeLinePaint(skin.edge, 0.8);
        for (let i = 0; i < current.particles.length; i++) {
          const p = current.particles[i]!;
          const t = (elapsed - contact) / current.particleMs;
          if (t >= 1) continue;
          const x = cx + p.vx * t;
          const y = cy + p.vy * t + c * 0.9 * t * t;
          const r = p.radius * (1 - 0.4 * t);
          dot.setAlphaf(1 - t);
          rim.setAlphaf(1 - t);
          canvas.drawCircle(x, y, r, dot);
          canvas.drawCircle(x, y, r, rim);
        }
      }

      if (elapsed >= end) return;
      let height: number;
      if (elapsed < contact) height = 1 - elapsed / Math.max(1, contact);
      else if (elapsed < lift) height = 0;
      else height = (elapsed - lift) / Math.max(1, end - lift);
      const eased = height * height * (3 - 2 * height);
      const h = eased * HOVER * c;
      const radius = c * 0.3 * (1 + 0.25 * eased);

      const shadow = makeFillPaint('#000000');
      shadow.setAlphaf(0.28 * (1 - 0.7 * eased));
      canvas.drawCircle(cx + 2 + h * 0.15, cy + 3 + h * 0.15, c * 0.3 * (1 + 0.4 * eased), shadow);

      const bx = cx - h * 0.3;
      const by = cy - h;
      canvas.drawCircle(bx, by, radius, makeFillPaint(STEEL_DARK));
      canvas.drawCircle(
        bx - radius * 0.08,
        by - radius * 0.08,
        radius * 0.86,
        makeFillPaint(STEEL),
      );
      const shine = makeFillPaint(STEEL_LIGHT);
      shine.setAlphaf(0.85);
      canvas.drawOval(
        Skia.XYWHRect(bx - radius * 0.55, by - radius * 0.6, radius * 0.6, radius * 0.38),
        shine,
      );
      if (elapsed >= contact && elapsed < lift) {
        const ring = makeLinePaint(STEEL_DARK, 1.5);
        ring.setAlphaf(0.6);
        canvas.drawCircle(cx, cy, radius * 1.15, ring);
      }
    });
  });

  return <Picture picture={picture} />;
}

export const PunchTool = memo(PunchToolComponent);
