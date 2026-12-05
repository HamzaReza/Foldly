/**
 * Store capture plan: picks the level for the gameplay screenshots and promo clip 1, solves it
 * with the shared engine, replays the solution to prove it wins, and turns every action into
 * phone taps in pixels (the Play screen layout of `src/render/layout.ts` on the capture phone).
 *
 * Usage: npx tsx --tsconfig tsconfig.json scripts/capture/plan.ts [--level N] [--out plan.json]
 * The summary (candidates, pick, solution, taps) goes to stderr; the JSON plan to --out or stdout.
 *
 * Phone: 1080 × 2400 px at 374 dpi (2.3375 px/dp), insets from `dumpsys window` (status bar
 * 94 px, gesture bar 37 px). Checked against real captures of this phone (Level 1, 3×3, before and
 * after the board-size change): the predicted sheet centre is within 1.5 px and the active toolbar
 * tab top within 1 px. The capture script re-measures the sheet on the device and shifts the
 * board taps when the prediction is off.
 */
import { writeFileSync } from 'node:fs';

import { getLevel } from '@/game/levels';
import {
  ACTION_BAR_HEIGHT,
  ARROW_SIZE,
  arrowButtons,
  computePlayLayout,
  creaseHit,
  cellHit,
  stackOrigin,
  type PlayLayout,
} from '@/render/layout';
import {
  FOLD_MS,
  PUNCH_CONTACT_MS,
  PUNCH_DOWN_MS,
  PUNCH_LIFT_MS,
  STAR_STEP_MS,
  UNFOLD_STEP_MS,
  WIN_HOLD_MS,
} from '@/render/timings';
import {
  canPunch,
  createState,
  foldState,
  isWon,
  punchState,
  solveLevel,
  type FoldAction,
  type FoldState,
  type GameAction,
  type Level,
} from '@shared/fold';

export const DEVICE = {
  widthPx: 1080,
  heightPx: 2400,
  dpi: 374,
  pxPerDp: 374 / 160,
  /** `dumpsys window` on the phone: status bar 94 px, navigation (gesture) bar 37 px. */
  insets: { top: 94 / (374 / 160), right: 0, bottom: 37 / (374 / 160), left: 0 },
} as const;

const FIRST_LEVEL = 48;
const LAST_LEVEL = 129;

const toPx = (dp: number): number => Math.round(dp * DEVICE.pxPerDp);

interface Candidate {
  level: number;
  w: number;
  h: number;
  hard: boolean;
  optimal: number;
  folds: FoldAction[];
  punches: { x: number; y: number }[];
  holes: number;
  symmetry: number;
}

const foldsOf = (s: FoldState): FoldAction[] => {
  const out: FoldAction[] = [];
  for (const axis of ['v', 'h'] as const) {
    const size = axis === 'v' ? s.w : s.h;
    for (let k = 1; k < size; k++) {
      for (const side of ['L', 'R'] as const) out.push({ t: 'fold', axis, k, side });
    }
  }
  return out;
};

/** Mirror symmetry of the target: the share of cells equal to their left-right / top-bottom twin. */
function symmetry(level: Level): number {
  let sx = 0;
  let sy = 0;
  const { w, h, target } = level;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = target[y * w + x];
      if (v === target[y * w + (w - 1 - x)]) sx++;
      if (v === target[(h - 1 - y) * w + x]) sy++;
    }
  }
  return (sx + sy) / (w * h);
}

/**
 * The first optimal solution that makes every fold before any punch (the clearest story for a
 * video: fold, fold, punch, punch, unfold), or null. Folds in engine order, punches by y then x.
 */
function foldsFirstSolution(level: Level, optimal: number): Pick<Candidate, 'folds' | 'punches'> | null {
  type Spot = { x: number; y: number };
  const punchSets = (s: FoldState, from: number, left: number, picked: Spot[]): Spot[] | null => {
    if (left === 0) return isWon(s, level.target) ? picked : null;
    for (let i = from; i < s.w * s.h; i++) {
      const x = i % s.w;
      const y = Math.floor(i / s.w);
      if (!canPunch(s, x, y)) continue;
      // A punch through any non-target layer can never be part of a win.
      const result = punchState(s, x, y);
      if (result.affected.some((cell) => !level.target[cell])) continue;
      const found = punchSets(result.state, i + 1, left - 1, [...picked, { x, y }]);
      if (found !== null) return found;
    }
    return null;
  };
  const search = (s: FoldState, folds: FoldAction[]): Pick<Candidate, 'folds' | 'punches'> | null => {
    const left = optimal - folds.length;
    if (folds.length > 0 && left >= 1 && left <= level.punchCap) {
      const punches = punchSets(s, 0, left, []);
      if (punches !== null) return { folds, punches };
    }
    if (folds.length >= 3 || left <= 1) return null;
    for (const f of foldsOf(s)) {
      const found = search(foldState(s, f), [...folds, f]);
      if (found !== null) return found;
    }
    return null;
  };
  return search(createState(level.w, level.h), []);
}

