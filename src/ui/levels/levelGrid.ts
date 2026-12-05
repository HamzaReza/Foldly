/**
 * Pure layout and state for the level select (spec §12.3), unit-tested.
 */
import { isLevelUnlocked } from '@/game/chapters';
import type { SkinId } from '@/render/skins';
import type { ToneName } from '@/ui/tokens';
import { isHardLevel, type Stars } from '@shared/fold';

export const GRID_COLUMNS = 5;

export type TileKind = 'locked' | 'current' | 'solved' | 'open';

export interface TileState {
  level: number;
  kind: TileKind;
  /** Best stars, 0 when not solved. */
  stars: 0 | Stars;
  /** Every 10th level is a hard one (shown with a trophy, as in the play screen's top bar). */
  hard: boolean;
}

/** One tile: locked above the next level, `current` on it, else solved (with stars) or open. */
export function tileState(
  level: number,
  nextLevel: number,
  stars: Readonly<Record<number, Stars>>,
): TileState {
  const best = stars[level];
  const hard = isHardLevel(level);
  if (!isLevelUnlocked(level, nextLevel)) return { level, kind: 'locked', stars: 0, hard };
  if (best !== undefined) return { level, kind: 'solved', stars: best, hard };
  return { level, kind: level === nextLevel ? 'current' : 'open', stars: 0, hard };
}

/** The paper colour a chapter's cards are drawn in: the accent closest to its skin. */
const SKIN_TONES: Readonly<Record<SkinId, ToneName>> = {
  notebook: 'sky',
  kraft: 'tangerine',
  washi: 'pink',
  blueprint: 'indigo',
  pastel: 'violet',
  sunset: 'coral',
  aurora: 'mint',
  gold: 'sunshine',
};

export const skinTone = (skin: SkinId): ToneName => SKIN_TONES[skin];

/** Square tile side for `columns` tiles across `width` (padding on both sides, gaps between). */
export function tileSize(width: number, columns: number, padding: number, gap: number): number {
  return Math.floor((width - 2 * padding - (columns - 1) * gap) / columns);
}

/** Zero-based page of the chapter holding `level`, clamped to the pages shown. */
export function chapterPageIndex(chapter: number, chapterCount: number): number {
  return Math.min(Math.max(chapter - 1, 0), Math.max(chapterCount - 1, 0));
}

/*
 * Pager offsets. A horizontal ScrollView on Android reports `contentOffset.x` and takes `scrollTo`
 * x as the PHYSICAL `scrollX` (pixels from the left edge), in RTL too: React Native's
 * ReactHorizontalScrollView emits `scrollView.scrollX` and calls `View.scrollTo(x)` unchanged, while
 * Yoga lays the pages out right to left, so page 0 sits at the physical right end. These two helpers
 * convert between that physical offset and the page index (0 = chapter 1) in both directions.
 */

/** Page shown at physical scroll offset `x`, clamped to the pages there are. */
export function pageFromOffset(x: number, width: number, count: number, rtl: boolean): number {
  if (width <= 0 || count <= 0) return 0;
  const slot = Math.min(Math.max(Math.round(x / width), 0), count - 1);
  return rtl ? count - 1 - slot : slot;
}

/** Physical scroll offset that shows `page`. */
export function offsetOfPage(page: number, width: number, count: number, rtl: boolean): number {
  const clamped = Math.min(Math.max(page, 0), Math.max(count - 1, 0));
  return (rtl ? count - 1 - clamped : clamped) * width;
}
