import {
  createRng,
  dailySeed,
  decodeLevel,
  encodeLevel,
  generateDailyLevel,
  generateLevelNumber,
  generateUniqueLevel,
  getLevelConfig,
  levelKey,
  targetKey,
  levelSeed,
  solveLevel,
  tryGenerate,
  countCells,
} from '../../shared/fold';
import { LEVEL_DATA } from '../../src/game/levels.generated';

describe('rng', () => {
  test('mulberry32 is deterministic per seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const xs = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(xs);
    expect(createRng(43).next()).not.toBe(xs[0]);
    expect(levelSeed(1)).not.toBe(levelSeed(2));
    expect(dailySeed('2026-12-04')).toBe(dailySeed('2026-12-04'));
  });
});

describe('difficulty', () => {
  test('grid area, folds and punches never decrease inside a band (ignoring hard levels)', () => {
    const bands = [
      [1, 5],
      [6, 20],
      [21, 60],
      [61, 150],
      [151, 300],
    ];
    for (const [from, to] of bands) {
      let prev = { area: 0, folds: 0, punches: 0 };
      for (let n = from!; n <= to!; n++) {
        const c = getLevelConfig(n);
        const folds = c.folds - (c.hard ? 1 : 0);
        expect(c.w * c.h).toBeGreaterThanOrEqual(prev.area);
        expect(folds).toBeGreaterThanOrEqual(prev.folds);
        expect(c.punches).toBeGreaterThanOrEqual(prev.punches);
        expect(c.minPar).toBeLessThanOrEqual(c.folds + c.punches);
        prev = { area: c.w * c.h, folds, punches: c.punches };
      }
    }
    expect(getLevelConfig(10).hard).toBe(true);
    expect(getLevelConfig(11).hard).toBe(false);
    expect(getLevelConfig(501)).toEqual(getLevelConfig(299));
  });
});

describe('generator', () => {
  test('same level number gives an identical level; levels are valid', () => {
    for (const n of [1, 7, 33, 88]) {
      const a = generateLevelNumber(n);
      expect(encodeLevel(generateLevelNumber(n))).toBe(encodeLevel(a));
      const cfg = getLevelConfig(n);
      expect(a.parActions).toBeGreaterThanOrEqual(cfg.minPar);
      expect(a.parFolds).toBeGreaterThanOrEqual(1);
      expect(countCells(a.target)).toBeGreaterThanOrEqual(cfg.minHoles);
      expect(countCells(a.target) * 100).toBeLessThanOrEqual(a.w * a.h * cfg.maxHolesPct);
    }
  });

  test('tryGenerate is deterministic per seed (including rejections)', () => {
    const cfg = getLevelConfig(40);
    for (let seed = 0; seed < 10; seed++) {
      const a = tryGenerate(cfg, seed);
      const b = tryGenerate(cfg, seed);
      expect(a ? encodeLevel(a) : null).toBe(b ? encodeLevel(b) : null);
    }
  });

  test('daily level depends only on the date', () => {
    const a = generateDailyLevel('2026-12-04');
    expect(encodeLevel(generateDailyLevel('2026-12-04'))).toBe(encodeLevel(a));
    expect(encodeLevel(generateDailyLevel('2026-12-05'))).not.toBe(encodeLevel(a));
    expect(solveLevel(a).status).toBe('solved');
  });
});

describe('unique targets', () => {
  test('targetKey treats mirror images and turns of the same grid as one puzzle', () => {
    // 3×4 sheet, holes at (0,0) and (1,0): its mirror and half turn match, a different pair does not.
    const t = (cells: [number, number][], w = 3, h = 4) => {
      const a = new Uint8Array(w * h);
      for (const [x, y] of cells) a[y * w + x] = 1;
      return targetKey(w, h, a);
    };
    const base = t([
      [0, 0],
      [1, 0],
    ]);
    expect(
      t([
        [2, 0],
        [1, 0],
      ]),
    ).toBe(base);
    expect(
      t([
        [2, 3],
        [1, 3],
      ]),
    ).toBe(base);
    expect(
      t([
        [0, 1],
        [1, 1],
      ]),
    ).not.toBe(base);
    // On a square grid a quarter turn is the same puzzle too.
    expect(
      t(
        [
          [0, 0],
          [0, 1],
        ],
        3,
        3,
      ),
    ).toBe(
      t(
        [
          [0, 0],
          [1, 0],
        ],
        3,
        3,
      ),
    );
  });

  test('every precomputed level has a target unlike every other level', () => {
    const keys = LEVEL_DATA.map((s) => levelKey(decodeLevel(s)));
    expect(new Set(keys).size).toBe(LEVEL_DATA.length);
  });
});

describe('codec', () => {
  test('round-trips every precomputed level', () => {
    for (const s of LEVEL_DATA) expect(encodeLevel(decodeLevel(s))).toBe(s);
  });

  test('rejects malformed strings', () => {
    expect(() => decodeLevel('nope')).toThrow();
  });
});

describe('precomputed levels 1–300', () => {
  test('300 levels, each matching the generator and its config', () => {
    expect(LEVEL_DATA).toHaveLength(300);
    // Each level is the generator's level for its number, re-seeded only when its target repeats
    // an earlier level (generateLevelSequence); the earlier levels' keys come from the table.
    const keysBefore = (n: number) =>
      new Set(LEVEL_DATA.slice(0, n - 1).map((s) => levelKey(decodeLevel(s))));
    for (const n of [1, 2, 5, 6, 10, 12, 14, 20, 21, 60, 61, 76, 150]) {
      expect(LEVEL_DATA[n - 1]).toBe(encodeLevel(generateUniqueLevel(n, keysBefore(n)).level));
    }
    LEVEL_DATA.forEach((s, i) => {
      const lvl = decodeLevel(s);
      const cfg = getLevelConfig(i + 1);
      expect(lvl.hard).toBe(cfg.hard);
      expect(lvl.punchCap).toBe(lvl.parPunches);
      expect(lvl.parActions).toBe(lvl.parFolds + lvl.parPunches);
    });
  });

  test('every level re-verified solvable within its cap, never needing more actions than par', () => {
    LEVEL_DATA.forEach((s, i) => {
      const lvl = decodeLevel(s);
      const r = solveLevel(lvl);
      if (r.status !== 'solved') throw new Error(`level ${i + 1}: ${r.status}`);
      expect(r.punches).toBeLessThanOrEqual(lvl.punchCap);
      expect(r.actions.length).toBeLessThanOrEqual(lvl.parActions);
    });
  }, 600_000);
});