/** Levels FIRST_LEVEL..LAST_LEVEL with a folds-first optimal solution, best first. */
export function candidates(): Candidate[] {
  const out: Candidate[] = [];
  for (let n = FIRST_LEVEL; n <= LAST_LEVEL; n++) {
    const level = getLevel(n);
    const solved = solveLevel(level);
    if (solved.status !== 'solved') continue;
    const optimal = solved.actions.length;
    const sol = foldsFirstSolution(level, optimal);
    if (sol === null) continue;
    out.push({
      level: n,
      w: level.w,
      h: level.h,
      hard: level.hard,
      optimal,
      ...sol,
      holes: level.target.reduce((a, b) => a + b, 0),
      symmetry: symmetry(level),
    });
  }
  // Not hard (no badge), exactly 2 folds, punches nearest 2, most holes, most symmetric.
  const rank = (c: Candidate): number[] => [
    c.hard ? 1 : 0,
    Math.abs(c.folds.length - 2),
    Math.abs(c.punches.length - 2),
    -c.holes,
    -c.symmetry,
  ];
  return out.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i]! - rb[i]!;
    return a.level - b.level;
  });
}

export type StepKind = 'crease' | 'arrow' | 'mode' | 'punch';

export interface Step {
  kind: StepKind;
  /** Tap point in pixels. Board taps (crease, arrow, punch) move with the calibration offset. */
  x: number;
  y: number;
  label: string;
  /** Minimum wait after this tap before the next input (animations settle). */
  waitMs: number;
  /** Clip 1: target seconds after the recording starts. */
  clipAt: number;
  /** Index of the game action this step completes, if any. */
  action: number | null;
  /** The punch that wins the level (the unfold reveal and win overlay follow on their own). */
  final: boolean;
}

export interface Plan {
  device: typeof DEVICE;
  level: number;
  w: number;
  h: number;
  solution: GameAction[];
  target: string[];
  cellDp: number;
  cellPx: number;
  /** Predicted unfolded sheet, pixels. */
  sheet: { x: number; y: number; width: number; height: number };
  /** Rows searched for the sheet on a capture (between minimap and toolbar), pixels. */
  band: { top: number; bottom: number };
  restart: { x: number; y: number };
  /** Target minimap (top left and cell size, pixels) and the target cells (1 = hole), row-major. */
  minimap: { x: number; y: number; cell: number };
  targetCells: number[];
  steps: Step[];
  /** Win timing after the final punch tap, ms: unfold done, win overlay up, stars landed. */
  win: { revealMs: number; overlayMs: number; starsMs: number[] };
  /** Clip 1 length (screenrecord --time-limit), seconds. */
  clipSeconds: number;
  candidates: { level: number; size: string; folds: number; punches: number; holes: number; symmetry: number; hard: boolean }[];
}

/** Toolbar tab centre (Fold = 0, Punch = 1): 16 dp padding, 1 dp border, 4 dp inset and gap. */
function toolbarTab(layout: PlayLayout, index: 0 | 1): { x: number; y: number } {
  const { toolbar } = layout;
  const trackX = toolbar.x + 16;
  const trackW = toolbar.width - 32;
  const itemW = (trackW - 2 - 8 - 4) / 2;
  const x = trackX + 1 + 4 + index * (itemW + 4) + itemW / 2;
  // Track: 1 dp top border, 4 dp padding; 4 dp bottom border (1 + lip) and 4 dp padding.
  const y = toolbar.y + 5 + (toolbar.height - 1 - 4 - 8) / 2;
  return { x, y };
}

