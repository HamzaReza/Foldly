import { chapterPageIndex, tileSize, tileState } from '../../src/ui/levels/levelGrid';
import { requestedLevel } from '../../src/ui/levels/levelParam';

describe('tileState', () => {
  const stars = { 1: 3, 2: 1, 9: 2 } as const;

  it('marks solved, current, open and locked levels', () => {
    expect(tileState(1, 12, stars)).toEqual({ level: 1, kind: 'solved', stars: 3, hard: false });
    expect(tileState(5, 12, stars)).toEqual({ level: 5, kind: 'open', stars: 0, hard: false });
    expect(tileState(12, 12, stars)).toEqual({ level: 12, kind: 'current', stars: 0, hard: false });
    expect(tileState(13, 12, stars)).toEqual({ level: 13, kind: 'locked', stars: 0, hard: false });
  });

  it('flags every 10th level as hard, locked or not', () => {
    expect(tileState(10, 12, stars).hard).toBe(true);
    expect(tileState(20, 12, stars)).toEqual({ level: 20, kind: 'locked', stars: 0, hard: true });
  });
});

describe('tileSize', () => {
  it('fits the columns, padding and gaps inside the width', () => {
    const size = tileSize(360, 5, 16, 8);
    expect(size).toBe(Math.floor((360 - 32 - 32) / 5));
    expect(5 * size + 4 * 8 + 32).toBeLessThanOrEqual(360);
    expect(size).toBeGreaterThanOrEqual(44);
  });
});

describe('chapterPageIndex', () => {
  it('is zero-based and clamped to the pages shown', () => {
    expect(chapterPageIndex(1, 10)).toBe(0);
    expect(chapterPageIndex(4, 10)).toBe(3);
    expect(chapterPageIndex(12, 10)).toBe(9);
    expect(chapterPageIndex(0, 10)).toBe(0);
  });
});

describe('requestedLevel', () => {
  it('accepts an unlocked whole level number', () => {
    expect(requestedLevel('3', 10)).toBe(3);
    expect(requestedLevel(['10', '2'], 10)).toBe(10);
  });

  it('refuses missing, malformed and locked levels', () => {
    expect(requestedLevel(undefined, 10)).toBeNull();
    expect(requestedLevel('11', 10)).toBeNull();
    expect(requestedLevel('0', 10)).toBeNull();
    expect(requestedLevel('-1', 10)).toBeNull();
    expect(requestedLevel('2.5', 10)).toBeNull();
    expect(requestedLevel('abc', 10)).toBeNull();
    expect(requestedLevel('1234567', 10_000_000)).toBeNull();
  });
});
