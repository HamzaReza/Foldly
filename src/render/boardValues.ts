/**
 * Shared values that drive the board canvas, plus the JS-side calls that start its animations.
 * React state never changes per frame: a committed action sets a new scene once and starts one
 * timing on the UI thread; the promise resolves when it ends (false when it was cancelled).
 */
import { useMemo } from 'react';
import {
  cancelAnimation,
  Easing,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Side } from '@shared/fold';

import { NO_CREASE } from './layout';
import type { FoldStep, Geometry, Scene, ShakeState } from './scene';
import { SHAKE_MS } from './timings';

/** A pulsing marker: the guided/hinted crease and side, or the spot to punch. */
export type GuideMark =
  { kind: 'fold'; crease: number; side: Side } | { kind: 'punch'; x: number; y: number };

export interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  size: number;
  color: string;
  /** Ms after the confetti clock starts when this piece pops (bursts are staggered). */
  delay: number;
}

export const BOARD_MODE_FOLD = 0;
export const BOARD_MODE_PUNCH = 1;

export interface BoardValues {
  scene: SharedValue<Scene>;
  /** Fold scenes: steps done (fractional). Punch scenes: elapsed ms. */
  progress: SharedValue<number>;
  /** Selected crease (`encodeCrease`). */
  selected: SharedValue<number>;
  guide: SharedValue<GuideMark | null>;
  pulse: SharedValue<number>;
  /** Cell being shaken (offset unused here; the paper derives it from `shakeClock`). */
  shake: SharedValue<ShakeState>;
  /** 0 → 1 over SHAKE_MS while a cell shakes. */
  shakeClock: SharedValue<number>;
  confetti: SharedValue<ConfettiPiece[]>;
  confettiClock: SharedValue<number>;
  /** BOARD_MODE_FOLD or BOARD_MODE_PUNCH. */
  mode: SharedValue<number>;
  /** An animation owns the board: taps go to the JS queue. */
  busy: SharedValue<boolean>;
}

export interface BoardAnimator {
  values: BoardValues;
  showStatic: (geo: Geometry, holed: number[]) => void;
  /** Plays fold steps forward (from 0) or backward (from steps.length) at `stepMs` per step. */
  playFolds: (
    steps: FoldStep[],
    holed: number[],
    options: { fade: boolean; reverse: boolean; stepMs: number },
  ) => Promise<boolean>;
  playPunch: (scene: Extract<Scene, { kind: 'punch' }>) => Promise<boolean>;
  shakeCell: (x: number, y: number) => void;
  playConfetti: (pieces: ConfettiPiece[], ms: number) => Promise<boolean>;
  setGuide: (guide: GuideMark | null) => void;
  setSelected: (code: number) => void;
  setMode: (mode: number) => void;
  setBusy: (busy: boolean) => void;
  /** Stops every running animation (their promises resolve with false). */
  cancelAll: () => void;
}

const EMPTY_GEOMETRY: Geometry = {
  c: 1,
  w: 0,
  h: 0,
  ox: 0,
  oy: 0,
  gx: [],
  gy: [],
  sx: [],
  sy: [],
  lift: [],
  back: [],
  order: [],
};

const NO_SHAKE: ShakeState = { x: -1, y: -1, offset: 0 };
const PULSE_MS = 650;

export function useBoardAnimator(): BoardAnimator {
  const scene = useSharedValue<Scene>({ kind: 'static', geo: EMPTY_GEOMETRY, holed: [] });
  const progress = useSharedValue(0);
  const selected = useSharedValue(NO_CREASE);
  const guide = useSharedValue<GuideMark | null>(null);
  const pulse = useSharedValue(0);
  const shake = useSharedValue<ShakeState>(NO_SHAKE);
  const shakeClock = useSharedValue(0);
  const confetti = useSharedValue<ConfettiPiece[]>([]);
  const confettiClock = useSharedValue(0);
  const mode = useSharedValue(BOARD_MODE_FOLD);
  const busy = useSharedValue(false);

  return useMemo<BoardAnimator>(() => {
    const animate = (
      value: SharedValue<number>,
      to: number,
      duration: number,
      easing: (t: number) => number,
    ): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        value.set(
          withTiming(to, { duration: Math.max(1, duration), easing }, (finished) => {
            'worklet';
            scheduleOnRN(resolve, finished === true);
          }),
        );
      });

    return {
      values: {
        scene,
        progress,
        selected,
        guide,
        pulse,
        shake,
        shakeClock,
        confetti,
        confettiClock,
        mode,
        busy,
      },
      showStatic: (geo, holed) => {
        cancelAnimation(progress);
        scene.set({ kind: 'static', geo, holed });
        progress.set(0);
      },
      playFolds: (steps, holed, { fade, reverse, stepMs }) => {
        cancelAnimation(progress);
        scene.set({ kind: 'fold', steps, holed, fade });
        progress.set(reverse ? steps.length : 0);
        // The cosine mapping in the scene already eases each step (easeInOutSine).
        return animate(progress, reverse ? 0 : steps.length, stepMs * steps.length, Easing.linear);
      },
      playPunch: (punchScene) => {
        cancelAnimation(progress);
        scene.set(punchScene);
        progress.set(0);
        const total = Math.max(punchScene.end, punchScene.contact + punchScene.particleMs);
        // Resolves when the tool has lifted; the particles keep falling until `total`.
        return new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (ok: boolean): void => {
            if (settled) return;
            settled = true;
            resolve(ok);
          };
          const timer = setTimeout(() => finish(true), punchScene.end);
          animate(progress, total, total, Easing.linear).then((ok) => {
            if (!ok) {
              clearTimeout(timer);
              finish(false);
            }
          });
        });
      },
      shakeCell: (x, y) => {
        cancelAnimation(shakeClock);
        shakeClock.set(0);
        shake.set({ x, y, offset: 0 });
        shakeClock.set(
          withTiming(1, { duration: SHAKE_MS, easing: Easing.linear }, () => {
            'worklet';
            shake.set(NO_SHAKE);
          }),
        );
      },
      playConfetti: (pieces, ms) => {
        cancelAnimation(confettiClock);
        confetti.set(pieces);
        confettiClock.set(0);
        return animate(confettiClock, ms, ms, Easing.linear).then((ok) => {
          confetti.set([]);
          return ok;
        });
      },
      setGuide: (next) => {
        guide.set(next);
        cancelAnimation(pulse);
        pulse.set(0);
        if (next !== null) {
          pulse.set(
            withRepeat(
              withTiming(1, { duration: PULSE_MS, easing: Easing.inOut(Easing.sin) }),
              -1,
              true,
            ),
          );
        }
      },
      setSelected: (code) => selected.set(code),
      setMode: (next) => mode.set(next),
      setBusy: (next) => busy.set(next),
      cancelAll: () => {
        cancelAnimation(progress);
        cancelAnimation(confettiClock);
        confetti.set([]);
      },
    };
  }, [
    scene,
    progress,
    selected,
    guide,
    pulse,
    shake,
    shakeClock,
    confetti,
    confettiClock,
    mode,
    busy,
  ]);
}
