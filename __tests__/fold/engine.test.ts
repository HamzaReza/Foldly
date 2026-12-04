import {
  applyAction,
  canPunch,
  cellsAt,
  createState,
  foldState,
  hasOverPunch,
  isValidFold,
  isWon,
  punchState,
  stateSignature,
  type FoldAction,
} from '../../shared/fold';
import { play, targetFrom } from '../../test-utils/foldHelpers';

const grids: [number, number][] = [
  [3, 3],
  [4, 5],
  [6, 6],
  [7, 8],
  [8, 8],
];

describe('fold mapping', () => {
  for (const [w, h] of grids) {
    test(`every crease and side on ${w}×${h}`, () => {
      const s = createState(w, h);
      for (const axis of ['v', 'h'] as const) {
        const size = axis === 'v' ? w : h;
        for (let k = 1; k < size; k++) {
          for (const side of ['L', 'R'] as const) {
            const a: FoldAction = { t: 'fold', axis, k, side };
            expect(isValidFold(s, a)).toBe(true);
            const f = foldState(s, a);
            const newSize = Math.max(k, size - k);
            expect(axis === 'v' ? f.w : f.h).toBe(newSize);
            expect(axis === 'v' ? f.h : f.w).toBe(axis === 'v' ? h : w);
            const occupied = new Set<string>();
            for (let i = 0; i < w * h; i++) {
              expect(f.x[i]).toBeGreaterThanOrEqual(0);
              expect(f.y[i]).toBeGreaterThanOrEqual(0);
              expect(f.x[i]).toBeLessThan(f.w);
              expect(f.y[i]).toBeLessThan(f.h);
              occupied.add(`${f.x[i]},${f.y[i]}`);
              const c = axis === 'v' ? i % w : Math.floor(i / w);
              const moved = side === 'L' ? c < k : c >= k;
              expect(f.back[i]).toBe(moved ? 1 : 0);
            }
            // Every position of the new stack holds at least one cell.
            expect(occupied.size).toBe(f.w * f.h);
          }
        }
      }
    });
  }

  test('rejects creases outside 1..size-1', () => {
    const s = createState(4, 4);
    for (const k of [0, 4, -1, 1.5])
      expect(isValidFold(s, { t: 'fold', axis: 'v', k, side: 'L' })).toBe(false);
    expect(applyAction(s, { t: 'fold', axis: 'h', k: 4, side: 'R' })).toBeNull();
  });

  test('back parity toggles on every flip and z puts the flap on top in reverse order', () => {
    const s0 = createState(4, 1);
    const s1 = foldState(s0, { t: 'fold', axis: 'v', k: 2, side: 'L' });
    // Columns 0,1 flip onto columns 2,3: column 1 lands on 2, column 0 on 3.
    expect(Array.from(s1.x)).toEqual([1, 0, 0, 1]);
    expect(Array.from(s1.back)).toEqual([1, 1, 0, 0]);
    expect(s1.z[0]).toBeGreaterThan(s1.z[2]!);
    const s2 = foldState(s1, { t: 'fold', axis: 'v', k: 1, side: 'L' });
    expect(s2.w).toBe(1);
    expect(Array.from(s2.back)).toEqual([1, 0, 1, 0]);
    const zs = Array.from(s2.z);
    expect(new Set(zs).size).toBe(4);
  });
});

describe('punch', () => {
  test('affects exactly the cells at that position, through every layer', () => {
    const s = play(4, 4, [
      { t: 'fold', axis: 'v', k: 2, side: 'L' },
      { t: 'fold', axis: 'h', k: 2, side: 'L' },
    ]);
    const at = cellsAt(s, 0, 0);
    expect(at).toHaveLength(4);
    const r = punchState(s, 0, 0);
    expect(r.affected.sort()).toEqual(at.sort());
    expect(r.newlyHoled).toHaveLength(4);
    let holed = 0;
    for (let i = 0; i < 16; i++) holed += r.state.holed[i]!;
    expect(holed).toBe(4);
    expect(canPunch(r.state, 0, 0)).toBe(false);
    expect(canPunch(r.state, 5, 0)).toBe(false);
  });

  test('two halvings and one punch make 4 symmetric holes', () => {
    const s = play(4, 4, [
      { t: 'fold', axis: 'v', k: 2, side: 'L' },
      { t: 'fold', axis: 'h', k: 2, side: 'R' },
      { t: 'punch', x: 0, y: 1 },
    ]);
    // After both halvings, position (0,1) holds the four centre cells (columns 1–2 × rows 1–2).
    expect(isWon(s, targetFrom(4, 4, [5, 6, 9, 10]))).toBe(true);
  });

  test('over-punch is detected and folding never changes holes', () => {
    const s = play(3, 3, [{ t: 'punch', x: 0, y: 0 }]);
    expect(hasOverPunch(s, targetFrom(3, 3, [4]))).toBe(true);
    const f = foldState(s, { t: 'fold', axis: 'v', k: 1, side: 'R' });
    expect(Array.from(f.holed)).toEqual(Array.from(s.holed));
  });
});

describe('signature', () => {
  test('commuting folds and mirror stacks share a signature; back/z do not matter', () => {
    const a = play(6, 6, [
      { t: 'fold', axis: 'v', k: 2, side: 'L' },
      { t: 'fold', axis: 'h', k: 3, side: 'R' },
    ]);
    const b = play(6, 6, [
      { t: 'fold', axis: 'h', k: 3, side: 'R' },
      { t: 'fold', axis: 'v', k: 2, side: 'L' },
    ]);
    expect(stateSignature(a)).toBe(stateSignature(b));
    const l = play(4, 4, [{ t: 'fold', axis: 'v', k: 2, side: 'L' }]);
    const r = play(4, 4, [{ t: 'fold', axis: 'v', k: 2, side: 'R' }]);
    expect(stateSignature(l)).toBe(stateSignature(r));
  });

  test('different holes give different signatures', () => {
    const a = play(4, 4, [{ t: 'punch', x: 1, y: 1 }]);
    const b = play(4, 4, [{ t: 'punch', x: 2, y: 1 }]);
    expect(stateSignature(a)).not.toBe(stateSignature(b));
  });
});
