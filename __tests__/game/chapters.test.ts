import {
  albumChapterReward,
  BASE_CHAPTER_COUNT,
  chapterFirstLevel,
  chapterLastLevel,
  chapterLevels,
  chapterOf,
  chapterSkin,
  chapterSummary,
  isAlbumChapterComplete,
  isChapterOpen,
  isLevelUnlocked,
  LEVELS_PER_CHAPTER,
  pendingAlbumChapters,
  visibleChapterCount,
} from '../../src/game/chapters';
import { SKINS } from '../../src/render/skins';
import { applyWin, createDefaultProgress, grantAlbumRewards } from '../../src/state/progressModel';

const NOW = new Date(2026, 11, 4, 12, 0).getTime();

const albumOf = (levels: number[]): Record<number, true> =>
  Object.fromEntries(levels.map((n) => [n, true as const]));

describe('chapters (spec §8)', () => {
  test('30 levels per chapter, 10 chapters over the 300 precomputed levels', () => {
    expect(LEVELS_PER_CHAPTER).toBe(30);
    expect(BASE_CHAPTER_COUNT).toBe(10);
    expect([chapterOf(1), chapterOf(30), chapterOf(31), chapterOf(300)]).toEqual([1, 1, 2, 10]);
    expect([chapterFirstLevel(2), chapterLastLevel(2)]).toEqual([31, 60]);
    expect(chapterLevels(10)).toHaveLength(30);
    expect(chapterLevels(10)[29]).toBe(300);
    // Generated levels keep forming chapters of 30.
    expect([chapterOf(301), chapterFirstLevel(11)]).toEqual([11, 301]);
  });

  test('levels are played in order: a chapter opens when its first level is reached', () => {
    expect(isLevelUnlocked(1, 1)).toBe(true);
    expect(isLevelUnlocked(2, 1)).toBe(false);
    expect(isLevelUnlocked(31, 31)).toBe(true);
    expect(isChapterOpen(1, 1)).toBe(true);
    expect(isChapterOpen(2, 30)).toBe(false);
    expect(isChapterOpen(2, 31)).toBe(true);
    expect(isChapterOpen(0, 100)).toBe(false);
  });

  test('the level select shows the 10 base chapters plus any later one reached', () => {
    expect(visibleChapterCount(1)).toBe(10);
    expect(visibleChapterCount(300)).toBe(10);
    expect(visibleChapterCount(301)).toBe(11);
  });

  test('chapter skins cycle through the free and coin skins, never Aurora or Gold', () => {
    expect(chapterSkin(1)).toBe('notebook');
    expect(chapterSkin(2)).toBe('kraft');
    expect(chapterSkin(7)).toBe('notebook');
    for (let c = 1; c <= 20; c++) {
      expect(['free', 'coins']).toContain(SKINS[chapterSkin(c)].unlock.kind);
    }
  });

  test('album completion needs a card for every level of the chapter', () => {
    const almost = albumOf(chapterLevels(2).slice(1));
    expect(isAlbumChapterComplete(almost, 2)).toBe(false);
    expect(isAlbumChapterComplete({ ...almost, 31: true }, 2)).toBe(true);
    expect(pendingAlbumChapters({ ...almost, 31: true }, [])).toEqual([2]);
    expect(pendingAlbumChapters({ ...almost, 31: true }, [2])).toEqual([]);
  });

  test('album reward: 100 coins plus the chapter skin when it is not owned yet', () => {
    expect(albumChapterReward(2, ['notebook'])).toEqual({ chapter: 2, coins: 100, skin: 'kraft' });
    expect(albumChapterReward(2, ['notebook', 'kraft'])).toEqual({
      chapter: 2,
      coins: 100,
      skin: null,
    });
    expect(albumChapterReward(1, ['notebook']).skin).toBeNull();
  });

  test('the win that completes a chapter album pays the reward once, in the same update', () => {
    const before = {
      ...createDefaultProgress(NOW),
      level: 61,
      album: albumOf(chapterLevels(2).filter((n) => n !== 45)),
    };
    const won = applyWin(before, { level: 45, stars: 1, hard: false });
    expect(won.albumRewards).toEqual([{ chapter: 2, coins: 100, skin: 'kraft' }]);
    expect(won.state.coins).toBe(before.coins + won.coins + 100);
    expect(won.state.ownedSkins).toEqual(['notebook', 'kraft']);
    expect(won.state.albumRewards).toEqual([2]);

    const again = applyWin(won.state, { level: 45, stars: 3, hard: false });
    expect(again.albumRewards).toEqual([]);
    expect(again.state.albumRewards).toEqual([2]);
    expect(grantAlbumRewards(again.state).rewards).toEqual([]);
  });

  test('chapter summary counts stars, solved levels and cards', () => {
    const summary = chapterSummary(1, {
      level: 4,
      stars: { 1: 3, 2: 2, 3: 1, 31: 3 },
      album: albumOf([1, 2, 3]),
      albumRewards: [],
    });
    expect(summary).toEqual({
      chapter: 1,
      firstLevel: 1,
      lastLevel: 30,
      skin: 'notebook',
      open: true,
      solved: 3,
      stars: 6,
      maxStars: 90,
      cards: 3,
      albumComplete: false,
      rewardGranted: false,
    });
  });
});