/** Restart tile centre: four tiles of at most 96 dp with 8 dp gaps, centred in the action bar. */
function restartTile(layout: PlayLayout): { x: number; y: number } {
  const { actions } = layout;
  const tile = Math.min(96, (actions.width - 32 - 24) / 4);
  const left = actions.x + (actions.width - (4 * tile + 24)) / 2;
  return { x: left + 2 * (tile + 8) + tile / 2, y: actions.y + 2 + (ACTION_BAR_HEIGHT - 2) / 2 };
}

export function buildPlan(levelNumber: number, all: Candidate[]): Plan {
  const level = getLevel(levelNumber);
  const pick = all.find((c) => c.level === levelNumber);
  let solution: GameAction[];
  if (pick !== undefined) {
    solution = [...pick.folds, ...pick.punches.map((p) => ({ t: 'punch' as const, ...p }))];
  } else {
    solution = solveLevel(level).actions;
  }

  const widthDp = DEVICE.widthPx / DEVICE.pxPerDp;
  const heightDp = DEVICE.heightPx / DEVICE.pxPerDp;
  const layout = computePlayLayout(widthDp, heightDp, DEVICE.insets, level.w, level.h);
  const c = layout.cell;

  const steps: Step[] = [];
  let state = createState(level.w, level.h);
  let t = 2.0;
  let mode: 'fold' | 'punch' = 'fold';
  let lastFoldEnd = 0;
  solution.forEach((action, i) => {
    if (isWon(state, level.target)) throw new Error(`won early, before action ${i}`);
    const o = stackOrigin(layout, state.w, state.h);
    if (action.t === 'fold') {
      if (mode !== 'fold') throw new Error('plan folds after a punch; folds-first only');
      // Crease: on the line, at the middle row's centre (never at a crossing).
      const along = Math.floor((action.axis === 'v' ? state.h : state.w) / 2) + 0.5;
      const cx = action.axis === 'v' ? o.x + action.k * c : o.x + along * c;
      const cy = action.axis === 'v' ? o.y + along * c : o.y + action.k * c;
      const hit = creaseHit(layout, state.w, state.h, cx, cy);
      if (hit === null || hit.axis !== action.axis || hit.k !== action.k) {
        throw new Error(`crease tap ${i} does not hit ${action.axis}${action.k}`);
      }
      steps.push({
        kind: 'crease',
        x: toPx(cx),
        y: toPx(cy),
        label: `select crease ${action.axis}${action.k}`,
        waitMs: 600,
        clipAt: t,
        action: null,
        final: false,
      });
      const button = arrowButtons(layout, state.w, state.h, { axis: action.axis, k: action.k }).find(
        (b) => b.side === action.side,
      );
      if (button === undefined) throw new Error(`no arrow for side ${action.side}`);
      steps.push({
        kind: 'arrow',
        x: toPx(button.x + ARROW_SIZE / 2),
        y: toPx(button.y + ARROW_SIZE / 2),
        label: `fold ${action.axis}${action.k}${action.side} (${button.direction} arrow)`,
        waitMs: FOLD_MS + 500,
        clipAt: t + 0.9,
        action: i,
        final: false,
      });
      state = foldState(state, action);
      lastFoldEnd = t + 0.9;
      t += 2.6;
    } else {
      if (mode === 'fold') {
        const tab = toolbarTab(layout, 1);
        const at = Math.max(t, lastFoldEnd + 2.3);
        steps.push({
          kind: 'mode',
          x: toPx(tab.x),
          y: toPx(tab.y),
          label: 'switch to Punch',
          waitMs: 600,
          clipAt: at,
          action: null,
          final: false,
        });
        mode = 'punch';
        t = at + 1.6;
      }
      const cx = o.x + (action.x + 0.5) * c;
      const cy = o.y + (action.y + 0.5) * c;
      const hit = cellHit(layout, state.w, state.h, cx, cy);
      if (hit === null || hit.x !== action.x || hit.y !== action.y) {
        throw new Error(`punch tap ${i} does not hit (${action.x}, ${action.y})`);
      }
      state = punchState(state, action.x, action.y).state;
      const final = i === solution.length - 1;
      steps.push({
        kind: 'punch',
        x: toPx(cx),
        y: toPx(cy),
        label: `punch (${action.x}, ${action.y}) on the ${state.w}×${state.h} stack`,
        waitMs: PUNCH_DOWN_MS + PUNCH_CONTACT_MS + PUNCH_LIFT_MS + 500,
        clipAt: t,
        action: i,
        final,
      });
      t += 1.5;
    }
  });
  if (!isWon(state, level.target)) throw new Error('the solution does not reach the target');

  const folds = solution.filter((a) => a.t === 'fold').length;
  const punchMs = PUNCH_DOWN_MS + PUNCH_CONTACT_MS + PUNCH_LIFT_MS;
  const revealMs = punchMs + folds * UNFOLD_STEP_MS;
  const overlayMs = revealMs + WIN_HOLD_MS;
  const finalAt = steps[steps.length - 1]!.clipAt;

  const o = stackOrigin(layout, level.w, level.h);
  const target: string[] = [];
  for (let y = 0; y < level.h; y++) {
    let row = '';
    for (let x = 0; x < level.w; x++) row += level.target[y * level.w + x] ? '● ' : '· ';
    target.push(row.trimEnd());
  }
  return {
    device: DEVICE,
    level: levelNumber,
    w: level.w,
    h: level.h,
    solution,
    target,
    cellDp: c,
    cellPx: c * DEVICE.pxPerDp,
    sheet: { x: toPx(o.x), y: toPx(o.y), width: toPx(level.w * c), height: toPx(level.h * c) },
    band: { top: toPx(layout.board.y), bottom: toPx(layout.toolbar.y) },
    restart: (() => {
      const r = restartTile(layout);
      return { x: toPx(r.x), y: toPx(r.y) };
    })(),
    minimap: {
      x: layout.minimapTarget.x * DEVICE.pxPerDp,
      y: layout.minimapTarget.y * DEVICE.pxPerDp,
      cell: layout.miniCell * DEVICE.pxPerDp,
    },
    targetCells: Array.from(level.target.subarray(0, level.w * level.h)),
    steps,
    win: {
      revealMs,
      overlayMs,
      starsMs: [1, 2, 3].map((n) => overlayMs + n * STAR_STEP_MS),
    },
    clipSeconds: Math.ceil(finalAt + overlayMs / 1000 + 5.5),
    candidates: all.slice(0, 10).map((cand) => ({
      level: cand.level,
      size: `${cand.w}x${cand.h}`,
      folds: cand.folds.length,
      punches: cand.punches.length,
      holes: cand.holes,
      symmetry: Number(cand.symmetry.toFixed(2)),
      hard: cand.hard,
    })),
  };
}

