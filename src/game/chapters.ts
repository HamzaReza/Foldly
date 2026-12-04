/**
 * Chapters and the album (spec §8), pure. Levels come in chapters of 30, played in order; a
 * chapter opens when the player reaches its first level (nothing is sold). The 300 precomputed
 * levels make 10 chapters; generated levels beyond 300 keep forming chapters of 30 (11, 12, …),
 * which appear once reached. Each chapter has a paper skin; completing a chapter's album (a card
 * for every one of its levels) pays `albumChapterReward` coins and grants that skin if not owned.
 */
import { albumChapterCoins } from '@/config/economy';
import type { SkinId } from '@/render/skins';
import type { Stars } from '@shared/fold';

export const LEVELS_PER_CHAPTER = 30;
/** Chapters of the precomputed levels 1–300; the level select always shows at least these. */
export const BASE_CHAPTER_COUNT = 10;

/**
 * Chapter skins cycle through the free and coin skins (Aurora and Gold are purchase-only, so an
 * album never grants them): Notebook, Kraft, Washi, Blueprint, Pastel, Sunset, then again.
 */
export const CHAPTER_SKIN_CYCLE: readonly SkinId[] = [
  'notebook',
  'kraft',
  'washi',
  'blueprint',
  'pastel',
  'sunset',
];

/** The chapter (1-based) that a level belongs to. */
export const chapterOf = (level: number): number =>
  Math.floor((Math.max(1, Math.floor(level)) - 1) / LEVELS_PER_CHAPTER) + 1;

export const chapterFirstLevel = (chapter: number): number =>
  (Math.max(1, Math.floor(chapter)) - 1) * LEVELS_PER_CHAPTER + 1;

export const chapterLastLevel = (chapter: number): number =>
  chapterFirstLevel(chapter) + LEVELS_PER_CHAPTER - 1;

/** Level numbers of a chapter, first to last. */
export const chapterLevels = (chapter: number): number[] => {
  const first = chapterFirstLevel(chapter);
  return Array.from({ length: LEVELS_PER_CHAPTER }, (_, i) => first + i);
};

export const chapterSkin = (chapter: number): SkinId =>
  CHAPTER_SKIN_CYCLE[(Math.max(1, Math.floor(chapter)) - 1) % CHAPTER_SKIN_CYCLE.length]!;

/** Chapters the level select shows: the 10 base chapters, plus any later one already reached. */
export const visibleChapterCount = (nextLevel: number): number =>
  Math.max(BASE_CHAPTER_COUNT, chapterOf(nextLevel));

/** `nextLevel` is the progress store's `level` (the next level to play). */
export const isLevelUnlocked = (level: number, nextLevel: number): boolean =>
  level >= 1 && level <= nextLevel;

export const isChapterOpen = (chapter: number, nextLevel: number): boolean =>
  chapter >= 1 && chapterFirstLevel(chapter) <= nextLevel;

/** Every level of the chapter has an album card. */
export function isAlbumChapterComplete(
  album: Readonly<Record<number, true>>,
  chapter: number,
): boolean {
  const first = chapterFirstLevel(chapter);
  for (let n = first; n < first + LEVELS_PER_CHAPTER; n++) if (album[n] !== true) return false;
  return true;
}

export interface AlbumChapterReward {
  chapter: number;
  coins: number;
  /** The chapter skin, or null when it was already owned (coins only). */
  skin: SkinId | null;
}

/** The reward for completing `chapter`'s album, given the skins already owned. */
export const albumChapterReward = (
  chapter: number,
  ownedSkins: readonly string[],
): AlbumChapterReward => {
  const skin = chapterSkin(chapter);
  return { chapter, coins: albumChapterCoins(), skin: ownedSkins.includes(skin) ? null : skin };
};

/** Chapters whose album is complete but whose reward has not been granted yet, ascending. */
export function pendingAlbumChapters(
  album: Readonly<Record<number, true>>,
  rewarded: readonly number[],
): number[] {
  const chapters = new Set<number>();
  for (const key of Object.keys(album)) {
    const level = Number(key);
    if (Number.isInteger(level) && level >= 1) chapters.add(chapterOf(level));
  }
  return [...chapters]
    .filter((c) => !rewarded.includes(c) && isAlbumChapterComplete(album, c))
    .sort((a, b) => a - b);
}

export interface ChapterSummary {
  chapter: number;
  firstLevel: number;
  lastLevel: number;
  skin: SkinId;
  open: boolean;
  /** Levels with stars (solved at least once). */
  solved: number;
  /** Stars earned in the chapter, out of `maxStars`. */
  stars: number;
  maxStars: number;
  /** Album cards collected, out of LEVELS_PER_CHAPTER. */
  cards: number;
  albumComplete: boolean;
  rewardGranted: boolean;
}

/** Everything a chapter page or album section shows in its header. Compute in a `useMemo`. */
export function chapterSummary(
  chapter: number,
  progress: {
    level: number;
    stars: Readonly<Record<number, Stars>>;
    album: Readonly<Record<number, true>>;
    albumRewards: readonly number[];
  },
): ChapterSummary {
  const first = chapterFirstLevel(chapter);
  let solved = 0;
  let stars = 0;
  let cards = 0;
  for (let n = first; n < first + LEVELS_PER_CHAPTER; n++) {
    const s = progress.stars[n];
    if (s !== undefined) {
      solved++;
      stars += s;
    }
    if (progress.album[n] === true) cards++;
  }
  return {
    chapter,
    firstLevel: first,
    lastLevel: first + LEVELS_PER_CHAPTER - 1,
    skin: chapterSkin(chapter),
    open: isChapterOpen(chapter, progress.level),
    solved,
    stars,
    maxStars: LEVELS_PER_CHAPTER * 3,
    cards,
    albumComplete: cards === LEVELS_PER_CHAPTER,
    rewardGranted: progress.albumRewards.includes(chapter),
  };
}
