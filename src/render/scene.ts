/**
 * Paper scene (spec §9). The JS thread turns committed fold states into plain geometry (numbers
 * only, so it crosses to the UI thread cheaply); the UI thread draws a frame of it with Skia from
 * one progress value. Nothing here re-renders React per frame.
 *
 * Drawing: every original cell is a rounded square at its stack position, in z order (lowest
 * first), showing its front or back (the back adds a diagonal hatch, so the side is never told by
 * colour alone). Holes are cut out of each layer, so a hole shows the layers below it. Each layer
 * sits 1 px up-left of the one below (up to 6 px), so stacked edges show the paper's thickness.
 *
 * Fold: the flap's cells map p' = L + (p − L)·s about the crease line L with s = cos(πt), which
 * is 1 − 2·easeInOutSine(t); the flap shades darker edge-on (s ≈ 0), lifts with a soft shadow and
 * draws above the rest. The stack recentres along the same eased curve. Reduced motion swaps the
 * flip for a cross-fade.
 */
import {
  BlurStyle,
  ClipOp,
  FillType,
  PaintStyle,
  Skia,
  StrokeCap,
  type SkCanvas,
  type SkPaint,
  type SkShader,
} from '@shopify/react-native-skia';

import { isMovingCoord, type FoldAction, type FoldState } from '@shared/fold';

import { addHoleShape, HOLE_SHAPES, type HoleShapeId } from './holeShapes';
import { stackOrigin, type PlayLayout, type Rect } from './layout';
import type { PaperSkin } from './skins';

/** Each layer of a stack is offset this many px from the one below. */
export const LAYER_OFFSET = 1;
/** …up to this many layers (spec §9: up to 6 px). */
export const MAX_LIFT_LAYERS = 6;
/** How far the flap rises while it is upright. */
const FLAP_RISE = 6;

export interface Geometry {
  /** Cell size in px. */
  c: number;
  /** Stack size and origin. */
  w: number;
  h: number;
  ox: number;
  oy: number;
  /** Per original cell: canvas left/top of its stack position (without the layer offset). */
  gx: number[];
  gy: number[];
  /** Per original cell: stack position. */
  sx: number[];
  sy: number[];
  /** Per original cell: layer offset in px. */
  lift: number[];
  back: number[];
  /** Cell ids by z, lowest first. */
  order: number[];
}

export function buildGeometry(state: FoldState, layout: PlayLayout): Geometry {
  const n = state.w0 * state.h0;
  const c = layout.cell;
  const o = stackOrigin(layout, state.w, state.h);
  const order: number[] = [];
  for (let i = 0; i < n; i++) order.push(i);
  order.sort((a, b) => state.z[a]! - state.z[b]! || a - b);
  const depth = new Map<number, number>();
  const lift: number[] = new Array<number>(n).fill(0);
  for (const id of order) {
    const key = state.y[id]! * 16 + state.x[id]!;
    const rank = depth.get(key) ?? 0;
    depth.set(key, rank + 1);
    lift[id] = Math.min(rank, MAX_LIFT_LAYERS) * LAYER_OFFSET;
  }
  const gx: number[] = [];
  const gy: number[] = [];
  const sx: number[] = [];
  const sy: number[] = [];
  const back: number[] = [];
  for (let i = 0; i < n; i++) {
    sx.push(state.x[i]!);
    sy.push(state.y[i]!);
    gx.push(o.x + state.x[i]! * c);
    gy.push(o.y + state.y[i]! * c);
    back.push(state.back[i]!);
  }
  return { c, w: state.w, h: state.h, ox: o.x, oy: o.y, gx, gy, sx, sy, lift, back, order };
}

export interface FoldStep {
  from: Geometry;
  to: Geometry;
  /** 1 for cells on the moving side. */
  moving: number[];
  /** 0 = vertical crease (x changes), 1 = horizontal. */
  axis: 0 | 1;
  /** The crease line in the `from` frame (x for vertical, y for horizontal). */
  crease: number;
  /** How far the stack recentres along the fold axis. */
  delta: number;
  /** Bounds of the moving side in the `from` frame (for the flap shadow). */
  flap: Rect;
}