function main(): void {
  const args = process.argv.slice(2);
  const arg = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const all = candidates();
  const levelArg = arg('--level');
  const level = levelArg !== undefined ? Number(levelArg) : all[0]?.level;
  if (level === undefined || !Number.isInteger(level) || level < 1 || level > 129) {
    throw new Error('no level: pass --level N (1–129, unlocked by the demo seed)');
  }
  const plan = buildPlan(level, all);

  const log = (s: string): void => {
    process.stderr.write(`${s}\n`);
  };
  log(`Candidates (levels ${FIRST_LEVEL}–${LAST_LEVEL}, optimal and folds-first; best first):`);
  for (const cand of plan.candidates) {
    log(
      `  L${cand.level} ${cand.size} ${cand.folds}F+${cand.punches}P holes ${cand.holes} ` +
        `symmetry ${cand.symmetry}${cand.hard ? ' HARD' : ''}`,
    );
  }
  log(`Pick: level ${plan.level} (${plan.w}×${plan.h}, cell ${plan.cellDp} dp = ${plan.cellPx.toFixed(1)} px)`);
  log('Target:');
  for (const row of plan.target) log(`  ${row}`);
  log(
    `Solution: ${plan.solution
      .map((a) => (a.t === 'fold' ? `fold ${a.axis}${a.k}${a.side}` : `punch ${a.x},${a.y}`))
      .join(' → ')} (replayed: wins)`,
  );
  log(`Predicted sheet px: ${JSON.stringify(plan.sheet)}  band rows ${plan.band.top}–${plan.band.bottom}`);
  log('Taps (px):');
  for (const s of plan.steps) {
    log(`  t=${s.clipAt.toFixed(1)}s  ${s.kind.padEnd(6)} (${s.x}, ${s.y})  ${s.label}  wait ${s.waitMs} ms`);
  }
  log(`Win after the final punch: reveal ${plan.win.revealMs} ms, overlay ${plan.win.overlayMs} ms; clip ${plan.clipSeconds} s`);

  const json = `${JSON.stringify(plan, null, 2)}\n`;
  const out = arg('--out');
  if (out !== undefined) writeFileSync(out, json);
  else process.stdout.write(json);
}

main();
