import {
  ARROW_SIZE,
  arrowButtons,
  cellHit,
  cellRect,
  computePlayLayout,
  creaseHit,
  creaseLine,
  decodeCrease,
  encodeCrease,
  MAX_BOARD_SHARE,
  MAX_CELL,
  MAX_GROWN_CELL,
  MIN_CELL,
  NO_CREASE,
  PUNCH_SLOP,
  stackOrigin,
  type PlayLayout,
  type Rect,
} from '../../src/render/layout';

const PHONE_INSETS = { top: 24, right: 0, bottom: 24, left: 0 };
const SIZES: [number, number][] = [];
for (let w = 3; w <= 8; w++) for (let h = 3; h <= 8; h++) SIZES.push([w, h]);

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x - 1e-6 &&
  inner.y >= outer.y - 1e-6 &&
  inner.x + inner.width <= outer.x + outer.width + 1e-6 &&
  inner.y + inner.height <= outer.y + outer.height + 1e-6;

describe('computePlayLayout', () => {
  test.each([800, 760, 720])(
    'every grid from 3×3 to 8×8 fits a 360×%i dp phone with cells ≥ 36 dp',
    (height) => {
      for (const [w, h] of SIZES) {
        const layout = computePlayLayout(360, height, PHONE_INSETS, w, h);
        expect(layout.cell).toBeGreaterThanOrEqual(MIN_CELL);
        const o = stackOrigin(layout, w, h);
        expect(
          inside({ x: o.x, y: o.y, width: w * layout.cell, height: h * layout.cell }, layout.board),
        ).toBe(true);
      }
    },
  );

  test('8×8 on 360×800 keeps the full margins and arrow room', () => {
    const layout = computePlayLayout(360, 800, PHONE_INSETS, 8, 8);
    expect(layout.cell).toBe(41);
    expect(layout.sideMargin).toBe(12);
    expect(layout.arrowRoom).toBe(60);
  });

  test('reduces margins before cells drop below 36 dp (8×8 on 360×720)', () => {
    const layout = computePlayLayout(360, 720, PHONE_INSETS, 8, 8);
    expect(layout.arrowRoom).toBeLessThan(60);
    expect(layout.cell).toBeGreaterThanOrEqual(MIN_CELL);
  });

  test('regions stack top to bottom inside the safe area without overlapping', () => {
    for (const [w, h] of SIZES) {
      const l = computePlayLayout(412, 915, { top: 32, right: 0, bottom: 48, left: 0 }, w, h);
      expect(l.hud.y).toBe(32);
      expect(l.minimapTarget.y).toBeGreaterThanOrEqual(l.hud.y + l.hud.height);
      expect(l.board.y).toBeGreaterThanOrEqual(l.minimapTarget.y + l.minimapTarget.height);
      expect(l.toolbar.y).toBe(l.board.y + l.board.height);
      expect(l.actions.y).toBe(l.toolbar.y + l.toolbar.height);
      expect(l.actions.y + l.actions.height).toBe(915 - 48);
      expect(l.minimapNow.x).toBeGreaterThan(l.minimapTarget.x + l.minimapTarget.width);
      expect(l.counters.x + l.counters.width).toBeLessThanOrEqual(412);
      expect(l.minimapTarget.width).toBe(l.miniCell * w);
      expect(l.minimapTarget.height).toBe(l.miniCell * h);
    }
  });

  test('tablets cap the cell size', () => {
    const layout = computePlayLayout(800, 1280, PHONE_INSETS, 3, 3);
    expect(layout.cell).toBe(MAX_GROWN_CELL);
  });

  test('small grids grow past the large-grid cap on a phone', () => {
    const small = computePlayLayout(462, 1027, PHONE_INSETS, 3, 3);
    expect(small.cell).toBeGreaterThan(MAX_CELL);
    expect(small.cell * 3).toBeLessThanOrEqual(Math.ceil(MAX_BOARD_SHARE * small.board.width));
    const large = computePlayLayout(462, 1027, PHONE_INSETS, 8, 8);
    expect(large.cell).toBeLessThanOrEqual(MAX_CELL);
  });
});

