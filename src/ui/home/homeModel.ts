/**
 * Pure decisions behind the Home screen (no React), so they are unit-tested.
 */
import type { Reward } from '@/config/economy';
import type { GameSnapshot } from '@/game/controller';

/**
 * The numbered level the player has started and not finished: a saved game with at least one
 * action, on a level that is unlocked. Null when nothing is in progress.
 */
export function inProgressLevel(snapshot: GameSnapshot | null, nextLevel: number): number | null {
  if (snapshot === null || snapshot.log.length === 0) return null;
  return snapshot.level >= 1 && snapshot.level <= nextLevel ? snapshot.level : null;
}

export interface HomePlayState {
  /** The Play button resumes the saved game (it is on the next level) instead of starting it. */
  playResumes: boolean;
  /** A Resume banner for a replayed earlier level that is in progress, or null. */
  bannerLevel: number | null;
}

/**
 * One button per destination: when the level in progress is the next level, Play itself resumes
 * it; a replay of an earlier level in progress gets its own Resume banner above Play.
 */
export function homePlayState(inProgress: number | null, nextLevel: number): HomePlayState {
  if (inProgress === null) return { playResumes: false, bannerLevel: null };
  if (inProgress === nextLevel) return { playResumes: true, bannerLevel: null };
  return { playResumes: false, bannerLevel: inProgress };
}

export type RewardLineKey = 'home.rewardCoins' | 'home.rewardHints' | 'home.rewardExtraPunches';

export interface RewardLine {
  key: RewardLineKey;
  count: number;
}

/** The non-empty parts of a reward, coins first; each is a plural string `t(key, { count })`. */
export function rewardLines(reward: Reward): RewardLine[] {
  const lines: RewardLine[] = [];
  if (reward.coins > 0) lines.push({ key: 'home.rewardCoins', count: reward.coins });
  if (reward.hints > 0) lines.push({ key: 'home.rewardHints', count: reward.hints });
  if (reward.extraPunches > 0) {
    lines.push({ key: 'home.rewardExtraPunches', count: reward.extraPunches });
  }
  return lines;
}
