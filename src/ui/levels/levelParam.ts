import { isLevelUnlocked } from '@/game/chapters';

/**
 * The level a `/play?level=N` link asks for, or null when absent or not playable: the parameter
 * must be a whole number from 1 to the next level to play (`nextLevel`, the progress store's
 * `level`). Locked levels are never opened from a link.
 */
export function requestedLevel(param: string | string[] | undefined, nextLevel: number): number | null {
  const raw = Array.isArray(param) ? param[0] : param;
  if (raw === undefined || !/^\d{1,6}$/.test(raw)) return null;
  const level = Number(raw);
  return isLevelUnlocked(level, nextLevel) ? level : null;
}
