import { conservativeConfig, DAILY_CONFIG, getLevelConfig } from './difficulty';
import { foldState } from './fold';
import { countCells } from './grid';
import { canPunch, punchState } from './punch';
import { createRng, dailySeed, levelSeed, type Rng } from './rng';
import { solveFromState, type SolverOptions } from './solver';
import { createState } from './state';
import type { FoldAction, FoldState, Level, LevelConfig } from './types';

export const GENERATOR_ATTEMPTS = 60;
/** Search allowance above the generator's own fold count (par may use a different fold route). */
export const SOLVER_EXTRA_FOLDS = 1;

function randomFold(state: FoldState, rng: Rng): FoldAction | null {
  const axes: ('v' | 'h')[] = [];
  if (state.w >= 2) axes.push('v');
  if (state.h >= 2) axes.push('h');
  if (axes.length === 0) return null;
  const axis = axes[rng.int(axes.length)]!;
  const size = axis === 'v' ? state.w : state.h;
  return { t: 'fold', axis, k: 1 + rng.int(size - 1), side: rng.int(2) === 0 ? 'L' : 'R' };
}

function randomPunch(state: FoldState, rng: Rng): FoldState | null {
  const options: [number, number][] = [];
  for (let y = 0; y < state.h; y++)
    for (let x = 0; x < state.w; x++) if (canPunch(state, x, y)) options.push([x, y]);
  if (options.length === 0) return null;
  const [x, y] = options[rng.int(options.length)]!;
  return punchState(state, x, y).state;
}

/** One generation attempt; returns null when the result fails validation. */
export function tryGenerate(
  config: LevelConfig,
  seed: number,
  opts: SolverOptions = {},
): Level | null {
  const rng = createRng(seed);
  const tokens: ('F' | 'P')[] = [];
  for (let i = 0; i < config.folds; i++) tokens.push('F');
  for (let i = 0; i < config.punches; i++) tokens.push('P');
  for (let i = tokens.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [tokens[i], tokens[j]] = [tokens[j]!, tokens[i]!];
  }
  // A trailing fold adds nothing; end on a punch.
  if (tokens[tokens.length - 1] === 'F') {
    const lastP = tokens.lastIndexOf('P');
    tokens[lastP] = 'F';
    tokens[tokens.length - 1] = 'P';
  }

  let state = createState(config.w, config.h);
  for (const t of tokens) {
    if (t === 'F') {
      const fold = randomFold(state, rng);
      if (!fold) return null;
      state = foldState(state, fold);
    } else {
      const next = randomPunch(state, rng);
      if (!next) return null;
      state = next;
    }
  }

  const target = new Uint8Array(state.holed);
  const holes = countCells(target);
  const cells = config.w * config.h;
  if (holes < config.minHoles || holes * 100 > cells * config.maxHolesPct) return null;

  const result = solveFromState(createState(config.w, config.h), target, cells, {
    ...opts,
    maxFolds: config.folds + SOLVER_EXTRA_FOLDS,
    upperBound: config.folds + config.punches,
  });
  if (result.status !== 'solved') return null;
  const par = result.actions.length;
  // A level solvable without folding teaches nothing about folding.
  if (par < config.minPar || result.folds === 0) return null;
  return {
    w: config.w,
    h: config.h,
    target,
    punchCap: result.punches,
    parActions: par,
    parFolds: result.folds,
    parPunches: result.punches,
    hard: config.hard,
  };
}

/** Deterministic: the same config and seed give the same level everywhere. Never returns an unvalidated level. */
export function generateLevel(config: LevelConfig, seed: number, opts: SolverOptions = {}): Level {
  let cfg = config;
  for (;;) {
    for (let attempt = 0; attempt < GENERATOR_ATTEMPTS; attempt++) {
      const level = tryGenerate(cfg, (seed + attempt) >>> 0, opts);
      if (level) return level;
    }
    const next = conservativeConfig(cfg);
    if (
      next.folds === cfg.folds &&
      next.punches === cfg.punches &&
      next.minPar === cfg.minPar &&
      next.minHoles === cfg.minHoles
    ) {
      throw new Error('generateLevel: even the most conservative config failed');
    }
    cfg = next;
  }
}

export const generateLevelNumber = (level: number, opts: SolverOptions = {}): Level =>
  generateLevel(getLevelConfig(level), levelSeed(level), opts);

export const generateDailyLevel = (dateKey: string, opts: SolverOptions = {}): Level =>
  generateLevel(DAILY_CONFIG, dailySeed(dateKey), opts);