export function buildFoldStep(
  before: FoldState,
  action: FoldAction,
  after: FoldState,
  layout: PlayLayout,
): FoldStep {
  const from = buildGeometry(before, layout);
  const to = buildGeometry(after, layout);
  const vertical = action.axis === 'v';
  const coords = vertical ? before.x : before.y;
  const moving: number[] = [];
  let fixedId = -1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < coords.length; i++) {
    const m = isMovingCoord(coords[i]!, action.k, action.side);
    moving.push(m ? 1 : 0);
    if (!m) {
      if (fixedId < 0) fixedId = i;
      continue;
    }
    minX = Math.min(minX, from.gx[i]!);
    minY = Math.min(minY, from.gy[i]!);
    maxX = Math.max(maxX, from.gx[i]! + from.c);
    maxY = Math.max(maxY, from.gy[i]! + from.c);
  }
  // A valid fold always leaves cells on the fixed side; they show the recentring shift.
  const delta =
    fixedId < 0
      ? 0
      : vertical
        ? to.gx[fixedId]! - from.gx[fixedId]!
        : to.gy[fixedId]! - from.gy[fixedId]!;
  return {
    from,
    to,
    moving,
    axis: vertical ? 0 : 1,
    crease: vertical ? from.ox + action.k * from.c : from.oy + action.k * from.c,
    delta,
    flap: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
  };
}

export interface Particle {
  /** Velocity in px per animation (the particle travels this far over its life). */
  vx: number;
  vy: number;
  radius: number;
}

export type Scene =
  | { kind: 'static'; geo: Geometry; holed: number[] }
  /** Progress runs over [0, steps.length]; a reveal or an undone fold runs it backwards. */
  | { kind: 'fold'; steps: FoldStep[]; holed: number[]; fade: boolean }
  /** Progress is elapsed ms. */
  | {
      kind: 'punch';
      geo: Geometry;
      before: number[];
      after: number[];
      /** Punch position centre. */
      cx: number;
      cy: number;
      contact: number;
      lift: number;
      end: number;
      particleMs: number;
      particles: Particle[];
    };

/** The holes on the paper at this moment of the scene (the minimap follows it). */
export const holesAt = (scene: Scene, progress: number): number[] => {
  'worklet';
  if (scene.kind === 'punch') return progress >= scene.contact ? scene.after : scene.before;
  return scene.holed;
};

/** The stack the player sees when the scene is at rest. */
export const restingGeometry = (scene: Scene): Geometry => {
  'worklet';
  if (scene.kind === 'fold') {
    const last = scene.steps[scene.steps.length - 1]!;
    return last.to;
  }
  return scene.geo;
};

export interface PaperPaints {
  front: SkPaint;
  back: SkPaint;
  hatch: SkPaint;
  edge: SkPaint;
  shade: SkPaint;
  noise: SkPaint | null;
  crease: SkPaint;
  creaseLight: SkPaint;
  shadow: SkPaint;
  layer: SkPaint;
}

export function makePaperPaints(
  skin: PaperSkin,
  high: boolean,
  noiseShader: SkShader | null,
): PaperPaints {
  'worklet';
  const fill = (color: string): SkPaint => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(color));
    return p;
  };
  const front = fill(skin.front);
  const back = fill(skin.back);
  const hatch = fill(skin.backHatch);
  hatch.setStyle(PaintStyle.Stroke);
  hatch.setStrokeWidth(1.2);
  const edge = fill(skin.edge);
  edge.setStyle(PaintStyle.Stroke);
  edge.setStrokeWidth(1);
  const shade = fill(skin.foldShade);
  let noise: SkPaint | null = null;
  if (high && skin.noise > 0 && noiseShader !== null) {
    noise = Skia.Paint();
    noise.setShader(noiseShader);
    noise.setAlphaf(skin.noise);
  }
  const crease = fill(skin.crease);
  crease.setStyle(PaintStyle.Stroke);
  crease.setStrokeWidth(1);
  const creaseLight = fill('rgba(255,255,255,0.55)');
  creaseLight.setStyle(PaintStyle.Stroke);
  creaseLight.setStrokeWidth(1);
  const shadow = fill('#000000');
  shadow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 6, true));
  const layer = Skia.Paint();
  return { front, back, hatch, edge, shade, noise, crease, creaseLight, shadow, layer };
}

export interface CellStyle {
  shape: HoleShapeId;
}

