import { createGame, punch, type Game } from '../../src/game/controller';
import { hintFromResult, startSlicedSearch } from '../../src/game/hints';
import { getLevel } from '../../src/game/levels';
import { solveLevel } from '../../shared/fold';

/** Runs scheduled slices synchronously and counts them. */
function syncScheduler() {
  const queue: (() => void)[] = [];
  return {
    schedule: (next: () => void) => queue.push(next),
    drain: () => {
      let slices = 0;
      while (queue.length > 0) {
        queue.shift()!();
        slices++;
      }
      return slices;
    },
  };
}

describe('sliced hint search', () => {
  test('finds the same first action as the full solve, in several slices', async () => {
    const level = getLevel(150);
    const s = syncScheduler();
    const search = startSlicedSearch(createGame(150, level), {
      schedule: s.schedule,
      sliceNodes: 200,
    });
    const slices = s.drain();
    const result = (await search.promise)!;
    expect(slices).toBeGreaterThan(1);
    expect(result.status).toBe('solved');
    expect(result.actions[0]).toEqual(solveLevel(level).actions[0]);
    expect(hintFromResult(result)).toEqual({ kind: 'action', action: result.actions[0] });
  });

  test('a hole outside the target is proved unsolvable (exhausted)', async () => {
    const level = getLevel(1);
    let g: Game = createGame(1, level);
    const off = Array.from(level.target).findIndex((v) => v === 0);
    g = punch(g, off % level.w, Math.floor(off / level.w))!.game;
    const s = syncScheduler();
    const search = startSlicedSearch(g, { schedule: s.schedule });
    s.drain();
    expect(hintFromResult((await search.promise)!)).toEqual({ kind: 'exhausted' });
  });

  test('a tiny node budget reports capped, never a guess', async () => {
    const s = syncScheduler();
    const search = startSlicedSearch(createGame(200, getLevel(200)), {
      schedule: s.schedule,
      nodeBudget: 50,
    });
    s.drain();
    expect(hintFromResult((await search.promise)!)).toEqual({ kind: 'capped' });
  });

  test('cancel stops after the current slice and resolves with null', async () => {
    const s = syncScheduler();
    const search = startSlicedSearch(createGame(200, getLevel(200)), {
      schedule: s.schedule,
      sliceNodes: 10,
    });
    search.cancel();
    s.drain();
    expect(await search.promise).toBeNull();
  });
});
