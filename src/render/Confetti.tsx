import { createPicture, Picture, Skia } from '@shopify/react-native-skia';
import { memo } from 'react';
import { useDerivedValue } from 'react-native-reanimated';

import type { BoardValues, ConfettiPiece } from './boardValues';
import { makeFillPaint } from './scene';
import { CONFETTI_MS } from './timings';

/** At most 40 pieces (spec §9). */
export const MAX_CONFETTI = 40;
const COLORS = ['#E0663D', '#F2B544', '#4E9F8A', '#5B7FC7', '#C35C8F'];

/** Confetti bursts during the win hold, each popping from behind a different corner of the sheet. */
export const CONFETTI_BURSTS = 4;

/**
 * Deterministic bursts around the revealed sheet `rect`: `count` pieces (capped at 40) split over
 * `CONFETTI_BURSTS` corners, popping one after another so the last burst ends by `holdMs`.
 */
export function makeConfetti(
  count: number,
  rect: { x: number; y: number; width: number; height: number },
  holdMs: number,
  seed: number,
): ConfettiPiece[] {
  let state = seed >>> 0;
  const rand = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Corners in a crossing order: top left, bottom right, top right, bottom left.
  const corners: [number, number][] = [
    [0, 0],
    [1, 1],
    [1, 0],
    [0, 1],
  ];
  const step = Math.max(0, holdMs - CONFETTI_MS) / (CONFETTI_BURSTS - 1);
  const total = Math.min(count, MAX_CONFETTI);
  const pieces: ConfettiPiece[] = [];
  for (let i = 0; i < total; i++) {
    const burst = i % CONFETTI_BURSTS;
    const [cx, cy] = corners[burst]!;
    // Mostly out and away from the sheet (a few fly back over it, passing behind), always
    // upwards first; gravity in the renderer brings them down.
    const dirX = cx === 0 ? -1 : 1;
    pieces.push({
      x: rect.x + cx * rect.width - dirX * 10 * rand(),
      y: rect.y + cy * rect.height - 10 * rand(),
      vx: dirX * (-80 + 360 * rand()),
      vy: -(220 + 320 * rand()),
      spin: (rand() - 0.5) * 900,
      size: 7 + 6 * rand(),
      color: COLORS[i % COLORS.length]!,
      delay: Math.round(burst * step),
    });
  }
  return pieces;
}

interface ConfettiProps {
  values: BoardValues;
}

/** Paper confetti bursts during the win hold; positions follow one UI-thread clock (ms). */
function ConfettiComponent({ values }: ConfettiProps) {
  const { confetti, confettiClock } = values;

  const picture = useDerivedValue(() => {
    const pieces = confetti.get();
    const ms = confettiClock.get();
    return createPicture((canvas) => {
      if (pieces.length === 0) return;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i]!;
        const local = ms - p.delay;
        if (local < 0 || local > CONFETTI_MS) continue;
        const t = local / 1000;
        const fade = 1 - local / CONFETTI_MS;
        const x = p.x + p.vx * t;
        const y = p.y + p.vy * t + 520 * t * t;
        const paint = makeFillPaint(p.color);
        paint.setAlphaf(Math.min(1, fade * 1.6));
        canvas.save();
        canvas.rotate(p.spin * t, x, y);
        canvas.drawRect(Skia.XYWHRect(x - p.size / 2, y - p.size / 4, p.size, p.size / 2), paint);
        canvas.restore();
      }
    });
  });

  return <Picture picture={picture} />;
}

export const Confetti = memo(ConfettiComponent);