/** One paper cell (a squashed rect while edge-on), with its hole cut out when holed. */
export function drawCell(
  canvas: SkCanvas,
  paints: PaperPaints,
  style: CellStyle,
  c: number,
  x: number,
  y: number,
  w: number,
  h: number,
  backFace: boolean,
  shade: number,
  holed: boolean,
): void {
  'worklet';
  if (w < 0.5 || h < 0.5) return;
  const r = c * 0.09 * Math.min(1, w / c, h / c);
  const builder = Skia.PathBuilder.Make();
  builder.addRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r));
  if (holed) {
    const radius = HOLE_SHAPES[style.shape].radius * c;
    addHoleShape(builder, style.shape, x + w / 2, y + h / 2, (radius * w) / c, (radius * h) / c);
  }
  builder.setFillType(FillType.EvenOdd);
  const path = builder.build();
  canvas.drawPath(path, backFace ? paints.back : paints.front);
  if (backFace) {
    canvas.save();
    canvas.clipPath(path, ClipOp.Intersect, true);
    const step = Math.max(4, c / 5);
    for (let d = -h; d < w; d += step) canvas.drawLine(x + d, y + h, x + d + h, y, paints.hatch);
    canvas.restore();
  }
  if (paints.noise !== null) canvas.drawPath(path, paints.noise);
  if (shade > 0.01) {
    paints.shade.setAlphaf(Math.min(1, shade));
    canvas.drawPath(path, paints.shade);
  }
  canvas.drawPath(path, paints.edge);
}

/** A resting stack; `shakeOffset` nudges the cells at stack position (shakeX, shakeY). */
export function drawGeometry(
  canvas: SkCanvas,
  paints: PaperPaints,
  style: CellStyle,
  geo: Geometry,
  holed: number[],
  shakeX: number,
  shakeY: number,
  shakeOffset: number,
): void {
  'worklet';
  const c = geo.c;
  for (let j = 0; j < geo.order.length; j++) {
    const id = geo.order[j]!;
    const dx = geo.sx[id] === shakeX && geo.sy[id] === shakeY ? shakeOffset : 0;
    const l = geo.lift[id]!;
    drawCell(
      canvas,
      paints,
      style,
      c,
      geo.gx[id]! - l + dx,
      geo.gy[id]! - l,
      c,
      c,
      geo.back[id] === 1,
      0,
      holed[id] === 1,
    );
  }
  // Crease lines on top, each with a light line beside it as a subtle emboss.
  for (let k = 1; k < geo.w; k++) {
    const x = geo.ox + k * c;
    canvas.drawLine(x, geo.oy + 2, x, geo.oy + geo.h * c - 2, paints.crease);
    canvas.drawLine(x + 1, geo.oy + 2, x + 1, geo.oy + geo.h * c - 2, paints.creaseLight);
  }
  for (let k = 1; k < geo.h; k++) {
    const y = geo.oy + k * c;
    canvas.drawLine(geo.ox + 2, y, geo.ox + geo.w * c - 2, y, paints.crease);
    canvas.drawLine(geo.ox + 2, y + 1, geo.ox + geo.w * c - 2, y + 1, paints.creaseLight);
  }
}

