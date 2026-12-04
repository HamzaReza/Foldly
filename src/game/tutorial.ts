/**
 * Guided levels 1–5 (spec §11): a text-free animated guide (the crease and its arrow, then the
 * spot to punch) plus one short caption. The guide follows the solver's next action from the
 * current state; these levels are tiny (par 2), so the synchronous search costs a few dozen nodes.
 */
import { solveFromState, type Axis, type Side } from '@shared/fold';

import { punchesLeft, type Game } from './controller';

export const TUTORIAL_LAST_LEVEL = 5;

export const isTutorialLevel = (levelNumber: number): boolean =>
  levelNumber >= 1 && levelNumber <= TUTORIAL_LAST_LEVEL;

export type Guide =
  { kind: 'fold'; axis: Axis; k: number; side: Side } | { kind: 'punch'; x: number; y: number };

export type TutorialCaption = 'tutorial.fold' | 'tutorial.punch' | 'tutorial.undo';

export interface TutorialStep {
  guide: Guide | null;
  caption: TutorialCaption;
}

/** Small budget: guided levels solve in under 100 nodes. */
const TUTORIAL_NODE_BUDGET = 20_000;

export function tutorialStep(game: Game): TutorialStep | null {
  if (!isTutorialLevel(game.levelNumber) || game.won) return null;
  const result = solveFromState(game.state, game.level.target, punchesLeft(game), {
    nodeBudget: TUTORIAL_NODE_BUDGET,
  });
  const next = result.status === 'solved' ? result.actions[0] : undefined;
  if (next === undefined) return { guide: null, caption: 'tutorial.undo' };
  if (next.t === 'fold') {
    return {
      guide: { kind: 'fold', axis: next.axis, k: next.k, side: next.side },
      caption: 'tutorial.fold',
    };
  }
  return { guide: { kind: 'punch', x: next.x, y: next.y }, caption: 'tutorial.punch' };
}