describe('hit testing', () => {
  const layout: PlayLayout = computePlayLayout(360, 800, PHONE_INSETS, 8, 8);
  const c = layout.cell;

  test('cellRect tiles the stack from its centred origin', () => {
    const o = stackOrigin(layout, 5, 3);
    expect(cellRect(layout, 5, 3, 0, 0)).toEqual({ x: o.x, y: o.y, width: c, height: c });
    expect(cellRect(layout, 5, 3, 4, 2)).toEqual({
      x: o.x + 4 * c,
      y: o.y + 2 * c,
      width: c,
      height: c,
    });
  });

  test('creaseHit picks the nearest crease, vertical or horizontal', () => {
    const o = stackOrigin(layout, 8, 8);
    // Just right of the line between columns 2 and 3, mid-row.
    expect(creaseHit(layout, 8, 8, o.x + 3 * c + 3, o.y + 2.5 * c)).toEqual({ axis: 'v', k: 3 });
    // Just above the line between rows 5 and 6.
    expect(creaseHit(layout, 8, 8, o.x + 1.5 * c, o.y + 6 * c - 2)).toEqual({ axis: 'h', k: 6 });
    // Near a vertical line but far from horizontal ones.
    expect(creaseHit(layout, 8, 8, o.x + 5 * c - 4, o.y + 4.4 * c)).toEqual({ axis: 'v', k: 5 });
  });

  test('creaseHit works on dense grids where creases are closer than 44 dp', () => {
    expect(c).toBeLessThan(44);
    const o = stackOrigin(layout, 8, 8);
    for (let k = 1; k < 8; k++) {
      expect(creaseHit(layout, 8, 8, o.x + k * c + 1, o.y + 0.5 * c + 0.2)).toEqual({
        axis: 'v',
        k,
      });
    }
  });

  test('creaseHit ignores taps more than half a cell from every crease', () => {
    const o = stackOrigin(layout, 3, 3);
    expect(creaseHit(layout, 3, 3, o.x - c, o.y - c)).toBeNull();
    expect(creaseHit(layout, 3, 3, 2, 2)).toBeNull();
    // Edge column of a 3-wide stack, beyond half a cell outside: nothing.
    expect(creaseHit(layout, 3, 3, o.x + 3 * c + c, o.y + 1.5 * c)).toBeNull();
  });

  test('creaseHit on a 1-wide stack only offers horizontal creases', () => {
    const o = stackOrigin(layout, 1, 4);
    expect(creaseHit(layout, 1, 4, o.x + 0.5 * c, o.y + 2 * c + 1)).toEqual({ axis: 'h', k: 2 });
  });

  test('cellHit maps a tap to its stack position with 6 dp slop', () => {
    const o = stackOrigin(layout, 4, 4);
    expect(cellHit(layout, 4, 4, o.x + 0.5 * c, o.y + 0.5 * c)).toEqual({ x: 0, y: 0 });
    expect(cellHit(layout, 4, 4, o.x + 3.9 * c, o.y + 2.1 * c)).toEqual({ x: 3, y: 2 });
    expect(cellHit(layout, 4, 4, o.x - PUNCH_SLOP + 1, o.y + 1)).toEqual({ x: 0, y: 0 });
    expect(cellHit(layout, 4, 4, o.x + 4 * c + PUNCH_SLOP - 1, o.y + 4 * c + 1)).toEqual({
      x: 3,
      y: 3,
    });
    expect(cellHit(layout, 4, 4, o.x - PUNCH_SLOP - 1, o.y + c)).toBeNull();
    expect(cellHit(layout, 4, 4, o.x + c, o.y + 4 * c + PUNCH_SLOP + 1)).toBeNull();
  });

  test('creaseLine spans the whole stack', () => {
    const o = stackOrigin(layout, 6, 4);
    expect(creaseLine(layout, 6, 4, { axis: 'v', k: 2 })).toEqual({
      x1: o.x + 2 * c,
      y1: o.y,
      x2: o.x + 2 * c,
      y2: o.y + 4 * c,
    });
    expect(creaseLine(layout, 6, 4, { axis: 'h', k: 3 })).toEqual({
      x1: o.x,
      y1: o.y + 3 * c,
      x2: o.x + 6 * c,
      y2: o.y + 3 * c,
    });
  });

  test('crease codes round-trip', () => {
    expect(encodeCrease(null)).toBe(NO_CREASE);
    expect(decodeCrease(NO_CREASE)).toBeNull();
    for (let k = 1; k < 8; k++) {
      expect(decodeCrease(encodeCrease({ axis: 'v', k }))).toEqual({ axis: 'v', k });
      expect(decodeCrease(encodeCrease({ axis: 'h', k }))).toEqual({ axis: 'h', k });
    }
  });
});

describe('arrowButtons', () => {
  test('stay inside the board, are 48 dp or more, and sit on the side that moves', () => {
    expect(ARROW_SIZE).toBeGreaterThanOrEqual(48);
    for (const height of [720, 800]) {
      for (const [w, h] of SIZES) {
        const layout = computePlayLayout(360, height, PHONE_INSETS, w, h);
        const o = stackOrigin(layout, w, h);
        for (let k = 1; k < w; k++) {
          const [left, right] = arrowButtons(layout, w, h, { axis: 'v', k });
          for (const b of [left, right])
            expect(
              inside({ x: b.x, y: b.y, width: ARROW_SIZE, height: ARROW_SIZE }, layout.board),
            ).toBe(true);
          expect(left.side).toBe('L');
          expect(left.direction).toBe('right');
          expect(right.direction).toBe('left');
          expect(left.x).toBeLessThan(right.x);
        }
        for (let k = 1; k < h; k++) {
          const [top, bottom] = arrowButtons(layout, w, h, { axis: 'h', k });
          for (const b of [top, bottom])
            expect(
              inside({ x: b.x, y: b.y, width: ARROW_SIZE, height: ARROW_SIZE }, layout.board),
            ).toBe(true);
          expect(top.direction).toBe('down');
          expect(bottom.direction).toBe('up');
          expect(top.y).toBeLessThan(bottom.y);
          expect(top.y + ARROW_SIZE).toBeLessThanOrEqual(o.y + k * layout.cell + 1);
        }
      }
    }
  });

  test('vertical-crease buttons sit above the stack when there is room', () => {
    const layout = computePlayLayout(360, 800, PHONE_INSETS, 4, 4);
    const o = stackOrigin(layout, 4, 4);
    const [a, b] = arrowButtons(layout, 4, 4, { axis: 'v', k: 2 });
    expect(a.y + ARROW_SIZE).toBeLessThanOrEqual(o.y);
    expect(b.y).toBe(a.y);
  });
});
