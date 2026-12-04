/**
 * What the play screen shows around the board, derived purely from a game: the guided-level guide
 * and caption (levels 1–5), the toolbar mode an action leads to, and the crease level 1 starts with.
 */
import type { GuideMark } from '@/render/boardValues';
import { encodeCrease, NO_CREASE } from '@/render/layout';

import type { Game } from './controller';
import { tutorialStep, type TutorialCaption } from './tutorial';

export type PlayMode = 'fold' | 'punch';

export interface TutorialView {
  guide: GuideMark | null;
  caption: TutorialCaption | null;
}

/** The guide and caption for a guided level (null caption outside levels 1–5). */
export function tutorialView(g: Game): TutorialView {
  const step = tutorialStep(g);
  if (step === null) return { guide: null, caption: null };
  const guide: GuideMark | null =
    step.guide === null
      ? null
      : step.guide.kind === 'fold'
        ? {
            kind: 'fold',
            crease: encodeCrease({ axis: step.guide.axis, k: step.guide.k }),
            side: step.guide.side,
          }
        : { kind: 'punch', x: step.guide.x, y: step.guide.y };
  return { guide, caption: step.caption };
}


/**
 * The toolbar mode a game should be in after it changes: a guided level follows its guide (fold
 * step → Fold, punch step → Punch), and a stack folded down to one cell has no crease left, so it
 * switches to Punch. Otherwise null (keep the player's choice).
 */
export function modeFor(g: Game, view: TutorialView): PlayMode | null {
  if (view.guide !== null) return view.guide.kind;
  if (g.state.w === 1 && g.state.h === 1) return 'punch';
  return null;
}

/** Level 1 starts with the guided crease already selected (spec §11), also after Restart. */
export function preselectedCrease(g: Game, view: TutorialView): number {
  return g.levelNumber === 1 && g.history.length === 0 && view.guide?.kind === 'fold'
    ? view.guide.crease
    : NO_CREASE;
}
