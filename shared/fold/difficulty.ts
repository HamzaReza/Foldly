import type { LevelConfig } from './types';

interface Band {
  from: number;
  /** Last level of the ramp; later levels stay at the top of the band. */
  to: number;
  /** Grid sizes [w, h], smallest first; portrait rectangles are taller than wide. */
  sizes: readonly (readonly [number, number])[];
  folds: readonly number[];
  punches: readonly number[];
  minPar: number;
  minHoles: number;
}

export const BANDS: readonly Band[] = [
  // Guided levels: one fold and one punch make a 2-hole pattern; the 1-punch cap forces the fold.
  {
    from: 1,
    to: 5,
    sizes: [
      [3, 3],
      [3, 4],
      [4, 4],
    ],
    folds: [1],
    punches: [1],
    minPar: 2,
    minHoles: 2,
  },
  {
    from: 6,
    to: 20,
    sizes: [
      [4, 4],
      [4, 5],
      [5, 5],
    ],
    folds: [2],
    punches: [1, 2],
    minPar: 3,
    minHoles: 3,
  },
  {
    from: 21,
    to: 60,
    sizes: [
      [5, 5],
      [5, 6],
      [6, 6],
    ],
    folds: [2, 3],
    punches: [2, 3],
    minPar: 5,
    minHoles: 3,
  },
  {
    from: 61,
    to: 150,
    sizes: [
      [6, 6],
      [6, 7],
      [7, 7],
    ],
    folds: [3, 4],
    punches: [2, 3, 4],
    minPar: 6,
    minHoles: 3,
  },
  {
    from: 151,
    to: 300,
    sizes: [
      [7, 7],
      [7, 8],
      [8, 8],
    ],
    folds: [4, 5, 6],
    punches: [3, 4, 5],
    minPar: 8,
    minHoles: 3,
  },
];

export const MAX_HOLES_PCT = 45;

export const isHardLevel = (level: number): boolean => level % 10 === 0;

/** Step ramp: splits the band evenly across the values, so it is monotonic inside the band. */
function ramp<T>(values: readonly T[], level: number, band: Band): T {
  const span = band.to - band.from + 1;
  const pos = Math.min(Math.max(level - band.from, 0), span - 1);
  return values[Math.floor((pos * values.length) / span)]!;
}

export function bandFor(level: number): Band {
  for (const b of BANDS) if (level <= b.to) return b;
  return BANDS[BANDS.length - 1]!;
}

export function getLevelConfig(level: number): LevelConfig {
  const band = bandFor(Math.max(1, level));
  const [w, h] = ramp(band.sizes, level, band);
  const hard = isHardLevel(level);
  const folds = ramp(band.folds, level, band) + (hard ? 1 : 0);
  const punches = ramp(band.punches, level, band);
  return {
    w,
    h,
    folds,
    punches,
    // The generator's own sequence (folds + punches) is an upper bound on par, so a band minimum
    // above it could never validate; there the level must need its whole sequence.
    minPar: Math.min(band.minPar, folds + punches),
    minHoles: band.minHoles,
    maxHolesPct: MAX_HOLES_PCT,
    hard,
  };
}

/** Daily puzzle: the 61–150 band with a fixed mix. */
export const DAILY_CONFIG: LevelConfig = {
  w: 6,
  h: 7,
  folds: 3,
  punches: 3,
  minPar: 6,
  minHoles: 3,
  maxHolesPct: MAX_HOLES_PCT,
  hard: false,
};

/** Used when 60 seeds fail validation: one fold and one punch fewer, never below a 2-action level. */
export function conservativeConfig(config: LevelConfig): LevelConfig {
  return {
    ...config,
    folds: Math.max(1, config.folds - 1),
    punches: Math.max(1, config.punches - 1),
    minPar: Math.max(2, config.minPar - 2),
    minHoles: Math.min(config.minHoles, 2),
  };
}
