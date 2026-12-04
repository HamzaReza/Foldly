import {
  applyAction,
  createRng,
  createState,
  FoldSearch,
  foldState,
  canPunch,
  punchState,
  isWon,
  searchStartFromState,
  solveFromState,
  type FoldState,
} from '../../shared/fold';
import { bruteForce, play, targetFrom } from '../../test-utils/foldHelpers';

function randomTarget(seed: number): { w: number; h: number; target: Uint8Array } {
  const r = createRng(seed);
  const w = 3 + r.int(2);
  const h = 3 + r.int(2);
  let s: FoldState = createState(w, h);
  const folds = 1 + r.int(3);
  for (let i = 0; i < folds; i++) {
    const axis = r.int(2) ? 'v' : 'h';
    const size = axis === 'v' ? s.w : s.h;
    if (size < 2) continue;
    s = foldState(s, { t: 'fold', axis, k: 1 + r.int(size - 1), side: r.int(2) ? 'L' : 'R' });
  }
  for (let i = 0; i < 1 + r.int(2); i++) {
    const x = r.int(s.w);
    const y = r.int(s.h);
    if (canPunch(s, x, y)) s = punchState(s, x, y).state;
  }
  return { w, h, target: new Uint8Array(s.holed) };
}

describe('solver', () => {
  test('optimal action count equals brute-force BFS on 120 small cases, solutions replay and respect the cap', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { w, h, target } = randomTarget(seed);
      if (!target.some(Boolean)) continue;
      for (const cap of [1, 3]) {
        const r = solveFromState(createState(w, h), target, cap);
        const expected = bruteForce(w, h, target, cap);
        expect(r.status === 'solved' ? r.actions.length : -1).toBe(expected);
        if (r.status === 'solved') {
          expect(r.punches).toBeLessThanOrEqual(cap);
          expect(isWon(play(w, h, r.actions), target)).toBe(true);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  test('exhausted is a proof: an over-punched state or an impossible cap', () => {
    const target = targetFrom(4, 4, [5, 6, 9, 10]);
    const over = play(4, 4, [{ t: 'punch', x: 0, y: 0 }]);
    expect(solveFromState(over, target, 4).status).toBe('exhausted');
    // 4 scattered corners need 2 folds + 1 punch; with 0 punches left nothing works.
    expect(solveFromState(createState(4, 4), target, 0).status).toBe('exhausted');
  });

  test('capped when the node budget runs out, and that is not a proof', () => {
    const t = targetFrom(8, 8, [0, 7, 9, 14, 18, 21, 27, 28, 35, 36, 42, 45, 49, 54, 56, 63]);
    const r = solveFromState(createState(8, 8), t, 64, { nodeBudget: 50 });
    expect(r.status).toBe('capped');
    expect(r.actions).toEqual([]);
  });

  test('deterministic: same result and node count on repeated runs, and sliced runs match one-shot', () => {
    const t = targetFrom(6, 6, [0, 5, 14, 15, 20, 21, 30, 35]);
    const a = solveFromState(createState(6, 6), t, 64);
    const b = solveFromState(createState(6, 6), t, 64);
    expect(b).toEqual(a);
    const search = new FoldSearch(searchStartFromState(createState(6, 6), t, 64));
    let r = null;
    let slices = 0;
    while (!r) {
      r = search.step(50);
      slices++;
    }
    expect(r).toEqual(a);
    expect(slices).toBeGreaterThan(1);
  });

  test('hint from mid-game continues from the current state', () => {
    const target = targetFrom(4, 4, [5, 6, 9, 10]);
    const mid = play(4, 4, [{ t: 'fold', axis: 'v', k: 2, side: 'L' }]);
    const r = solveFromState(mid, target, 1);
    expect(r.status).toBe('solved');
    expect(r.actions).toHaveLength(2);
    let s: FoldState | null = mid;
    for (const a of r.actions) s = applyAction(s!, a);
    expect(isWon(s!, target)).toBe(true);
  });
});
