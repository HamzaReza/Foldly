import { ECONOMY } from '../../src/config/economy';
import {
  HOLE_OUTLINES,
  HOLE_SHAPE_IDS,
  HOLE_SHAPES,
  holeShapeCoinPrice,
  resolveHoleShape,
} from '../../src/render/holeShapes';
import {
  isSkinUsable,
  resolveBoardSkin,
  SKIN_IDS,
  SKINS,
  skinCoinPrice,
} from '../../src/render/skins';

const COLOR = /^(#[0-9A-F]{6}|rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (0|1|0?\.\d+)\))$/;

/** Relative luminance of a #RRGGBB colour (WCAG). */
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('paper skins (spec §8, §13)', () => {
  test('all 8 skins, unlocked as the spec says, at the §13 prices', () => {
    expect(SKIN_IDS).toEqual([
      'notebook',
      'kraft',
      'washi',
      'blueprint',
      'pastel',
      'sunset',
      'aurora',
      'gold',
    ]);
    expect(SKINS.notebook.unlock.kind).toBe('free');
    for (const id of ['kraft', 'washi', 'blueprint', 'pastel', 'sunset'] as const) {
      expect(skinCoinPrice(id)).toBe(ECONOMY.skinPrices[id]);
    }
    expect(SKINS.aurora.unlock.kind).toBe('starterPack');
    expect(SKINS.gold.unlock.kind).toBe('vip');
    expect(skinCoinPrice('aurora')).toBeNull();
  });

  test('every skin has valid colours, a back hatch, and a light background for the HUD', () => {
    for (const id of SKIN_IDS) {
      const skin = SKINS[id];
      expect(skin.id).toBe(id);
      for (const c of [
        skin.front,
        skin.back,
        skin.backHatch,
        skin.edge,
        skin.crease,
        skin.accent,
        skin.foldShade,
        ...skin.background,
        ...Object.values(skin.highContrast),
      ]) {
        expect(c).toMatch(COLOR);
      }
      expect(skin.front).not.toBe(skin.back);
      expect(skin.noise).toBeGreaterThanOrEqual(0);
      expect(skin.noise).toBeLessThanOrEqual(0.2);
      // HUD ink #2E2820 needs ≥ 4.5:1 on both ends of the gradient.
      const ink = luminance('#2E2820');
      for (const bg of skin.background) {
        expect((luminance(bg) + 0.05) / (ink + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('the board skin: active when usable, else Notebook; high contrast drops the noise', () => {
    expect(resolveBoardSkin('kraft', ['notebook', 'kraft'], false, false).id).toBe('kraft');
    expect(resolveBoardSkin('kraft', ['notebook'], false, false).id).toBe('notebook');
    expect(resolveBoardSkin('gold', ['notebook'], false, false).id).toBe('notebook');
    expect(resolveBoardSkin('gold', ['notebook'], true, false).id).toBe('gold');
    expect(resolveBoardSkin('nope', ['notebook'], false, false)).toBe(SKINS.notebook);
    const hc = resolveBoardSkin('notebook', ['notebook'], false, true);
    expect(hc.edge).toBe(SKINS.notebook.highContrast.edge);
    expect(hc.noise).toBe(0);
    expect(isSkinUsable('notebook', [], false)).toBe(true);
    expect(isSkinUsable('aurora', ['aurora'], false)).toBe(true);
  });
});

/** True when two segments properly cross (shared endpoints of neighbours are not crossings). */
function segmentsCross(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number],
): boolean {
  const orient = (p: [number, number], q: [number, number], r: [number, number]) =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
}

describe('hole shapes (spec §8, §13)', () => {
  test('circle free; star, heart, flower and diamond at the §13 prices', () => {
    expect(HOLE_SHAPE_IDS).toEqual(['circle', 'star', 'heart', 'flower', 'diamond']);
    expect(HOLE_SHAPES.circle.unlock.kind).toBe('free');
    for (const id of ['star', 'heart', 'flower', 'diamond'] as const) {
      expect(holeShapeCoinPrice(id)).toBe(ECONOMY.holeShapePrices[id]);
    }
    expect(resolveHoleShape('star', ['circle'])).toBe('circle');
    expect(resolveHoleShape('star', ['circle', 'star'])).toBe('star');
  });

  test('every outline is a simple closed polygon inside the unit box, filling most of it', () => {
    for (const [id, flat] of Object.entries(HOLE_OUTLINES)) {
      const pts: [number, number][] = [];
      for (let i = 0; i < flat.length; i += 2) pts.push([flat[i]!, flat[i + 1]!]);
      expect(pts.length).toBeGreaterThanOrEqual(4);
      for (const [x, y] of pts) {
        expect(Math.abs(x)).toBeLessThanOrEqual(1);
        expect(Math.abs(y)).toBeLessThanOrEqual(1);
      }
      // Fits the box: the longer side spans the whole [-1, 1].
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      expect(span).toBeCloseTo(2, 3);
      // No two non-adjacent edges cross (the even-odd hole cut needs a simple contour).
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue;
          const crossed = segmentsCross(pts[i]!, pts[(i + 1) % n]!, pts[j]!, pts[(j + 1) % n]!);
          if (crossed) throw new Error(`${id}: edges ${i} and ${j} cross`);
        }
      }
    }
  });
});