/** One frame of a fold at t ∈ [0, 1] (0 = before, 1 = after). */
export function drawFoldStep(
  canvas: SkCanvas,
  paints: PaperPaints,
  style: CellStyle,
  step: FoldStep,
  t: number,
  holed: number[],
  shadows: boolean,
): void {
  'worklet';
  const { from, to, moving, crease } = step;
  const c = from.c;
  const s = Math.cos(Math.PI * t);
  const e = (1 - s) / 2;
  const upright = Math.sin(Math.PI * t);
  const vertical = step.axis === 0;
  const dX = vertical ? step.delta * e : 0;
  const dY = vertical ? 0 : step.delta * e;
  const liftOf = (id: number): number => from.lift[id]! * (1 - e) + to.lift[id]! * e;

  for (let j = 0; j < from.order.length; j++) {
    const id = from.order[j]!;
    if (moving[id] === 1) continue;
    const l = liftOf(id);
    drawCell(
      canvas,
      paints,
      style,
      c,
      from.gx[id]! - l + dX,
      from.gy[id]! - l + dY,
      c,
      c,
      from.back[id] === 1,
      0,
      holed[id] === 1,
    );
  }

  const rise = FLAP_RISE * upright;
  if (shadows && upright > 0.02) {
    const f = step.flap;
    const a0 = vertical ? f.x : f.y;
    const a1 = vertical ? f.x + f.width : f.y + f.height;
    const m0 = crease + (a0 - crease) * s;
    const m1 = crease + (a1 - crease) * s;
    const lo = Math.min(m0, m1);
    const size = Math.abs(m1 - m0);
    paints.shadow.setAlphaf(0.28 * upright);
    const rect = vertical
      ? Skia.XYWHRect(lo + dX + 3, f.y + dY + 4, size, f.height)
      : Skia.XYWHRect(f.x + dX + 3, lo + dY + 4, f.width, size);
    canvas.drawRRect(Skia.RRectXY(rect, c * 0.1, c * 0.1), paints.shadow);
  }

  const order = s > 0 ? from.order : to.order;
  for (let j = 0; j < order.length; j++) {
    const id = order[j]!;
    if (moving[id] !== 1) continue;
    const l = liftOf(id);
    const start = vertical ? from.gx[id]! : from.gy[id]!;
    const a = crease + (start - crease) * s;
    const b = crease + (start + c - crease) * s;
    const lo = Math.min(a, b);
    const size = Math.abs(b - a);
    const face = s >= 0 ? from.back[id] === 1 : to.back[id] === 1;
    const shade = 0.5 * (1 - Math.abs(s));
    if (vertical) {
      drawCell(
        canvas,
        paints,
        style,
        c,
        lo + dX - l,
        from.gy[id]! - l - rise,
        size,
        c,
        face,
        shade,
        holed[id] === 1,
      );
    } else {
      drawCell(
        canvas,
        paints,
        style,
        c,
        from.gx[id]! - l,
        lo + dY - l - rise,
        c,
        size,
        face,
        shade,
        holed[id] === 1,
      );
    }
  }
}

/** Reduced motion: the stack cross-fades from before to after instead of flipping. */
export function drawFoldFade(
  canvas: SkCanvas,
  paints: PaperPaints,
  style: CellStyle,
  step: FoldStep,
  t: number,
  holed: number[],
): void {
  'worklet';
  paints.layer.setAlphaf(1 - t);
  canvas.saveLayer(paints.layer);
  drawGeometry(canvas, paints, style, step.from, holed, -1, -1, 0);
  canvas.restore();
  paints.layer.setAlphaf(t);
  canvas.saveLayer(paints.layer);
  drawGeometry(canvas, paints, style, step.to, holed, -1, -1, 0);
  canvas.restore();
}

export interface ShakeState {
  x: number;
  y: number;
  offset: number;
}

export interface PaperFrameOptions {
  style: CellStyle;
  shadows: boolean;
}

/** Draws the paper for one frame of any scene. */
export function drawPaper(
  canvas: SkCanvas,
  paints: PaperPaints,
  scene: Scene,
  progress: number,
  shake: ShakeState,
  options: PaperFrameOptions,
): void {
  'worklet';
  if (scene.kind === 'fold') {
    const n = scene.steps.length;
    if (n === 0) return;
    const p = Math.min(Math.max(progress, 0), n);
    const index = Math.min(n - 1, Math.floor(p));
    const t = p - index;
    const step = scene.steps[index]!;
    if (t >= 1 && index === n - 1) {
      drawGeometry(canvas, paints, options.style, step.to, scene.holed, -1, -1, 0);
    } else if (t <= 0) {
      drawGeometry(canvas, paints, options.style, step.from, scene.holed, -1, -1, 0);
    } else if (scene.fade) {
      drawFoldFade(canvas, paints, options.style, step, t, scene.holed);
    } else {
      drawFoldStep(canvas, paints, options.style, step, t, scene.holed, options.shadows);
    }
    return;
  }
  const holes = holesAt(scene, progress);
  drawGeometry(canvas, paints, options.style, scene.geo, holes, shake.x, shake.y, shake.offset);
}

export const makeLinePaint = (color: string, width: number): SkPaint => {
  'worklet';
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeCap(StrokeCap.Round);
  return p;
};

export const makeFillPaint = (color: string): SkPaint => {
  'worklet';
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
};
